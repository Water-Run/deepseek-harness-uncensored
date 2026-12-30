// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { UseResource } from '@deepseek-ai/dsh-client-resources/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type { SpendRequest, SpendSeries, SpendSnapshot } from '@deepseek-ai/dsh-spend-limit/types'
import type { SpendingState } from '../src/client/spending-controller.ts'
import type { CostLayoutSnapshot } from '../src/client/cost-layout.ts'
import { CostLedgerStore, type CostScope, type CostWindow } from '../src/client/cost-ledger.ts'
import { SessionCosts } from '../src/client/Costs.tsx'
import { balances, money, reconcile } from '../src/client/cost-report.ts'
import { COST_WIDGETS } from '../src/client/cost-widgets.ts'
import type { CostWidgetProps } from '../src/client/cost-widget-props.ts'
import { BalanceMix, BalanceReconcile, QuotaUsage, ReservedSettled } from '../src/client/cost-widget-balance.tsx'
import { ByModel, Ranking } from '../src/client/cost-widget-models.tsx'
import { CumulativeTrend } from '../src/client/cost-widget-time.tsx'
import { ByOrigin, LiveRate, PausedSessions, UnavailableSessions } from '../src/client/cost-widget-sessions.tsx'
import { Unpriced } from '../src/client/cost-widget-mix.tsx'
import { CostWidget, CostWidgetScope } from '../src/client/CostWidgets.tsx'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = makeTranslate(en)
const main = SessionId('main')
const side = SessionId('side')
const everything = { from: 0, to: Number.POSITIVE_INFINITY }

const row = (seq: number, over: Partial<SpendRequest> = {}): SpendRequest => ({
  seq, time: seq * 60_000, kind: 'answer', turn: 1, step: 1, provider: 'service', model: 'flash',
  input: 100, cacheRead: 300, cacheWrite: 0, output: 50, searches: 0, firstTokenMs: 200, durationMs: 1_000,
  parts: { input: 1_000, cacheRead: 2_000, cacheWrite: 0, output: 3_000, search: 0 }, cost: 6_000, ...over,
})

const snapshot: SpendSnapshot = {
  historyRevision: 1,
  preferences: { enabledPeriods: ['1d'], autoResume: false, limits: { '15m': 0, '1h': 0, '5h': 0, '1d': 10, '7d': 0, '30d': 0 } },
  paused: false,
  windows: [{ period: '1d', enabled: true, limit: 10, spent: 2, reserved: 1, uncertain: 0.5, remaining: 7 }],
  pending: 0, waiting: 0,
  pausedSessions: [{ sessionId: main, state: 'waiting', resumeAt: 1_700_000_000_000 }],
  nextExpiry: null, updatedAt: 0,
}

const series: SpendSeries[] = [
  { sessionId: main, billingId: main, requests: [row(1), row(2, { model: 'pro', cost: 60_000 })] },
  { sessionId: side, billingId: main, origin: 'side', requests: [row(1, { kind: 'search', searches: 2, cost: null, parts: null })] },
]

const idle = (() => ({ status: 'none', value: undefined, failure: undefined })) as UseResource

/**
 * @param over - Reads one test replaces.
 * @returns Everything a widget body reads, over one small shared ledger.
 */
function props(over: Partial<CostWidgetProps> = {}): CostWidgetProps {
  const ledger = new CostLedgerStore()
  ledger.replaceAll(series, [])
  return {
    index: ledger.index(everything),
    snapshot,
    quota: (over.snapshot ?? snapshot).windows.find(window => window.period === '1d'),
    historyFrom: 0,
    choosePeriod: vi.fn(),
    live: [],
    unavailable: [],
    samples: [],
    audit: undefined,
    now: 0,
    bill: undefined,
    label: id => id,
    showSession: vi.fn(),
    useResource: idle,
    t,
    ...over,
  }
}

it('draws the model ring with its ranking and falls back to the empty state', () => {
  const view = render(<ByModel {...props()} />)
  const ring = screen.getByRole('slider', { name: en['cost.widget.by-model'] })
  expect(ring.getAttribute('aria-valuemax')).toBe('2')
  expect(ring.getAttribute('aria-valuetext')).toContain('pro')
  expect(screen.getAllByRole('listitem')).toHaveLength(2)
  const empty = new CostLedgerStore()
  view.rerender(<ByModel {...props({ index: empty.index(everything) })} />)
  expect(screen.getByText(en['cost.widgetEmpty'])).toBeTruthy()
})

it('switches the ranking between models, conversations and turns', () => {
  render(<Ranking {...props()} />)
  expect(screen.getByText('pro')).toBeTruthy()
  const group = screen.getByRole('group', { name: en['cost.groupBy'] })
  expect(within(group).getAllByRole('button')).toHaveLength(3)
  fireEvent.click(within(group).getByRole('button', { name: en['cost.sessionId'] }))
  expect(screen.getByText('side')).toBeTruthy()
  expect(screen.queryByText('pro')).toBeNull()
})

it('counts unpriced requests and their share of the window', () => {
  render(<Unpriced {...props()} />)
  expect(screen.getByText(en['cost.unpriced'])).toBeTruthy()
  expect(screen.getByText(en['cost.shareOfRequests'].replace('{share}', '33.3%'))).toBeTruthy()
})

it('reads the in-flight rate and reports an idle panel', () => {
  const view = render(<LiveRate {...props({ live: [{ sessionId: main, time: 1, tokensPerSecond: 20, costPerMinute: 1_000 }] })} />)
  expect(screen.getByText('20.0')).toBeTruthy()
  expect(screen.getByText(money(1_000))).toBeTruthy()
  view.rerender(<LiveRate {...props({ live: [
    { sessionId: main, time: 1, tokensPerSecond: 20, costPerMinute: null },
    { sessionId: side, time: 1, tokensPerSecond: null, costPerMinute: null },
  ] })} />)
  expect(screen.getByText('≥ 20.0')).toBeTruthy()
  expect(screen.getByText('—')).toBeTruthy()
  expect(screen.queryByText(money(0))).toBeNull()
  view.rerender(<LiveRate {...props()} />)
  expect(screen.getByText(en['cost.noLive'])).toBeTruthy()
})

it('reports one reservation and one estimate when the same charge appears in six overlapping periods', () => {
  const periods = ['15m', '1h', '5h', '1d', '7d', '30d'] as const
  const windows = periods.map(period => ({ ...snapshot.windows[0]!, period }))
  render(<ReservedSettled {...props({ snapshot: { ...snapshot, windows } })} />)
  expect(screen.getByText(money(2_000_000))).toBeTruthy()
  expect(screen.getByText(money(1_000_000))).toBeTruthy()
  expect(screen.getByText(money(500_000))).toBeTruthy()
  expect(screen.getByText(en['spending.unknown'])).toBeTruthy()
  expect(screen.queryByText(money(12_000_000))).toBeNull()
})

it('uses the same final observation in the balance and credit composition charts', () => {
  const samples = balances(['12.40', '12.15', '42.15'].map((toppedUp, time) => ({
    time, wallets: [{ currency: 'CNY', toppedUp, granted: '2.50' }],
  })), { from: 0, to: 2 })
  const value = props({ samples, audit: reconcile([], samples) })
  render(<><BalanceReconcile {...value} /><BalanceMix {...value} /></>)
  expect(screen.getByRole('slider', { name: en['cost.widget.balance-reconcile'] }).getAttribute('aria-valuetext')).toContain('14.65')
  const mix = screen.getByRole('slider', { name: en['cost.widget.balance-mix'] })
  expect(mix.getAttribute('aria-valuemax')).toBe('2')
  expect(mix.getAttribute('aria-valuetext')).toContain('12.15')
})

it('lists paused conversations and opens the one that is clicked', () => {
  const showSession = vi.fn()
  render(<PausedSessions {...props({ showSession })} />)
  fireEvent.click(screen.getByRole('button', { name: 'main' }))
  expect(showSession).toHaveBeenCalledWith(main)
  expect(screen.getByText(en['cost.stateWaiting'])).toBeTruthy()
})

it('distinguishes a manual recovery from an empty list and missing quota observations', () => {
  const empty = new CostLedgerStore().index(everything)
  const value = props({ index: empty, snapshot: undefined, quota: undefined })
  const view = render(<><ByOrigin {...value} /><PausedSessions {...value} /><QuotaUsage {...value} /><ReservedSettled {...value} /></>)
  expect(screen.getAllByText(en['cost.widgetEmpty'])).toHaveLength(3)
  expect(screen.getByText(en['cost.noPaused'])).toBeTruthy()
  view.rerender(<PausedSessions {...props({ snapshot: { ...snapshot, pausedSessions: [
    { sessionId: side, state: 'blocked', resumeAt: null, requiresManualResume: true },
  ] } })} />)
  expect(screen.getByText(en['cost.stateBlocked'])).toBeTruthy()
  expect(screen.getByText(en['cost.manualResume'])).toBeTruthy()
})

it('counts the conversations whose ledger could not be read', () => {
  render(<UnavailableSessions {...props({ unavailable: [main, side] })} />)
  expect(screen.getByText(en['cost.partial'].replace('{count}', '2'))).toBeTruthy()
  expect(screen.getByText('side')).toBeTruthy()
})

it('shows rolling-window occupancy and the recorded history of the selected window', () => {
  const history = ((address: string) => ({
    status: 'live',
    failure: undefined,
    value: address.includes('window-history') ? [{ time: 1_000, total: 2_000_000 }, { time: 2_000, total: 3_000_000 }] : undefined,
  })) as UseResource
  render(<QuotaUsage {...props({ useResource: history })} />)
  const tile = screen.getByRole('button', { name: new RegExp('^' + en['spending.1d'], 'u') })
  expect(tile.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('slider', { name: en['cost.widget.quota-usage'] }).getAttribute('aria-valuemax')).toBe('2')
})

it('keeps the last chart only for the same period and reports an unreadable new period', () => {
  const disabled = { ...snapshot.windows[0]!, period: '5h' as const, limit: 0, enabled: false }
  const { historyRevision: _legacy, ...legacy } = snapshot
  const choosePeriod = vi.fn()
  const shared = { choosePeriod, snapshot: { ...legacy, windows: [...snapshot.windows, disabled] } }
  const history = (() => ({ status: 'live', failure: undefined, value: [{ time: 1000, total: 2_000_000 }] })) as UseResource
  const view = render(<QuotaUsage {...props({ ...shared, useResource: history })} />)
  view.rerender(<QuotaUsage {...props(shared)} />)
  expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toContain(money(2_000_000))
  fireEvent.click(screen.getByRole('button', { name: /5 hours/u }))
  expect(choosePeriod).toHaveBeenCalledWith('5h')
  const failed: UseResource = () => ({
    status: 'failed', failure: new RemoteError('gateway/internal', 'unavailable', {}), value: undefined,
  })
  view.rerender(<QuotaUsage {...props({ ...shared, quota: disabled, useResource: failed })} />)
  expect(screen.queryByRole('slider')).toBeNull()
  expect(screen.getByText(en['cost.failed'])).toBeTruthy()
})

it('clips the occupancy steps locally without reading a different history while dragging', () => {
  const addresses: string[] = []
  const history = ((address: string) => {
    addresses.push(address)
    return { status: 'live', failure: undefined, value: [
      { time: 0, total: 1_000_000 }, { time: 150_000, total: 2_000_000 }, { time: 180_000, total: 3_000_000 },
    ] }
  }) as UseResource
  const ledger = new CostLedgerStore()
  const inside = (from: number, to: number) => <QuotaUsage {...props({ useResource: history, index: ledger.index({ from, to }) })} />
  const view = render(inside(120_000, 180_000))
  const slider = screen.getByRole('slider', { name: en['cost.widget.quota-usage'] })
  expect(slider.getAttribute('aria-valuetext')).toContain(money(2_000_000))
  fireEvent.keyDown(slider, { key: 'Home' })
  expect(slider.getAttribute('aria-valuetext')).toContain(money(1_000_000))
  view.rerender(inside(150_000, 170_000))
  expect(slider.getAttribute('aria-valuetext')).toContain(money(2_000_000))
  view.rerender(inside(180_000, 180_000))
  expect(screen.getByText(en['cost.widgetEmpty'])).toBeTruthy()
  view.rerender(inside(200_000, 220_000))
  expect(screen.queryByRole('slider')).toBeNull()
  expect(new Set(addresses).size).toBe(1)
})

it('stacks the running cost of every surface', () => {
  render(<CumulativeTrend {...props()} />)
  const area = screen.getByRole('slider', { name: en['cost.widget.cumulative-trend'] })
  expect(area.getAttribute('aria-valuetext')).toContain(en['cost.main'])
  expect(area.getAttribute('aria-valuetext')).toContain(en['cost.side'])
})

it('renders the body of a placed widget and nothing for an unknown id', () => {
  render(<CostWidgetScope value={props()}>
    <CostWidget id="by-kind" />
    <CostWidget id="not-a-widget" />
  </CostWidgetScope>)
  expect(screen.getAllByRole('slider')).toHaveLength(1)
})

it('keeps the live widget and stream on the same bill, including its side questions', () => {
  const placed = { preset: 'custom' as const,
    widgets: [{ id: 'by-model', size: 'M' as const }, { id: 'live-rate', size: 'S' as const }],
    range: { tier: 'all' as const, start: 0, end: 100 } }
  const layoutState = createSnapshotStore<CostLayoutSnapshot>({
    status: 'ready', layout: placed, host: placed, draft: undefined, failed: false, writable: true,
  })
  const ledger = new CostLedgerStore()
  const readings = { ...snapshot, live: [
    { sessionId: main, time: 90_000, tokensPerSecond: 10, costPerMinute: 100 },
    { sessionId: side, time: 90_000, tokensPerSecond: 12, costPerMinute: 130 },
    { sessionId: SessionId('other'), time: 90_000, tokensPerSecond: 500, costPerMinute: 1_000 },
  ] }
  const another = SessionId('another-side')
  const listing = createSnapshotStore({ ids: [main, side, another], byId: {
    [main]: { id: main, displayTitle: 'Main' },
    [side]: { id: side, displayTitle: 'Other question', origin: 'side', parentId: main },
    [another]: { id: another, origin: 'side', parentId: main, projectionValues: { sessionSpendRevision: 3 } },
  } })
  const panel = {
    t, sessionId: main, saveCsv: async () => {}, useProjection: () => undefined,
    useSession: bindSnapshotSelector(createSnapshotStore({ sessionId: main, running: false })),
    useSessions: bindSnapshotSelector(listing),
    useSpending: bindSnapshotSelector(createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: readings })),
    useWallet: () => undefined,
    useLayout: bindSnapshotSelector(layoutState),
    layoutWrites: {
      preset: () => Promise.resolve(true), widgets: () => Promise.resolve(true),
      range: () => Promise.resolve(true), discard: () => {},
    },
    useLedger: bindSnapshotSelector(ledger),
    ledgerIndex: (window: CostWindow, scope?: CostScope) => ledger.index(window, scope),
    ledgerRows: () => ledger.rows(),
    feedLedger: () => {},
    useResource: () => ({ status: 'live', failure: undefined, value: undefined }),
  } as Parameters<typeof SessionCosts>[0]
  const view = render(<SessionCosts {...panel} />)
  expect(screen.getByText('22.0')).toBeTruthy()
  view.unmount()
  ledger.replaceAll([series[0]!], [], { revision: 1, sessions: [], snapshot: readings })
  render(<SessionCosts {...panel} />)
  expect(screen.getByRole('slider', { name: en['cost.widget.by-model'] })).toBeTruthy()
  expect(screen.getByText('22.0')).toBeTruthy()
  expect(screen.getByText(money(230))).toBeTruthy()
  expect(screen.queryByText('522.0')).toBeNull()
})

it('renders every catalogued widget without throwing', () => {
  const value = props()
  for (const widget of COST_WIDGETS) {
    const view = render(<CostWidgetScope value={value}><CostWidget id={widget.id} /></CostWidgetScope>)
    expect(view.container.textContent, widget.id).not.toBe('')
    view.unmount()
  }
})

it('switches between single-column tabs and two-column layout at the 740px container breakpoint', () => {
  const callbacks: (() => void)[] = []
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { callbacks.push(callback) }
    observe() {}
    disconnect() {}
  })
  try {
    const placed = {
      preset: 'custom' as const,
      widgets: [{ id: 'by-model', size: 'M' as const }],
      range: { tier: 'all' as const, start: 0, end: 100 },
    }
    const layoutState = createSnapshotStore<CostLayoutSnapshot>({
      status: 'ready', layout: placed, host: placed, draft: undefined, failed: false, writable: true,
    })
    const ledger = new CostLedgerStore()
    ledger.replaceAll([series[0]!], [])
    const readings = {
      ...snapshot,
      live: [{ sessionId: main, time: 90_000, tokensPerSecond: 10, costPerMinute: 100 }],
    }
    const listing = createSnapshotStore({ ids: [main], byId: { [main]: { id: main, displayTitle: 'Main' } } })
    const panel = {
      t, sessionId: main, saveCsv: async () => {}, useProjection: () => undefined,
      useSession: bindSnapshotSelector(createSnapshotStore({ sessionId: main, running: true })),
      useSessions: bindSnapshotSelector(listing),
      useSpending: bindSnapshotSelector(createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: readings })),
      useWallet: () => undefined,
      useLayout: bindSnapshotSelector(layoutState),
      layoutWrites: {
        preset: () => Promise.resolve(true), widgets: () => Promise.resolve(true),
        range: () => Promise.resolve(true), discard: () => {},
      },
      useLedger: bindSnapshotSelector(ledger),
      ledgerIndex: (window: CostWindow, scope?: CostScope) => ledger.index(window, scope),
      ledgerRows: () => ledger.rows(),
      feedLedger: () => {},
      useResource: () => ({ status: 'live', failure: undefined, value: undefined }),
    } as Parameters<typeof SessionCosts>[0]
    const view = render(<SessionCosts {...panel} />)
    const report = view.container.firstElementChild as HTMLElement
    let width = 720
    Object.defineProperty(report, 'clientWidth', { get: () => width, configurable: true })
    act(() => { for (const callback of callbacks) callback() })

    const tablist = screen.getByRole('tablist', { name: en['cost.viewMode'] })
    const chartsTab = within(tablist).getByRole('tab', { name: en['cost.mobileCharts'] })
    const streamTab = within(tablist).getByRole('tab', { name: new RegExp(en['cost.mobileStream'], 'u') })
    expect(chartsTab.getAttribute('aria-selected')).toBe('true')
    fireEvent.click(streamTab)
    expect(streamTab.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('region', { name: en['cost.details'] })).toBeTruthy()
    fireEvent.click(chartsTab)
    expect(chartsTab.getAttribute('aria-selected')).toBe('true')

    width = 960
    act(() => { for (const callback of callbacks) callback() })
    expect(screen.queryByRole('tablist', { name: en['cost.viewMode'] })).toBeNull()
    view.unmount()

    vi.stubGlobal('ResizeObserver', undefined)
    const fallbackView = render(<SessionCosts {...panel} />)
    expect(screen.queryByRole('tablist', { name: en['cost.viewMode'] })).toBeNull()
    fallbackView.unmount()
  } finally {
    vi.unstubAllGlobals()
  }
})
