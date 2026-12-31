import { expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendOrigin, SpendRequest, SpendSeries, SpendSnapshot } from '@deepseek-ai/dsh-spend-limit/types'
import { CostLedgerStore, HISTOGRAM_EDGES, between, contextOf, hitOf, meanOf, throughputOf, tokensOf,
  type CostWindow } from '../src/client/cost-ledger.ts'
import type { Charge } from '../src/client/cost-report.ts'
import { atIndex } from '../src/client/chart-data.ts'

const main = SessionId('main')
const side = SessionId('side')
const everything: CostWindow = { from: 0, to: Number.POSITIVE_INFINITY }

it('rejects a chart position outside the sample range', () => {
  expect(() => atIndex([0, 2], 2)).toThrow(RangeError)
})

const row = (seq: number, over: Partial<SpendRequest> = {}): SpendRequest => ({
  seq, time: seq * 60_000, kind: 'answer', turn: 1, step: 1, provider: 'deepseek-official', model: 'flash',
  input: 100, cacheRead: 300, cacheWrite: 0, output: 50, searches: 0, firstTokenMs: 200, durationMs: 1_000,
  parts: { input: 1_000, cacheRead: 2_000, cacheWrite: 0, output: 3_000, search: 0 }, cost: 6_000, ...over,
})

const series = (sessionId: SessionId, requests: SpendRequest[], origin: SpendOrigin = 'main'): SpendSeries =>
  ({ sessionId, billingId: main, origin, requests })

const snapshot = (historyRevision: number): SpendSnapshot => ({
  historyRevision, preferences: { enabledPeriods: [], autoResume: false, limits: { '15m': 0, '1h': 0, '5h': 0, '1d': 0, '7d': 0, '30d': 0 } },
  paused: false, windows: [], pending: 0, waiting: 0, pausedSessions: [], nextExpiry: null, updatedAt: 0,
})

function settle(ledger: CostLedgerStore, id: SessionId, next: SpendSeries | null): void {
  const revision = ledger.getSnapshot().revision + 1
  ledger.applyFrame({ revision, sessions: [id], snapshot: snapshot(revision) }, new Map([[id, next]]))
}

it('folds one window into totals, buckets, groups and the cost histogram', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceBill(main, [
    series(main, [row(1), row(2, { model: 'pro', cost: 60_000, output: null, parts: null })]),
    series(side, [row(1, { kind: 'search', searches: 2, cost: null, parts: null })], 'side'),
  ], [])
  const index = ledger.index(everything)
  const totals = index.totals()
  expect(totals).toMatchObject({ cost: 66_000, requests: 3, unpriced: 1, searches: 2, measured: 2, timed: 3 })
  expect(contextOf(totals)).toBe(1_200)
  expect(tokensOf(totals)).toBe(1_300)
  expect(hitOf(totals)).toBeCloseTo(0.75)
  expect(meanOf(totals.durationMs, totals.timed)).toBe(1_000)
  expect(index.buckets()).toHaveLength(1)
  expect(index.buckets(true)).toHaveLength(1)
  expect(index.cumulative().at(-1)).toMatchObject({ value: 66_000 })
  expect(index.groups('model').map(group => group.id)).toEqual(['pro', 'flash'])
  expect(index.groups('origin').map(group => group.id)).toEqual(['main', 'side'])
  expect(index.groups('kind').map(group => group.id)).toEqual(['answer', 'search'])
  expect(index.groups('modelKind').map(group => group.id)).toEqual(['pro|answer', 'flash|answer', 'flash|search'])
  expect(index.groups('turn').map(group => group.id)).toEqual([`${main}#1`, `${side}#1`])
  expect(index.histogramCounts()).toEqual([0, 1, 1, 0, 0, 0, 0])
  expect(index.hours()).toHaveLength(24)
  expect(index.weekdays()).toHaveLength(7)
  expect(HISTOGRAM_EDGES).toHaveLength(6)
})

it('measures output speed only across requests that reported output and a positive duration', () => {
  const ledger = new CostLedgerStore()
  const partial = row(1, { input: null, cacheRead: null, cacheWrite: null, output: null, searches: null,
    turn: null, step: null, model: null, provider: null, firstTokenMs: null, durationMs: null, parts: null, cost: null })
  const requests = [partial, { ...partial, kind: 'retry' as const }]
  const legacy = { sessionId: side, billingId: main, requests }
  ledger.replaceBill(main, [legacy], [])
  const index = ledger.index(everything)
  expect(index.groups('origin')[0]?.id).toBe('side')
  expect(hitOf(index.totals())).toBeNull()
  expect(throughputOf(index.totals())).toBeNull()
  expect(meanOf(index.totals().firstTokenMs, index.totals().firstTimed)).toBeNull()
  settle(ledger, side, { ...legacy, requests: [...requests, row(2), row(3, { durationMs: 0 }),
    row(4, { output: null }), row(5, { durationMs: null }), row(6, { output: 100, durationMs: 2_000 })] })
  expect(throughputOf(index.totals())).toBe(50)
  expect(index.totals()).toMatchObject({ durationMs: 4_000, timedOutput: 150, outputDurationMs: 3_000 })
  settle(ledger, side, legacy)
  expect(throughputOf(index.totals())).toBeNull()
})

it('preserves tied time boundaries and separates large charges across local days', () => {
  const ledger = new CostLedgerStore()
  const start = new Date(2026, 0, 1, 12).getTime()
  const next = new Date(2026, 0, 2, 12).getTime()
  const requests = [row(1, { time: start }), row(2, { time: start }), row(3, { time: next, cost: 100_000_000 })]
  ledger.replaceBill(main, [series(main, requests)], [])
  expect(between(ledger.rows(), start, next).map(item => item.seq)).toEqual([1, 2])
  expect(between(ledger.rows(), start, start)).toEqual([])
  const index = ledger.index(everything)
  expect(index.cumulative(true).map(item => item.value)).toEqual([12_000, 100_012_000])
  expect(index.originCumulative(true).map(item => item.cost)).toEqual([[12_000, 0, 0], [100_012_000, 0, 0]])
  expect(index.histogramCounts().at(-1)).toBe(1)
})

it('rebuilds an evicted scope using current charges', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceBill(main, [series(main, [row(1)])], [])
  const old = ledger.index(everything)
  for (const key of ['a', 'b', 'c', 'd']) ledger.index(everything, { key, accept: () => false })
  settle(ledger, main, series(main, [row(1), row(2)]))
  const fresh = ledger.index(everything)
  expect(fresh).not.toBe(old)
  expect(fresh.totals().requests).toBe(2)
})

it('adds and removes rows without rebuilding the index', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceBill(main, [series(main, [row(1)])], [])
  const index = ledger.index(everything)
  const before = index.version
  settle(ledger, main, series(main, [row(1), row(2)]))
  expect(ledger.index(everything)).toBe(index)
  expect(index.version).toBeGreaterThan(before)
  expect(index.totals()).toMatchObject({ cost: 12_000, requests: 2 })
  expect(index.groups('model')).toHaveLength(1)
  settle(ledger, main, null)
  expect(ledger.index(everything)).toBe(index)
  expect(index.totals()).toMatchObject({ cost: 0, requests: 0 })
  expect(index.groups('model')).toEqual([])
  expect(index.buckets()).toEqual([])
  expect(ledger.rows()).toEqual([])
})

it('replaces a changed row instead of counting it twice', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceBill(main, [series(main, [row(1), row(2)])], [])
  const index = ledger.index(everything)
  const repriced = row(2, { cost: 9_000, parts: { input: 9_000, cacheRead: 0, cacheWrite: 0, output: 0, search: 0 } })
  settle(ledger, main, series(main, [row(1), repriced]))
  expect(ledger.index(everything)).toBe(index)
  expect(index.totals()).toMatchObject({ cost: 15_000, requests: 2 })
  expect(ledger.rows().map(entry => entry.cost)).toEqual([6_000, 9_000])
})

it('keeps cached groups and buckets in step with the rows when several settlements arrive between reads', () => {
  const ledger = new CostLedgerStore()
  const original = series(main, [row(1)])
  const scope = { key: 'bill:' + main, accept: (entry: Charge) => entry.billingId === main }
  const corrected = series(side, [row(2, { cost: 9_000, input: 20 })], 'side')
  ledger.replaceBill(main, [original], [])
  const account = ledger.index(everything)
  const conversation = ledger.index(everything, scope)
  settle(ledger, side, series(side, [row(2, { cost: 1_000, input: 40 })], 'side'))
  settle(ledger, side, corrected)
  const fresh = new CostLedgerStore()
  fresh.replaceBill(main, [original, corrected], [])
  const expected = fresh.index(everything)
  expect(ledger.index(everything)).toBe(account)
  expect(ledger.index(everything, scope)).toBe(conversation)
  for (const index of [account, conversation]) {
    expect(index.totals()).toEqual(expected.totals())
    expect(index.groups('model')).toEqual(expected.groups('model'))
    expect(index.buckets()).toEqual(expected.buckets())
    expect(index.hours()).toEqual(expected.hours())
    expect(index.originBuckets()).toEqual(expected.originBuckets())
  }
})

it('clears an unavailable conversation after a successful refresh, even for an empty or deleted conversation', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceBill(main, [], [main, side])
  settle(ledger, main, series(main, [row(1)]))
  expect(ledger.getSnapshot().bills.get(main)).toEqual([side])
  settle(ledger, side, null)
  expect(ledger.getSnapshot().bills.get(main)).toEqual([])
  ledger.replaceBill(main, [], [main])
  settle(ledger, main, series(main, []))
  expect(ledger.getSnapshot().bills.get(main)).toEqual([])
})

it('keeps rows outside the window out, folds new and removed rows as either handle moves', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceBill(main, [series(main, [row(1), row(5)])], [])
  const narrow = ledger.index({ from: 0, to: 120_000 })
  expect(narrow.totals()).toMatchObject({ cost: 6_000, requests: 1 })
  const version = narrow.version
  const wide = ledger.index({ from: 0, to: 600_000 })
  expect(wide).toBe(narrow)
  expect(wide.version).toBe(version + 1)
  expect(wide.totals()).toMatchObject({ cost: 12_000, requests: 2 })
  expect(ledger.index({ from: 0, to: 600_000 })).toBe(wide)
  const shrunk = ledger.index({ from: 0, to: 300_000 })
  expect(shrunk).toBe(wide)
  expect(shrunk.totals()).toMatchObject({ cost: 6_000, requests: 1 })
  settle(ledger, main, series(main, [row(1), row(5), row(15)]))
  expect(ledger.index({ from: 0, to: 600_000 }).totals()).toMatchObject({ requests: 2 })
  expect(ledger.index({ from: 0, to: 1_000_000 }).totals()).toMatchObject({ requests: 3 })
})

it('maintains the same totals as a fresh index through drag, replay and a corrected settlement', () => {
  const ledger = new CostLedgerStore()
  const requests = Array.from({ length: 200 }, (_, index) => row(index + 1, { turn: Math.floor(index / 2) }))
  const baseline = series(main, requests)
  ledger.replaceBill(main, [baseline], [])
  const initial = ledger.rows()
  ledger.applyFrame({ revision: 1, sessions: [], snapshot: snapshot(1) }, new Map())
  settle(ledger, main, baseline)
  expect(ledger.rows()).toBe(initial)
  const index = ledger.index(everything)
  const corrected = series(main, [row(0), ...requests.slice(1, 110), row(111, { cost: 900 }),
    row(111, { kind: 'retry', cost: 1_200 }), ...requests.slice(111), row(202)])
  settle(ledger, main, corrected)
  settle(ledger, main, corrected)
  for (const [left, right] of [[0, 202], [8, 195], [7, 186], [9, 190], [10, 10], [0, 220]] as const) {
    const win = { from: left * 60_000, to: right * 60_000 }
    const reference = new CostLedgerStore()
    reference.replaceBill(main, [corrected], [])
    const current = ledger.index(win)
    expect(current).toBe(index)
    expect(current.totals()).toEqual(reference.index(win).totals())
    expect(current.groups('turn')).toEqual(reference.index(win).groups('turn'))
  }
  expect(ledger.index({ from: 20_000_000, to: 30_000_000 }).totals().requests).toBe(0)
})

it('keeps one index per scope and folds new rows into every scope', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceBill(main, [series(main, [row(1)]), series(side, [row(2, { cost: 9_000 })], 'side')], [])
  const scope = { key: 'session:' + main, accept: (entry: Charge) => entry.sessionId === main }
  const all = ledger.index(everything)
  const scoped = ledger.index(everything, scope)
  expect(scoped).not.toBe(all)
  expect(all.totals()).toMatchObject({ requests: 2, cost: 15_000 })
  expect(scoped.totals()).toMatchObject({ requests: 1, cost: 6_000 })
  settle(ledger, side, series(side, [row(2, { cost: 9_000 }), row(3)], 'side'))
  expect(ledger.index(everything).totals()).toMatchObject({ requests: 3 })
  expect(ledger.index(everything, scope).totals()).toMatchObject({ requests: 1 })
})

it('splits every time bucket by origin and keeps a running total per origin', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceBill(main, [series(main, [row(1), row(61)]), series(side, [row(1, { cost: 1_000 })], 'side')], [])
  const index = ledger.index(everything)
  expect(index.originBuckets().map(bucket => bucket.cost)).toEqual([[6_000, 1_000, 0], [6_000, 0, 0]])
  expect(index.originCumulative().map(bucket => bucket.cost)).toEqual([[6_000, 1_000, 0], [12_000, 1_000, 0]])
})

it('reuses a derived view until a row changes', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceBill(main, [series(main, [row(1)])], [])
  const index = ledger.index(everything)
  const groups = index.groups('model')
  expect(index.groups('model')).toBe(groups)
  expect(index.totals()).toBe(index.totals())
  settle(ledger, main, series(main, [row(1), row(2)]))
  expect(ledger.index(everything).groups('model')).not.toBe(groups)
})

it('replaces one bill without touching another, and keeps the arrays of unchanged conversations', () => {
  const ledger = new CostLedgerStore()
  const other = SessionId('other')
  const foreign = { sessionId: other, billingId: other, origin: 'main' as const, requests: [row(5)] }
  ledger.replaceBill(main, [series(main, [row(1)]), series(side, [row(2)], 'side')], [])
  ledger.replaceBill(other, [foreign], [])
  const before = ledger.getSnapshot()
  const rows = ledger.rows()
  ledger.replaceBill(main, [series(main, [row(1)]), series(side, [row(2)], 'side')], [])
  expect(ledger.getSnapshot().sessions).toBe(before.sessions)
  expect(ledger.rows()).toBe(rows)
  ledger.replaceBill(main, [series(main, [row(1), row(3)])], [side])
  const after = ledger.getSnapshot()
  expect([...after.sessions.keys()].sort()).toEqual([main, other].sort())
  expect(after.sessions.get(other)).toBe(before.sessions.get(other))
  expect([...after.bills]).toEqual([[main, [side]], [other, []]])
})

it('reports how many rows a paged read received until the bill is complete', () => {
  const ledger = new CostLedgerStore()
  ledger.progress(main, 500)
  expect(ledger.getSnapshot().reading.get(main)).toBe(500)
  expect(ledger.getSnapshot().bills.has(main)).toBe(false)
  ledger.replaceBill(main, [series(main, [row(1)])], [])
  expect(ledger.getSnapshot().reading.has(main)).toBe(false)
  expect(ledger.getSnapshot().bills.has(main)).toBe(true)
})

it('keeps every page of one conversation', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceBill(main, [series(main, [row(1), row(2)]), series(main, [row(3)]), series(side, [row(1)], 'side')], [])
  expect(ledger.rows().map(entry => `${entry.sessionId}:${String(entry.seq)}`)).toEqual(['main:1', 'side:1', 'main:2', 'main:3'])
  expect(ledger.index(everything).totals()).toMatchObject({ requests: 4, cost: 24_000 })
})

it('notifies subscribers once per applied change', () => {
  const ledger = new CostLedgerStore()
  let calls = 0
  const stop = ledger.subscribe(() => { calls++ })
  ledger.replaceBill(main, [series(main, [row(1)])], [])
  settle(ledger, main, series(main, [row(1), row(2)]))
  expect(calls).toBe(2)
  stop()
  settle(ledger, main, null)
  expect(calls).toBe(2)
})
