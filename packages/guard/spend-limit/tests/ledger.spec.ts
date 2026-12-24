import { afterEach, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { SessionId } from '@deepseek-ai/dsh-session'
import { DEFAULT_PREFERENCES, MICRO_CNY, SCHEMA_VERSION, SPEND_PERIODS, SpendLedger } from '../src/ledger.ts'
import type { SpendAdmission } from '../src/ledger.ts'

const handles: SpendLedger[] = []
const directories: string[] = []
afterEach(async () => {
  for (const handle of handles.splice(0)) handle.close()
  await Promise.all(directories.splice(0).map(path => rm(path, { recursive: true, force: true })))
})
async function setup(path = ':memory:', now = () => 1000, alive?: (pid: number) => boolean) {
  const ledger = await SpendLedger.open(path, now, alive)
  handles.push(ledger)
  return ledger
}
function reservation(result: SpendAdmission) { if (result.kind !== 'reserved') throw new Error(result.kind); return result.id }
function enable(ledger: SpendLedger, autoResume = true) { ledger.configure({ ...DEFAULT_PREFERENCES, enabledPeriods: ['15m', '1h', '5h', '1d', '7d', '30d'], autoResume }) }

it('starts disabled with the six requested limits and no automatic recovery', async () => {
  const ledger = await setup()
  expect(ledger.snapshot().preferences).toEqual(DEFAULT_PREFERENCES)
  expect(ledger.reserve(10 * MICRO_CNY)).toEqual({ kind: 'disabled' })
  expect(ledger.snapshot().pending).toBe(0)
})

it('notifies subscribers after committed changes and stays silent on reads', async () => {
  const ledger = await setup()
  let changes = 0
  const stop = ledger.onChange(() => { changes++ })
  ledger.snapshot()
  ledger.windowHistory('1d', 0)
  expect(changes).toBe(0)
  enable(ledger)
  expect(changes).toBe(1)
  const id = reservation(ledger.reserve(MICRO_CNY))
  expect(changes).toBe(2)
  ledger.settle(id, MICRO_CNY)
  expect(changes).toBe(3)
  ledger.reset('1h')
  expect(changes).toBe(4)
  ledger.waitForSession(SessionId('waiting-listener'), MICRO_CNY)
  expect(changes).toBe(5)
  stop()
  ledger.reserve(MICRO_CNY)
  expect(changes).toBe(5)
})

it('estimates admission only when every enabled window can fit the waiting request', async () => {
  let now = 1000
  const ledger = await setup(':memory:', () => now)
  ledger.configure({ ...DEFAULT_PREFERENCES, enabledPeriods: ['15m', '1h'], autoResume: true,
    limits: { ...DEFAULT_PREFERENCES.limits, '1h': 5 } })
  ledger.settle(reservation(ledger.reserve(2 * MICRO_CNY)), 2 * MICRO_CNY)
  now = 2000
  ledger.settle(reservation(ledger.reserve(2 * MICRO_CNY)), 2 * MICRO_CNY)
  ledger.waitForSession(SessionId('waiting'), 4 * MICRO_CNY)
  expect(ledger.snapshot().nextExpiry).toBe(901000)
  expect(ledger.snapshot().pausedSessions[0]?.resumeAt).toBe(3602000)
  ledger.reset('1h')
  expect(ledger.snapshot().pausedSessions[0]?.resumeAt).toBe(902000)
  now = 902000
  expect(ledger.snapshot().pausedSessions[0]?.resumeAt).toBe(now)
  expect(ledger.reserve(4 * MICRO_CNY).kind).toBe('reserved')
})

it('claims a blocked conversation only after the last limiting window expires', async () => {
  let now = 1000
  const ledger = await setup(':memory:', () => now)
  ledger.configure({ ...DEFAULT_PREFERENCES, enabledPeriods: ['15m', '1h'], autoResume: true,
    limits: { ...DEFAULT_PREFERENCES.limits, '15m': 5, '1h': 5 } })
  ledger.settle(reservation(ledger.reserve(4 * MICRO_CNY)), 4 * MICRO_CNY)
  const sessionId = SessionId('two-windows')
  const id = ledger.waitForSession(sessionId, 2 * MICRO_CNY)
  ledger.blockSession(id)
  now += 15 * 60_000
  expect(ledger.claimBlockedSessions()).toEqual([])
  expect(ledger.reserve(2 * MICRO_CNY)).toMatchObject({ kind: 'waiting' })
  now += 45 * 60_000
  expect(ledger.claimBlockedSessions()).toEqual([{ id, sessionId }])
  expect(ledger.claimBlockedSessions()).toEqual([])
})

it('does not invent a recovery time while in-flight reservations prevent admission', async () => {
  const ledger = await setup()
  enable(ledger)
  const running = reservation(ledger.reserve(4 * MICRO_CNY))
  ledger.waitForSession(SessionId('waiting'), 2 * MICRO_CNY)
  expect(ledger.snapshot().pausedSessions[0]?.resumeAt).toBeNull()
  ledger.settle(running, MICRO_CNY)
  expect(ledger.snapshot().pausedSessions[0]?.resumeAt).toBe(1000)
  ledger.setAutoResume(false)
  expect(ledger.snapshot().pausedSessions[0]?.resumeAt).toBeNull()
})

it('reports when a lower enabled limit prevents a blocked request from continuing', async () => {
  const ledger = await setup()
  enable(ledger)
  const sessionId = SessionId('waiting')
  const id = ledger.waitForSession(sessionId, 2 * MICRO_CNY)
  ledger.blockSession(id)
  const lowered = ledger.configureWindow({ period: '15m', limit: 1 })
  expect(lowered.pausedSessions).toEqual([{ sessionId, state: 'blocked', resumeAt: null, exceedsLimit: true }])
  ledger.reset('15m')
  expect(ledger.snapshot().pausedSessions[0]).toMatchObject({ exceedsLimit: true })
  ledger.setAutoResume(false)
  expect(ledger.claimBlockedSessions()).toEqual([])
  expect(ledger.snapshot().paused).toBe(false)
  ledger.settle(reservation(ledger.reserve(MICRO_CNY)), 0)
  ledger.setAutoResume(true)
  ledger.configureWindow({ period: '15m', limit: 3 })
  expect(ledger.snapshot().pausedSessions).toEqual([{ sessionId, state: 'blocked', resumeAt: 1000 }])
  expect(ledger.claimBlockedSessions()).toEqual([{ id, sessionId }])
})

it('reserves against all windows and charges only complete reported usage', async () => {
  const ledger = await setup()
  enable(ledger)
  const first = reservation(ledger.reserve(4 * MICRO_CNY))
  expect(ledger.reserve(2 * MICRO_CNY)).toEqual({ kind: 'waiting', reason: 'limit' })
  ledger.settle(first, MICRO_CNY)
  expect(ledger.snapshot().windows[0]).toMatchObject({ spent: 1, reserved: 0, remaining: 4 })
  expect(ledger.reserve(4 * MICRO_CNY).kind).toBe('reserved')
})

it('does not age out active requests and dates settlements at completion', async () => {
  let now = 1000
  const ledger = await setup(':memory:', () => now)
  enable(ledger)
  const id = reservation(ledger.reserve(4 * MICRO_CNY))
  now += 40 * 86400000
  expect(ledger.snapshot().windows.every(window => window.reserved === 4)).toBe(true)
  ledger.settle(id, 2 * MICRO_CNY)
  now += 899999
  expect(ledger.snapshot().windows[0]?.spent).toBe(2)
  now++
  expect(ledger.snapshot().windows[0]?.spent).toBe(0)
  expect(ledger.snapshot().windows[1]?.spent).toBe(2)
})

it('keeps a manual pause after expiry until explicitly resumed', async () => {
  let now = 1000
  const ledger = await setup(':memory:', () => now)
  enable(ledger, false)
  ledger.settle(reservation(ledger.reserve(4 * MICRO_CNY)), 4 * MICRO_CNY)
  expect(ledger.reserve(2 * MICRO_CNY).kind).toBe('waiting')
  now += 900000
  expect(ledger.reserve(2 * MICRO_CNY)).toEqual({ kind: 'waiting', reason: 'paused' })
  ledger.resume()
  expect(ledger.reserve(2 * MICRO_CNY).kind).toBe('reserved')
})

it('waits for pending reservations without latching manual pause', async () => {
  const ledger = await setup()
  enable(ledger, false)
  const first = reservation(ledger.reserve(4 * MICRO_CNY))
  expect(ledger.reserve(2 * MICRO_CNY)).toEqual({ kind: 'waiting', reason: 'limit' })
  expect(ledger.snapshot().paused).toBe(false)
  ledger.settle(first, MICRO_CNY)
  expect(ledger.reserve(2 * MICRO_CNY).kind).toBe('reserved')
})

it('reset preserves active reservations and removes completed uncertain charges', async () => {
  const ledger = await setup()
  enable(ledger)
  const active = reservation(ledger.reserve(MICRO_CNY))
  ledger.settle(reservation(ledger.reserve(2 * MICRO_CNY)), null)
  expect(ledger.snapshot().windows[0]?.uncertain).toBe(2)
  ledger.reset()
  expect(ledger.snapshot().windows[0]).toMatchObject({ spent: 0, reserved: 1 })
  ledger.settle(active, 500000)
  expect(ledger.snapshot().windows[0]).toMatchObject({ spent: 0.5, reserved: 0 })
})

it('shares preferences and atomic admission between independent database connections', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-spending-')); directories.push(directory)
  const path = join(directory, 'budget.sqlite')
  const a = await setup(path), b = await setup(path)
  enable(a)
  const id = reservation(a.reserve(3 * MICRO_CNY))
  expect(b.reserve(3 * MICRO_CNY).kind).toBe('waiting')
  a.settle(id, MICRO_CNY)
  expect(b.reserve(3 * MICRO_CNY).kind).toBe('reserved')
  expect(a.snapshot().windows[0]).toMatchObject({ spent: 1, reserved: 3 })
})

it('recovers a dead process conservatively without releasing its unknown charge', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-spending-')); directories.push(directory)
  const path = join(directory, 'budget.sqlite')
  const a = await setup(path), b = await setup(path, () => 2000, () => false)
  enable(a)
  a.reserve(4 * MICRO_CNY)
  expect(b.snapshot().windows[0]).toMatchObject({ spent: 4, uncertain: 4, reserved: 0 })
  expect(b.reserve(2 * MICRO_CNY).kind).toBe('waiting')
})

it('rejects a request that cannot fit even an empty window and pauses on under-reservation', async () => {
  const ledger = await setup()
  enable(ledger)
  expect(ledger.reserve(6 * MICRO_CNY)).toEqual({ kind: 'too-large' })
  expect(ledger.snapshot().paused).toBe(false)
  ledger.settle(reservation(ledger.reserve(MICRO_CNY)), 2 * MICRO_CNY)
  expect(ledger.snapshot().paused).toBe(true)
})

it('keeps a live process waiting and promotes only a dead process to blocked', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-spending-')); directories.push(directory)
  const path = join(directory, 'budget.sqlite')
  const live = await setup(path, () => 1000, pid => pid === process.pid)
  enable(live, false)
  live.waitForSession(SessionId('dead-task'), MICRO_CNY)
  live.waitForSession(SessionId('live-task'), MICRO_CNY)
  const external = new DatabaseSync(path)
  external.prepare('UPDATE session_pauses SET pid = ?, owner = ? WHERE session_id = ?').run(999_999, 'dead-owner', 'dead-task')
  external.close()
  expect(live.snapshot().pausedSessions).toEqual([
    { sessionId: 'dead-task', state: 'blocked', resumeAt: null },
    { sessionId: 'live-task', state: 'waiting', resumeAt: null },
  ])
  const restarted = await setup(path, () => 1000, () => false)
  expect(restarted.snapshot().pausedSessions).toEqual([
    { sessionId: 'dead-task', state: 'blocked', resumeAt: null },
    { sessionId: 'live-task', state: 'blocked', resumeAt: null },
  ])
})

it('claims blocked conversations only after the manual pause is clear and a window has room', async () => {
  let now = 1000
  const ledger = await setup(':memory:', () => now)
  enable(ledger, false)
  const pauseId = ledger.waitForSession(SessionId('paused-task'), 2 * MICRO_CNY)
  ledger.blockSession(pauseId)
  ledger.settle(reservation(ledger.reserve(4 * MICRO_CNY)), 4 * MICRO_CNY)
  expect(ledger.reserve(2 * MICRO_CNY)).toEqual({ kind: 'waiting', reason: 'limit' })
  expect(ledger.snapshot().paused).toBe(true)
  expect(ledger.claimBlockedSessions()).toEqual([])
  ledger.resume()
  expect(ledger.claimBlockedSessions()).toEqual([])
  now += 900001
  expect(ledger.claimBlockedSessions()).toEqual([])
  ledger.resume()
  expect(ledger.claimBlockedSessions()).toEqual([{ id: pauseId, sessionId: 'paused-task' }])
  expect(ledger.claimBlockedSessions()).toEqual([])
  expect(ledger.snapshot().pausedSessions).toEqual([{ sessionId: 'paused-task', state: 'blocked', resumeAt: null }])
  ledger.completeClaim(pauseId)
  expect(ledger.snapshot().pausedSessions).toEqual([])
})

it('rejects malformed persisted preferences without resetting them', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-spending-')); directories.push(directory)
  const path = join(directory, 'budget.sqlite')
  const ledger = await setup(path)
  ledger.close()
  const db = new DatabaseSync(path)
  try { db.prepare('UPDATE preferences SET value = ?').run('{"broken":true}') }
  finally { db.close() }
  await expect(SpendLedger.open(path)).rejects.toThrow()
})

it('retains recovery claims across handles until acknowledgement or owner release', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-spending-claims-')); directories.push(directory)
  const path = join(directory, 'budget.sqlite')
  const first = await setup(path), second = await setup(path)
  const sessionId = SessionId('recover-me')
  const id = first.waitForSession(sessionId, MICRO_CNY)
  first.blockSession(id)
  expect(first.ownsClaim(id)).toBe(false)
  expect(first.claimBlockedSessions()).toEqual([{ id, sessionId }])
  expect(first.ownsClaim(id)).toBe(true)
  expect(second.ownsClaim(id)).toBe(false)
  expect(second.claimBlockedSessions()).toEqual([])
  first.releaseClaim(id)
  expect(first.ownsClaim(id)).toBe(false)
  expect(second.claimBlockedSessions()).toEqual([{ id, sessionId }])
  expect(second.ownsClaim(id)).toBe(true)
  expect(first.ownsClaim(id)).toBe(false)
  first.completeClaim(id)
  expect(second.snapshot().pausedSessions).toHaveLength(1)
  second.close()
  expect(first.claimBlockedSessions()).toEqual([{ id, sessionId }])
  expect(first.ownsClaim(id)).toBe(true)
  first.completeClaim(id)
  expect(first.ownsClaim(id)).toBe(false)
  expect(first.snapshot().pausedSessions).toEqual([])
})

it('migrates legacy pauses without automatically executing an unclassified old request', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-spending-migrate-')); directories.push(directory)
  const path = join(directory, 'budget.sqlite')
  const previous = await setup(path)
  previous.configure({ ...DEFAULT_PREFERENCES, enabledPeriods: ['15m', '1h', '5h', '1d', '7d', '30d'], autoResume: true })
  previous.close()
  const db = new DatabaseSync(path)
  try {
    db.exec('DROP TABLE session_pauses; CREATE TABLE session_pauses (session_id TEXT PRIMARY KEY, state TEXT NOT NULL, pid INTEGER NOT NULL, updated_at INTEGER NOT NULL) STRICT; PRAGMA user_version = 1')
    db.prepare('UPDATE preferences SET value = ?').run(JSON.stringify({ preferences: {
      enabled: true, autoResume: true, limits: DEFAULT_PREFERENCES.limits,
    }, paused: false }))
    db.prepare("INSERT INTO session_pauses VALUES ('legacy', 'waiting', ?, 1000)").run(process.pid)
  } finally { db.close() }
  const migrated = await setup(path)
  expect(migrated.snapshot().preferences.autoResume).toBe(true)
  expect(migrated.snapshot().pausedSessions).toEqual([
    { sessionId: 'legacy', state: 'blocked', resumeAt: null, requiresManualResume: true },
  ])
  expect(migrated.claimBlockedSessions()).toEqual([])
  migrated.configure(migrated.snapshot().preferences)
  migrated.reset('5h')
  expect(migrated.snapshot().pausedSessions[0]?.requiresManualResume).toBe(true)
  migrated.reset()
  expect(migrated.claimBlockedSessions()).toEqual([])
  migrated.resume()
  expect(migrated.snapshot().pausedSessions[0]?.requiresManualResume).toBeUndefined()
  const claims = migrated.claimBlockedSessions()
  expect(claims).toHaveLength(1)
  expect(claims[0]?.sessionId).toBe('legacy')
  expect(claims[0]?.id).toEqual(expect.any(String))
  const inspect = new DatabaseSync(path)
  try { expect(inspect.prepare('PRAGMA user_version').get()?.user_version).toBe(SCHEMA_VERSION) }
  finally { inspect.close() }
})

it('applies admission only to enabled windows and preserves their history when disabled', async () => {
  const ledger = await setup()
  ledger.configure({ ...DEFAULT_PREFERENCES, enabledPeriods: ['5h', '7d'], autoResume: true })
  ledger.settle(reservation(ledger.reserve(6 * MICRO_CNY)), 6 * MICRO_CNY)
  expect(ledger.snapshot().windows.find(window => window.period === '15m')).toMatchObject({ enabled: false, spent: 6 })
  ledger.configure({ ...ledger.snapshot().preferences, enabledPeriods: ['15m', '5h', '7d'] })
  expect(ledger.reserve(MICRO_CNY)).toEqual({ kind: 'waiting', reason: 'limit' })
})

it('resets one window without changing other windows or discarding same-time in-flight settlement', async () => {
  const ledger = await setup()
  enable(ledger)
  ledger.settle(reservation(ledger.reserve(2 * MICRO_CNY)), 2 * MICRO_CNY)
  const active = reservation(ledger.reserve(MICRO_CNY))
  ledger.reset('5h')
  expect(ledger.snapshot().windows.find(window => window.period === '5h')).toMatchObject({ spent: 0, reserved: 1 })
  expect(ledger.snapshot().windows.find(window => window.period === '7d')).toMatchObject({ spent: 2, reserved: 1 })
  ledger.settle(active, MICRO_CNY / 2)
  expect(ledger.snapshot().windows.find(window => window.period === '5h')?.spent).toBe(0.5)
  expect(ledger.snapshot().windows.find(window => window.period === '7d')?.spent).toBe(2.5)
  ledger.reset()
  ledger.settle(reservation(ledger.reserve(MICRO_CNY)), MICRO_CNY)
  expect(ledger.snapshot().windows.every(window => window.spent === 1)).toBe(true)
})

it('shares per-window reset state across independent connections and reopen', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-window-reset-')); directories.push(directory)
  const path = join(directory, 'budget.sqlite')
  const first = await setup(path), second = await setup(path)
  enable(first)
  first.settle(reservation(first.reserve(MICRO_CNY)), MICRO_CNY)
  second.reset('5h')
  expect(first.snapshot().windows.find(window => window.period === '5h')?.spent).toBe(0)
  first.close(); second.close()
  const reopened = await setup(path)
  expect(reopened.snapshot().windows.find(window => window.period === '5h')?.spent).toBe(0)
  expect(reopened.snapshot().windows.find(window => window.period === '7d')?.spent).toBe(1)
})

it('preserves independent window edits and automatic recovery changes across connections', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-window-settings-')); directories.push(directory)
  const path = join(directory, 'budget.sqlite')
  const first = await setup(path), second = await setup(path)
  first.configureWindow({ period: '5h', enabled: true, limit: 75 })
  second.configureWindow({ period: '7d', enabled: true, limit: 700 })
  first.setAutoResume(true)
  expect(second.snapshot().preferences).toMatchObject({ enabledPeriods: ['5h', '7d'], autoResume: true, limits: { '5h': 75, '7d': 700 } })
  second.disableAll()
  expect(first.snapshot().preferences).toMatchObject({ enabledPeriods: [], autoResume: true, limits: { '5h': 75, '7d': 700 } })
})

it.each([false, true])('migrates v2 global enabled=%s while retaining limits and charges', async (enabled) => {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-window-migration-')); directories.push(directory)
  const path = join(directory, 'budget.sqlite')
  const previous = await setup(path)
  enable(previous)
  previous.settle(reservation(previous.reserve(MICRO_CNY)), MICRO_CNY)
  previous.close()
  const db = new DatabaseSync(path)
  try {
    db.prepare('UPDATE preferences SET value = ?').run(JSON.stringify({ preferences: {
      enabled, autoResume: true, limits: { ...DEFAULT_PREFERENCES.limits, '5h': 75 },
    }, paused: false }))
    db.exec('DROP TABLE window_exclusions; PRAGMA user_version = 2')
  } finally { db.close() }
  const migrated = await setup(path)
  expect(migrated.snapshot().preferences).toEqual({
    enabledPeriods: enabled ? ['15m', '1h', '5h', '1d', '7d', '30d'] : [],
    autoResume: true, limits: { ...DEFAULT_PREFERENCES.limits, '5h': 75 },
  })
  expect(migrated.snapshot().windows.every(window => window.spent === 1)).toBe(true)
})

it('releases the manual pause when the blocking window is disabled', async () => {
  const ledger = await setup()
  enable(ledger, false)
  ledger.settle(reservation(ledger.reserve(4 * MICRO_CNY)), 4 * MICRO_CNY)
  expect(ledger.reserve(2 * MICRO_CNY).kind).toBe('waiting')
  expect(ledger.snapshot().paused).toBe(true)
  ledger.configure({ ...ledger.snapshot().preferences, enabledPeriods: ['5h'] })
  expect(ledger.reserve(2 * MICRO_CNY).kind).toBe('reserved')
})

it('keeps recovery manual when a dead reservation becomes an uncertain charge', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-spending-dead-charge-')); directories.push(directory)
  const path = join(directory, 'budget.sqlite')
  let now = 1000
  const previous = await setup(path, () => now)
  enable(previous, false)
  reservation(previous.reserve(4 * MICRO_CNY))
  const id = previous.waitForSession(SessionId('blocked-by-reservation'), 2 * MICRO_CNY)
  previous.close()
  const next = await setup(path, () => now)
  expect(next.claimBlockedSessions()).toEqual([])
  expect(next.snapshot().paused).toBe(true)
  now += 900001
  expect(next.claimBlockedSessions()).toEqual([])
  next.resume()
  expect(next.claimBlockedSessions()).toEqual([{ id, sessionId: 'blocked-by-reservation' }])
})

it('rejects a corrupt recovery record while opening without discarding it', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dshu-spending-corrupt-pause-')); directories.push(directory)
  const path = join(directory, 'budget.sqlite')
  const previous = await setup(path)
  previous.waitForSession(SessionId('corrupt-pause'), MICRO_CNY)
  previous.close()
  const db = new DatabaseSync(path)
  try { db.prepare("UPDATE session_pauses SET ticket = ''").run() }
  finally { db.close() }
  await expect(SpendLedger.open(path)).rejects.toThrow()
  const inspect = new DatabaseSync(path)
  try { expect(inspect.prepare('SELECT ticket FROM session_pauses').get()?.ticket).toBe('') }
  finally { inspect.close() }
})

it('separates stored receipts from repriced summaries across two open ledgers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'spend-index-'))
  directories.push(dir)
  const path = join(dir, 'ledger.db')
  const a = (await setup(path)).usage
  const b = (await setup(path)).usage
  const id = SessionId('local')
  a.save(id, 10, 'v1', 'a', [])
  expect(b.lookup(id, 10, 'v1', 'a')).toEqual([])
  expect(b.lookup(id, 10, 'v2', 'a')).toBeUndefined()
  expect(b.lookup(id, 10, 'v1', 'b')).toBeUndefined()
  b.record({ id, created: 10, seq: 7, time: 123 }, { durationMs: 19, searches: 1, usage: { inputTokens: 20, outputTokens: 3 } })
  expect(a.lookup(id, 10, 'v1', 'a')).toBeUndefined()
  expect(a.receipts(id, 10).get(7)?.usage).toMatchObject({ inputTokens: 20, outputTokens: 3 })
  expect(a.receipts(id, 11).size).toBe(0)
  a.forget(id)
  expect(b.receipts(id, 10).size).toBe(0)
})

it('upgrades schema 3 in place with the configured windows and historical charges', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'spend-v3-'))
  directories.push(dir)
  const path = join(dir, 'ledger.db')
  const source = await setup(path)
  enable(source)
  source.settle(reservation(source.reserve(MICRO_CNY)), MICRO_CNY)
  source.close()
  const db = new DatabaseSync(path)
  try { db.exec('DROP TABLE usage_cache; DROP TABLE usage_receipts; PRAGMA user_version = 3') }
  finally { db.close() }
  const upgraded = await setup(path)
  expect(upgraded.snapshot().windows[0]).toMatchObject({ enabled: true, spent: 1 })
  expect(upgraded.usage.receipts(SessionId('legacy'), 1).size).toBe(0)
})

it('keeps actual occupancy through settlement, a period reset, global reset and expiry', async () => {
  let now = 100
  const ledger = await setup(':memory:', () => now)
  enable(ledger)
  now = 200
  const first = reservation(ledger.reserve(300))
  now = 300
  ledger.settle(first, 120)
  now = 400
  const next = reservation(ledger.reserve(200))
  now = 500
  ledger.reset('15m')
  now = 600
  ledger.settle(next, 80)
  now = 700
  expect(ledger.windowHistory('15m', 0)).toEqual([
    { time: 100, total: 0 }, { time: 200, total: 300 }, { time: 300, total: 120 },
    { time: 400, total: 320 }, { time: 500, total: 200 }, { time: 600, total: 80 }, { time: 700, total: 80 },
  ])
  expect(ledger.windowHistory('1h', 450)[0]).toEqual({ time: 450, total: 320 })
  expect(ledger.windowHistory('1h', 450).at(-1)?.total).toBe(200)
  now = SPEND_PERIODS['15m'] + 600
  expect(ledger.windowHistory('15m', 0).at(-1)?.total).toBe(0)
  expect(ledger.windowHistory('1d', 0).at(-1)?.total).toBe(200)
  ledger.reset()
  expect(ledger.windowHistory('1d', 0).at(-1)?.total).toBe(0)
  now += SPEND_PERIODS['30d'] + 1
  expect(ledger.windowHistory('1d', 0)[0]?.time).toBe(now - SPEND_PERIODS['30d'])
})

it('seeds only known v4 state and keeps reservations across close and recovery', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'spend-v4-'))
  directories.push(dir)
  const path = join(dir, 'ledger.db')
  let now = 1000
  const source = await setup(path, () => now)
  enable(source)
  source.settle(reservation(source.reserve(500)), 150)
  source.reset('1h')
  source.close()
  const db = new DatabaseSync(path)
  try {
    db.exec('DROP TABLE quota_intervals; DROP TABLE quota_epoch; PRAGMA user_version = 4')
    db.prepare("INSERT INTO charges VALUES ('pending', 'old', 12345, 1100, 600, NULL, 'pending')").run()
  } finally { db.close() }
  now = 1200
  const ledger = await setup(path, () => now, () => false)
  expect(ledger.windowHistory('1h', 0)).toEqual([{ time: now, total: 600 }])
  expect(ledger.windowHistory('15m', 0)).toEqual([{ time: now, total: 750 }])
  now = 1500
  ledger.reserve(30)
  now = 1700
  ledger.close()
  now = 1800
  const again = await setup(path, () => now)
  for (const row of again.snapshot().windows) {
    expect(again.windowHistory(row.period, 0).at(-1)?.total).toBe(Math.round(row.spent * MICRO_CNY))
  }
  expect(again.snapshot().windows[0]?.uncertain).toBe(0.00063)
})

it('bounds long histories without hiding a short reservation peak', async () => {
  let now = 1
  const ledger = await setup(':memory:', () => now)
  enable(ledger)
  for (let i = 0; i < 250; i++) {
    now++
    const id = reservation(ledger.reserve(i === 137 ? 100_000 : 400))
    now++
    ledger.settle(id, 0)
  }
  const points = ledger.windowHistory('1d', 0)
  expect(points.length).toBeLessThan(500)
  expect(points.some(p => p.total === 100_000)).toBe(true)
  expect(points.at(-1)).toEqual({ time: now, total: 0 })
})
