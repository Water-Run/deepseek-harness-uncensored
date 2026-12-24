import { expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendOrigin, SpendRequest, SpendSeries, SpendSnapshot } from '@deepseek-ai/dsh-spend-limit/types'
import { CostLedgerStore, HISTOGRAM_EDGES, contextOf, hitOf, meanOf, tokensOf, type CostWindow } from '../src/client/cost-ledger.ts'

const main = SessionId('main')
const side = SessionId('side')
const everything: CostWindow = { from: 0, to: Number.POSITIVE_INFINITY }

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

it('folds one window into totals, buckets, groups and the cost histogram', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceAll([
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

it('adds and removes rows without rebuilding the index', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceAll([series(main, [row(1)])], [])
  const index = ledger.index(everything)
  const before = index.version
  ledger.mergeSession(main, series(main, [row(1), row(2)]))
  expect(ledger.index(everything)).toBe(index)
  expect(index.version).toBeGreaterThan(before)
  expect(index.totals()).toMatchObject({ cost: 12_000, requests: 2 })
  expect(index.groups('model')).toHaveLength(1)
  ledger.mergeSession(main, null)
  expect(ledger.index(everything)).toBe(index)
  expect(index.totals()).toMatchObject({ cost: 0, requests: 0 })
  expect(index.groups('model')).toEqual([])
  expect(index.buckets()).toEqual([])
  expect(ledger.rows()).toEqual([])
})

it('replaces a changed row instead of counting it twice', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceAll([series(main, [row(1), row(2)])], [])
  const index = ledger.index(everything)
  const repriced = row(2, { cost: 9_000, parts: { input: 9_000, cacheRead: 0, cacheWrite: 0, output: 0, search: 0 } })
  ledger.mergeSession(main, series(main, [row(1), repriced]))
  expect(ledger.index(everything)).toBe(index)
  expect(index.totals()).toMatchObject({ cost: 15_000, requests: 2 })
  expect(ledger.rows().map(entry => entry.cost)).toEqual([6_000, 9_000])
})

it('keeps rows outside the window out and rebuilds for a new window', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceAll([series(main, [row(1), row(5)])], [])
  const narrow = ledger.index({ from: 0, to: 120_000 })
  expect(narrow.totals()).toMatchObject({ cost: 6_000, requests: 1 })
  const wide = ledger.index({ from: 0, to: 600_000 })
  expect(wide).not.toBe(narrow)
  expect(wide.totals()).toMatchObject({ cost: 12_000, requests: 2 })
  expect(ledger.index({ from: 0, to: 600_000 })).toBe(wide)
  ledger.mergeSession(main, series(main, [row(1), row(5), row(15)]))
  expect(ledger.index({ from: 0, to: 600_000 }).totals()).toMatchObject({ requests: 2 })
  expect(ledger.index({ from: 0, to: 1_000_000 }).totals()).toMatchObject({ requests: 3 })
})

it('plans a full read only when a durable change names no conversation', () => {
  const ledger = new CostLedgerStore()
  ledger.replaceAll([series(main, [row(1)])], [])
  expect(ledger.applyFrame({ revision: 1, sessions: [], snapshot: snapshot(1) })).toEqual({ dirty: [], resync: false })
  expect(ledger.applyFrame({ revision: 2, sessions: [main], snapshot: snapshot(2) })).toEqual({ dirty: [main], resync: false })
  expect(ledger.applyFrame({ revision: 3, sessions: [], snapshot: snapshot(2) })).toEqual({ dirty: [], resync: false })
  expect(ledger.applyFrame({ revision: 4, sessions: [], snapshot: snapshot(3) })).toEqual({ dirty: [], resync: true })
  expect(ledger.getSnapshot()).toMatchObject({ revision: 4, historyRevision: 3, complete: true })
})

it('notifies subscribers once per applied change', () => {
  const ledger = new CostLedgerStore()
  let calls = 0
  const stop = ledger.subscribe(() => { calls++ })
  ledger.replaceAll([series(main, [row(1)])], [])
  ledger.mergeSession(main, series(main, [row(1), row(2)]))
  expect(calls).toBe(2)
  stop()
  ledger.mergeSession(main, null)
  expect(calls).toBe(2)
})
