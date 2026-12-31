// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendRequest, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'
import type { SpendingState } from '../src/client/spending-controller.ts'
import type { CostLayoutSnapshot } from '../src/client/cost-layout.ts'
import { CostLedgerStore, type CostScope, type CostWindow } from '../src/client/cost-ledger.ts'
import { BATCH_ITEMS } from '../src/client/cost-stream-model.ts'
import { SessionCosts } from '../src/client/Costs.tsx'
import { costCsv, type Charge } from '../src/client/cost-report.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

// One shared layout: the whole conversation is sampled until a test narrows it.
const whole = { preset: 'overview' as const, widgets: [], range: { tier: 'all', start: 0, end: 100 } }
const layout = createSnapshotStore<CostLayoutSnapshot>({
  status: 'ready', layout: whole, host: whole, draft: undefined, failed: false, writable: true,
})
const ledger = new CostLedgerStore()
const ledgerProps = {
  useLedger: bindSnapshotSelector(ledger),
  ledgerIndex: (window: CostWindow, scope?: CostScope) => ledger.index(window, scope),
  ledgerRows: () => ledger.rows(),
  feedLedger: (bill: SessionId, series: readonly SpendSeries[], unavailable: readonly SessionId[]) => {
    ledger.replaceBill(bill, series, unavailable)
  },
}
const layoutWrites = {
  preset: () => Promise.resolve(true),
  widgets: () => Promise.resolve(true),
  range: () => Promise.resolve(true),
  discard: () => {},
}

const sessionId = SessionId('long-conversation')
function charges(count: number) {
  const series: SpendSeries[] = []
  for (let start = 0; start < count; start += 500) {
    const requests: SpendRequest[] = Array.from({ length: Math.min(500, count - start) }, (_, i) => {
      const seq = start + i
      const input = 40 + seq % 2000
      const output = 8 + seq % 512
      const cacheRead = seq % 4 * 200
      const priced = seq % 97 !== 0
      return {
        seq, time: 1_700_000_000_000 + seq * 120_000, kind: seq % 31 === 0 ? 'summary' : seq % 13 === 0 ? 'retry' : 'answer',
        turn: Math.floor(seq / 3) + 1, step: seq % 3 + 1, input, output, cacheRead, cacheWrite: 0,
        provider: priced ? 'service' : 'other', model: priced ? 'model' : 'unknown',
        durationMs: 1024 + seq % 100, firstTokenMs: 80, searches: 0,
        cost: priced ? input + output + cacheRead : null,
        parts: priced ? { input, output, cacheRead, cacheWrite: 0, search: 0 } : null,
      }
    })
    series.push({ sessionId, billingId: sessionId, requests })
  }
  return { series, unavailable: [] }
}

/** The panel's resource hook: no Host stream, so the full history read feeds the shared ledger. */
function resources(data: ReturnType<typeof charges> | undefined, record?: string[]) {
  return (address: string) => {
    if (address.startsWith('dsh-resource://cost-stream/')) {
      return { status: 'none' as const, failure: undefined, value: undefined }
    }
    const history = address.startsWith('dsh-resource://cost-history/')
    if (history) record?.push(address)
    return {
      status: data ? 'live' as const : 'loading' as const,
      failure: undefined,
      value: history ? data : undefined,
    }
  }
}

it('keeps complete totals and CSV rows across refreshed, paged histories', () => {
  const t = makeTranslate(en)
  const session = createSnapshotStore({ sessionId, running: false })
  const listing = createSnapshotStore({ ids: [sessionId], byId: { [sessionId]: { id: sessionId, displayTitle: 'History' } } })
  const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
  let csv = ''
  const saveCsv = async (rows: Charge[]) => { csv = costCsv(rows) }
  const props = (revision: number, data: ReturnType<typeof charges> | undefined) => ({
    t, sessionId, saveCsv, useProjection: () => revision,
    useSession: bindSnapshotSelector(session), useSessions: bindSnapshotSelector(listing),
    useSpending: bindSnapshotSelector(state), useWallet: () => undefined,
    useLayout: bindSnapshotSelector(layout), layoutWrites, ...ledgerProps,
    useResource: resources(data),
  }) as Parameters<typeof SessionCosts>[0]

  const view = render(<SessionCosts {...props(10_000, charges(10_000))} />)
  // The stream starts on turns and loads one exact batch of the newest groups.
  expect(screen.getByRole('button', { name: t('cost.loadEarlier') })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: t('cost.byRequest') }))
  expect(screen.getByText(t('cost.loaded', { count: BATCH_ITEMS, total: 10_000 }))).toBeTruthy()
  for (const count of [10_001, 10_002, 10_003]) {
    view.rerender(<SessionCosts {...props(count, charges(count))} />)
    expect(screen.getByText(t('cost.loaded', { count: BATCH_ITEMS, total: count }))).toBeTruthy()
  }
  view.rerender(<SessionCosts {...props(10_004, charges(10_004))} />)
  fireEvent.click(screen.getByRole('button', { name: t('cost.export') }))
  const lines = csv.trimEnd().split('\r\n')
  expect(lines).toHaveLength(10_005)
  expect(lines[1]).toContain('"long-conversation",0,1,1,')
  expect(lines.at(-1)).toContain('"long-conversation",10003,3335,2,')
}, 60_000)

it('keeps the surface filter, the stream and the export on one selection', () => {
  const t = makeTranslate(en)
  const quick = SessionId('session-btw-0f8fad5b-d9cb-469f-a165-70867728950e')
  const sample = charges(4)
  sample.series.push({ ...sample.series[0]!, sessionId: quick, origin: 'btw', requests: sample.series[0]!.requests.slice(1, 3) })
  const listing = createSnapshotStore({ ids: [sessionId], byId: { [sessionId]: { id: sessionId, displayTitle: 'History' } } })
  const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
  let saved: Charge[] = []
  const props = {
    t, sessionId, saveCsv: async (rows: Charge[]) => { saved = rows }, useProjection: () => 1,
    useSession: bindSnapshotSelector(createSnapshotStore({ sessionId, running: false })), useSessions: bindSnapshotSelector(listing),
    useSpending: bindSnapshotSelector(state), useWallet: () => undefined,
    useLayout: bindSnapshotSelector(layout), layoutWrites, ...ledgerProps,
    useResource: resources(sample),
  } as Parameters<typeof SessionCosts>[0]
  const { container } = render(<SessionCosts {...props} />)
  const origins = screen.getByRole('group', { name: t('cost.sources') })
  fireEvent.click(within(origins).getByRole('button', { name: t('cost.btw') }))
  expect(screen.getByText(t('cost.filtered', { count: 2, total: 6 }))).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: t('cost.byRequest') }))
  expect(container.querySelectorAll('[data-kind="row"]')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: t('cost.export') }))
  expect(saved.map(row => [row.sessionId, row.origin])).toEqual([[quick, 'btw'], [quick, 'btw']])
  fireEvent.click(screen.getByRole('button', { name: t('cost.clearFilter') }))
  expect(container.querySelectorAll('[data-kind="row"]')).toHaveLength(6)
})

it('streams and exports only the requests inside a narrowed window', () => {
  vi.useFakeTimers({ now: 1_700_000_360_001 })
  try {
    const t = makeTranslate(en)
    const later = { ...whole, range: { tier: 'all', start: 50, end: 100 } }
    const narrowed = createSnapshotStore<CostLayoutSnapshot>({
      status: 'ready', layout: later, host: later, draft: undefined, failed: false, writable: true,
    })
    const listing = createSnapshotStore({ ids: [sessionId], byId: { [sessionId]: { id: sessionId, displayTitle: 'History' } } })
    const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
    let saved: Charge[] = []
    const props = {
      t, sessionId, saveCsv: async (rows: Charge[]) => { saved = rows }, useProjection: () => 1,
      useSession: bindSnapshotSelector(createSnapshotStore({ sessionId, running: false })), useSessions: bindSnapshotSelector(listing),
      useSpending: bindSnapshotSelector(state), useWallet: () => undefined,
      useLayout: bindSnapshotSelector(narrowed), layoutWrites, ...ledgerProps,
      useResource: resources(charges(4)),
    } as Parameters<typeof SessionCosts>[0]
    const { container } = render(<SessionCosts {...props} />)
    fireEvent.click(screen.getByRole('button', { name: t('cost.byRequest') }))
    expect(container.querySelectorAll('[data-kind="row"]')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: t('cost.export') }))
    expect(saved.map(row => row.seq)).toEqual([2, 3])
  } finally {
    vi.useRealTimers()
  }
})

it('ignores unrelated session revisions, throttles active turns without starving, and flushes on completion', () => {
  vi.useFakeTimers()
  try {
    const t = makeTranslate(en)
    const otherId = SessionId('unrelated-session')
    const session = createSnapshotStore({ sessionId, running: true })
    const listing = createSnapshotStore({
      ids: [sessionId, otherId],
      byId: {
        [sessionId]: { id: sessionId, displayTitle: 'Active', projectionValues: { sessionSpendRevision: 1 } },
        [otherId]: { id: otherId, displayTitle: 'Other', projectionValues: { sessionSpendRevision: 1 } },
      },
    })
    const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
    const historyAddresses: string[] = []
    const sample = charges(2)
    const refreshLimits = vi.fn()
    const props = (revision: number | undefined) => ({
      t, sessionId, saveCsv: async () => {}, useProjection: () => revision,
      refreshLimits,
      useSession: bindSnapshotSelector(session), useSessions: bindSnapshotSelector(listing),
      useSpending: bindSnapshotSelector(state), useWallet: () => undefined,
      useLayout: bindSnapshotSelector(layout), layoutWrites, ...ledgerProps,
      useResource: resources(sample, historyAddresses),
    }) as Parameters<typeof SessionCosts>[0]

    const view = render(<SessionCosts {...props(1)} />)
    const initialAddress = historyAddresses.at(-1)!
    expect(initialAddress).not.toContain(otherId)

    // Unrelated session activity must not churn the current conversation's cost-history address.
    act(() => {
      listing.set({
        ids: [sessionId, otherId],
        byId: {
          [sessionId]: { id: sessionId, displayTitle: 'Active', projectionValues: { sessionSpendRevision: 1 } },
          [otherId]: { id: otherId, displayTitle: 'Other', projectionValues: { sessionSpendRevision: 99 } },
        },
      })
    })
    expect(historyAddresses.at(-1)).toBe(initialAddress)

    // Active-turn bursts coalesce instead of changing the address on every intermediate step.
    view.rerender(<SessionCosts {...props(2)} />)
    act(() => { vi.advanceTimersByTime(900) })
    view.rerender(<SessionCosts {...props(3)} />)
    expect(historyAddresses.at(-1)).toBe(initialAddress)

    // Deadline throttle fires without being reset by intermediate bursts.
    act(() => { vi.advanceTimersByTime(600) })
    const throttledAddress = historyAddresses.at(-1)!
    expect(throttledAddress).not.toBe(initialAddress)

    // Finishing the turn flushes immediately without waiting for the next interval.
    view.rerender(<SessionCosts {...props(4)} />)
    expect(historyAddresses.at(-1)).toBe(throttledAddress)
    act(() => { session.set({ sessionId, running: false }) })
    expect(historyAddresses.at(-1)).not.toBe(throttledAddress)
    act(() => { session.set({ sessionId, running: true }) })
    view.rerender(<SessionCosts {...props(5)} />)
    view.rerender(<SessionCosts {...props(4)} />)
    fireEvent.click(screen.getByRole('button', { name: t('balance.refresh') }))
    view.rerender(<SessionCosts {...props(6)} />)
    fireEvent.click(screen.getByRole('button', { name: t('balance.refresh') }))
    expect(refreshLimits).toHaveBeenCalledTimes(2)
    view.rerender(<SessionCosts {...props(undefined)} />)
    view.unmount()
  } finally {
    vi.useRealTimers()
  }
})

it('reads the conversation range and wallet, routes layout changes, and never reapplies failed history over newer rows', () => {
  const t = makeTranslate(en)
  const loaded = charges(3)
  const newer = charges(5)
  const store = new CostLedgerStore()
  const placed = { ...whole, widgets: [{ id: 'balance-reconcile', size: 'L' as const }], range: { tier: 'all', start: 0, end: 80 } }
  const settings = createSnapshotStore<CostLayoutSnapshot>({
    status: 'ready', layout: placed, host: placed, draft: undefined, failed: false, writable: true,
  })
  const session = createSnapshotStore({ sessionId, running: false })
  const listing = createSnapshotStore({ ids: [sessionId, SessionId('aside')], byId: {
    [sessionId]: { id: sessionId, displayTitle: 'History', projectionValues: { sessionSpendRevision: 4 } },
    aside: { id: SessionId('aside'), displayTitle: '', origin: 'side', parentId: sessionId },
  } })
  const wallet = createSnapshotStore({ data: { samples: [100, Date.now()].map(time => ({
    time, wallets: [{ currency: 'CNY', toppedUp: '1', granted: '0' }],
  })) } })
  const spending = createSnapshotStore<SpendingState>({ failed: false, data: undefined, saving: false, toast: null })
  const release = vi.fn()
  const inspectHistory = vi.fn(() => release)
  const writes = { preset: vi.fn(), widgets: vi.fn(), range: vi.fn(), discard: vi.fn() }
  const feedLedger = vi.fn((bill: SessionId, series: readonly SpendSeries[], unavailable: readonly SessionId[]) => {
    store.replaceBill(bill, series, unavailable)
  })
  const properties = (status: 'live' | 'failed') => ({
    t, sessionId, useProjection: () => 4, useSession: bindSnapshotSelector(session),
    useSessions: bindSnapshotSelector(listing),
    useLayout: bindSnapshotSelector(settings), layoutWrites: writes, useLedger: bindSnapshotSelector(store),
    useWallet: bindSnapshotSelector(wallet), useSpending: bindSnapshotSelector(spending), inspectHistory,
    refreshLimits: vi.fn(), showSession: vi.fn(), saveCsv: vi.fn(),
    ledgerIndex: (window: CostWindow, scope?: CostScope) => store.index(window, scope), ledgerRows: () => store.rows(), feedLedger,
    useResource: (address: string) => address.includes('cost-history')
      ? { status, value: loaded, failure: undefined }
      : { status: 'none', value: undefined, failure: undefined },
  }) as Parameters<typeof SessionCosts>[0]
  const view = render(<SessionCosts {...properties('live')} />)
  expect(inspectHistory).toHaveBeenCalledOnce()
  expect(store.rows()).toHaveLength(3)
  fireEvent.click(screen.getByRole('button', { name: t('cost.range1h') }))
  expect(writes.range).toHaveBeenCalledWith({ tier: '1h', start: 0, end: 80 })
  expect(screen.queryByRole('button', { name: t('cost.presetTime') })).toBeNull()
  expect(screen.queryByRole('button', { name: t('cost.removeWidget') })).toBeNull()
  act(() => {
    store.replaceBill(sessionId, [...newer.series, { sessionId: SessionId('empty'), billingId: sessionId, requests: [] }], [])
    spending.set({ ...spending.getSnapshot(), failed: true })
  })
  view.rerender(<SessionCosts {...properties('failed')} />)
  expect(store.rows()).toHaveLength(5)
  expect(feedLedger).toHaveBeenCalledOnce()
  expect(screen.getByRole('alert').textContent).toContain(t('cost.failed'))
  view.unmount()
  expect(release).toHaveBeenCalledOnce()
})

it('shows placeholders and the row count until the bill is read, then keeps the rows visible during a refresh', () => {
  const t = makeTranslate(en)
  const store = new CostLedgerStore()
  const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
  const listing = createSnapshotStore({ ids: [sessionId], byId: { [sessionId]: { id: sessionId, displayTitle: 'History' } } })
  const addresses: string[] = []
  let status: 'loading' | 'live' = 'loading'
  const props = () => ({
    t, sessionId, saveCsv: async () => {}, useProjection: () => 1, refreshLimits: vi.fn(), showSession: vi.fn(),
    useSession: bindSnapshotSelector(createSnapshotStore({ sessionId, running: false })), useSessions: bindSnapshotSelector(listing),
    useSpending: bindSnapshotSelector(state), useWallet: () => undefined, useLayout: bindSnapshotSelector(layout), layoutWrites,
    ledgerIndex: (window: CostWindow, scope?: CostScope) => store.index(window, scope), ledgerRows: () => store.rows(),
    useLedger: bindSnapshotSelector(store), feedLedger: vi.fn(),
    useResource: (address: string) => {
      if (address !== '') addresses.push(address)
      return { status: address === '' ? 'none' : status, value: undefined, failure: undefined }
    },
  }) as never as Parameters<typeof SessionCosts>[0]
  const view = render(<SessionCosts {...props()} />)
  const busy = () => view.container.querySelector('[data-layout][aria-busy="true"]')
  expect(busy()).toBeTruthy()
  expect(view.container.querySelector('[data-cost-skeleton]')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toBe(t('cost.loading'))
  expect(screen.queryByText(t('cost.widgetEmpty'))).toBeNull()
  act(() => { store.progress(sessionId, 500) })
  expect(screen.getByRole('status').textContent).toBe(t('cost.loadingRows', { count: 500 }))

  status = 'live'
  act(() => { store.replaceBill(sessionId, charges(4).series, []) })
  expect(busy()).toBeNull()
  expect(view.container.querySelector('[data-cost-skeleton]')).toBeNull()

  const opened = addresses.at(-1)
  status = 'loading'
  fireEvent.click(screen.getByRole('button', { name: t('balance.refresh') }))
  expect(addresses.at(-1)).not.toBe(opened)
  expect(busy()).toBeNull()
  expect(view.container.querySelector('div[aria-hidden][data-active="true"]')).toBeTruthy()
  expect(view.container.querySelectorAll('[data-cost-timeline] [data-lane]')).toHaveLength(4)
})

it('leaves the charts and the stream alone when only the clock advances', () => {
  vi.useFakeTimers()
  try {
    const translate = makeTranslate(en)
    const asked = new Set<string>()
    const t: typeof translate = (key, ...rest) => { asked.add(key); return translate(key, ...rest) }
    const store = new CostLedgerStore()
    store.replaceBill(sessionId, charges(30).series, [])
    const listing = createSnapshotStore({ ids: [sessionId], byId: { [sessionId]: { id: sessionId, displayTitle: 'History' } } })
    render(<SessionCosts {...{
      t, sessionId, saveCsv: async () => {}, useProjection: () => 1, refreshLimits: vi.fn(), showSession: vi.fn(),
      useSession: bindSnapshotSelector(createSnapshotStore({ sessionId, running: true })), useSessions: bindSnapshotSelector(listing),
      useSpending: bindSnapshotSelector(createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })),
      useWallet: () => undefined, useLayout: bindSnapshotSelector(layout), layoutWrites, feedLedger: vi.fn(),
      ledgerIndex: (window: CostWindow, scope?: CostScope) => store.index(window, scope), ledgerRows: () => store.rows(),
      useLedger: bindSnapshotSelector(store), useResource: () => ({ status: 'live', value: undefined, failure: undefined }),
    } as never as Parameters<typeof SessionCosts>[0]} />)
    // `cost.export` belongs to the stream and `cost.requests` to the charts; the time bar reads `cost.range1h`.
    expect([...asked]).toEqual(expect.arrayContaining(['cost.export', 'cost.requests', 'cost.range1h']))
    asked.clear()
    act(() => { vi.advanceTimersByTime(1_000) })
    expect(asked).toContain('cost.range1h')
    expect(asked).not.toContain('cost.export')
    expect(asked).not.toContain('cost.requests')
  } finally {
    vi.useRealTimers()
  }
})
