// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendOrigin, SpendRequest } from '@deepseek-ai/dsh-spend-limit/types'
import { CostStream, type CostStreamProps } from '../src/client/CostStream.tsx'
import {
  BATCH_ITEMS, ROW_HEIGHT, everyRow, filterCostRows, groupCostRows, layoutOf, streamItems, trailingGroups, visibleRange,
} from '../src/client/cost-stream-model.ts'
import { type Charge } from '../src/client/cost-report.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = makeTranslate(en)
const main = SessionId('main')
const other = SessionId('other')
const BASE = 1_700_000_000_000

const row = (seq: number, over: Partial<SpendRequest> = {}): SpendRequest => ({
  seq, time: BASE + seq * 60_000, kind: 'answer', turn: 1, step: 1, provider: 'service', model: 'flash',
  input: 100, cacheRead: 300, cacheWrite: 0, output: 50, searches: 0, firstTokenMs: 200, durationMs: 1_000,
  parts: { input: 1_000, cacheRead: 2_000, cacheWrite: 0, output: 3_000, search: 0 }, cost: 6_000, ...over,
})

const charge = (sessionId: SessionId, billingId: SessionId, origin: SpendOrigin, request: SpendRequest): Charge =>
  ({ sessionId, billingId, origin, ...request })

const mixed: Charge[] = [
  charge(main, main, 'main', row(1)),
  charge(main, main, 'main', row(2, { kind: 'search', searches: 2, cost: null, parts: null })),
  charge(other, other, 'main', row(3, { model: 'pro', cost: 60_000 })),
]

/** @param over - Reads one test replaces. @returns The props of a stream over the shared ledger. */
function props(over: Partial<CostStreamProps> = {}): CostStreamProps {
  return {
    id: undefined,
    rows: [],
    live: [],
    billed: new Map(),
    label: id => id,
    showSession: vi.fn(),
    saveCsv: vi.fn(() => Promise.resolve()),
    unavailable: 0,
    loading: false,
    refreshing: false,
    failures: [],
    refresh: vi.fn(),
    t,
    ...over,
  }
}

it('filters, groups, batches and measures the rows of one window', () => {
  expect(filterCostRows(mixed, everyRow)).toHaveLength(3)
  expect(filterCostRows(mixed, { ...everyRow, query: ' pro ' })).toHaveLength(1)
  expect(filterCostRows(mixed, { ...everyRow, kind: 'search' })).toHaveLength(1)
  expect(filterCostRows(mixed, { ...everyRow, unpriced: true })).toHaveLength(1)
  expect(filterCostRows(mixed, { ...everyRow, origin: 'side' })).toHaveLength(0)

  const sessions = groupCostRows(mixed, 'session', 'hour')
  expect(sessions.map(group => group.sessionId)).toEqual([other, main])
  expect(sessions[1]?.rows).toHaveLength(2)
  expect(sessions[1]?.rows[0]?.seq).toBe(2)
  expect(groupCostRows(mixed, 'turn', 'hour').map(group => group.key)).toEqual(['t:other#1', 't:main#1'])
  expect(groupCostRows(mixed, 'time', 'day')).toHaveLength(1)
  const requests = groupCostRows(mixed, 'request', 'hour')
  expect(requests.map(group => group.rows.length)).toEqual([1, 1, 1])
  expect(requests[0]?.rows[0]?.seq).toBe(3)

  const many = Array.from({ length: 3 * BATCH_ITEMS }, (_, index) => charge(main, main, 'main', row(index + 1)))
  const flat = groupCostRows(many, 'request', 'hour')
  expect(trailingGroups(flat, 1)).toHaveLength(BATCH_ITEMS)
  expect(trailingGroups(flat, 2)).toHaveLength(2 * BATCH_ITEMS)
  expect(trailingGroups(flat, 4)).toHaveLength(3 * BATCH_ITEMS)

  const items = streamItems(requests, new Set(), [])
  const layout = layoutOf(items)
  expect(layout.total).toBe(3 * ROW_HEIGHT)
  expect(visibleRange(layout, 0, 100, 0)).toEqual({ first: 0, last: 2 })
  expect(visibleRange(layout, ROW_HEIGHT, 100, 0)).toEqual({ first: 1, last: 2 })
  expect(streamItems(requests, new Set([requests[0]?.key ?? '']), []).filter(item => item.kind === 'row')).toHaveLength(2)
})

it('renders only the lines the viewport shows and loads one exact batch at a time', () => {
  const rows = Array.from({ length: 500 }, (_, index) => charge(main, main, 'main', row(index + 1)))
  const { container } = render(<CostStream {...props({ rows })} />)
  fireEvent.click(screen.getByRole('button', { name: t('cost.byRequest') }))
  expect(screen.getByText(t('cost.loaded', { count: BATCH_ITEMS, total: 500 }))).toBeTruthy()
  const lines = container.querySelectorAll('[data-kind]')
  expect(lines.length).toBeGreaterThan(0)
  expect(lines.length).toBeLessThan(60)
  fireEvent.click(screen.getByRole('button', { name: t('cost.loadEarlier') }))
  expect(screen.getByText(t('cost.loaded', { count: 2 * BATCH_ITEMS, total: 500 }))).toBeTruthy()
  expect(container.querySelectorAll('[data-kind]').length).toBeLessThan(60)
})

it('groups by bill, collapses a group and exports exactly the filtered rows', async () => {
  const saveCsv = vi.fn((_rows: Charge[]) => Promise.resolve())
  const { container } = render(<CostStream {...props({ rows: mixed, saveCsv })} />)
  expect(container.querySelectorAll('[data-kind="head"]')).toHaveLength(2)
  expect(container.querySelectorAll('[data-kind="row"]')).toHaveLength(3)
  const toggle = screen.getAllByRole('button', { expanded: true })[1]!
  fireEvent.click(toggle)
  expect(container.querySelectorAll('[data-kind="row"]')).toHaveLength(1)
  fireEvent.click(toggle)
  expect(container.querySelectorAll('[data-kind="row"]')).toHaveLength(3)

  fireEvent.click(screen.getByRole('button', { name: t('cost.export') }))
  expect(saveCsv).toHaveBeenLastCalledWith(mixed)
  // The button stays disabled until the save settles.
  await act(async () => { await Promise.resolve() })

  const search = screen.getByPlaceholderText(t('cost.filter'))
  fireEvent.change(search, { target: { value: 'pro' } })
  expect(container.querySelectorAll('[data-kind="row"]')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: t('cost.export') }))
  expect(saveCsv.mock.calls.at(-1)?.[0]).toHaveLength(1)
  expect(screen.getByRole('button', { name: t('cost.clearFilter') })).toBeTruthy()
  fireEvent.keyDown(search, { key: 'Escape' })
  expect(container.querySelectorAll('[data-kind="row"]')).toHaveLength(3)
})

it('stops following after scrolling down, counts unread rows and returns to the top', () => {
  const rows = Array.from({ length: 40 }, (_, index) => charge(main, main, 'main', row(index + 1)))
  const live = [
    { sessionId: main, time: BASE + 400_000, tokensPerSecond: 12.0, costPerMinute: 1_000 },
    { sessionId: other, time: BASE + 500_000, tokensPerSecond: 18.4, costPerMinute: 2_000 },
  ]
  const billed = new Map([[other, main]])
  const view = render(<CostStream {...props({ rows, live, billed })} />)
  const liveLine = view.container.querySelector('[data-kind="live"]')
  expect(liveLine?.textContent).toContain('18.4')
  expect([...view.container.querySelectorAll('[data-kind]')][0]?.getAttribute('data-kind')).toBe('live')

  const viewport = view.container.querySelector<HTMLElement>('[tabindex="0"]')!
  Object.defineProperty(viewport, 'clientHeight', { value: 560, configurable: true })
  Object.defineProperty(viewport, 'scrollTop', { value: 300, configurable: true, writable: true })
  fireEvent.scroll(viewport)
  expect(screen.getByRole('button', { name: t('cost.backToTop') })).toBeTruthy()

  const grown = [...rows, ...[41, 42, 43].map(seq => charge(main, main, 'main', row(seq)))]
  view.rerender(<CostStream {...props({ rows: grown, live, billed })} />)
  const unread = screen.getByRole('button', { name: t('cost.unread', { count: 3 }) })
  fireEvent.click(unread)
  expect(screen.queryByRole('button', { name: t('cost.unread', { count: 3 }) })).toBeNull()
})

it('reports the empty window and the loading state', () => {
  const view = render(<CostStream {...props()} />)
  expect(screen.getByText(t('cost.empty'))).toBeTruthy()
  view.rerender(<CostStream {...props({ loading: true, refreshing: true, unavailable: 1 })} />)
  expect(view.container.querySelector('[data-cost-skeleton]')).toBeTruthy()
  expect(screen.queryByText(t('cost.empty'))).toBeNull()
  expect(screen.getByRole('alert').textContent).toContain(t('cost.partial', { count: 1 }))
  view.rerender(<CostStream {...props({ rows: mixed, loading: true })} />)
  expect(view.container.querySelectorAll('[data-kind="row"]')).toHaveLength(3)
  expect(view.container.querySelector('[data-cost-skeleton]')).toBeNull()
})

it('shows missing counters without inventing rates and opens the bill or the active conversation', () => {
  const rows = [
    charge(main, main, 'main', row(1, {
      input: null, cacheRead: null, cacheWrite: null, output: null, durationMs: null, firstTokenMs: null, turn: null, step: null,
      provider: null, model: null, cost: null, parts: null,
    })),
    charge(other, other, 'main', row(2, {
      turn: 2, input: 0, cacheRead: 0, cacheWrite: 0, output: 20, firstTokenMs: null, durationMs: 450,
    })),
  ]
  const showSession = vi.fn()
  const live = [{ sessionId: other, time: BASE, tokensPerSecond: null, costPerMinute: null }]
  const view = render(<CostStream {...props({ rows, showSession, live })} />)
  for (const action of screen.getAllByRole('button', { name: t('cost.openSession') })) fireEvent.click(action)
  expect(showSession.mock.calls).toEqual([[other], [other], [main]])
  expect(screen.getByTitle('— / —').textContent).toBe('—')
  fireEvent.click(screen.getByRole('button', { name: t('cost.byTurn') }))
  expect(screen.getAllByRole('button', { expanded: true }).map(button => button.textContent).join(' ')).toContain(t('cost.turn') + ' —')
  fireEvent.click(screen.getByRole('button', { name: t('cost.byTime') }))
  const time = within(screen.getByRole('group', { name: t('cost.granularity') }))
  expect(time.getByRole('button', { name: t('cost.granularityHour') }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(time.getByRole('button', { name: t('cost.granularityDay') }))
  expect(time.getByRole('button', { name: t('cost.granularityDay') }).getAttribute('aria-pressed')).toBe('true')
  view.rerender(<CostStream {...props({ rows: [{ ...rows[0]!, provider: 'provider', output: 5 }] })} />)
  expect(screen.getByTitle('provider / —').textContent).toBe('provider')
})

it('reports CSV failure and combines the activity and price filters without losing the search', async () => {
  const saveCsv = vi.fn().mockRejectedValue(new Error('download interrupted'))
  render(<CostStream {...props({ rows: mixed, saveCsv })} />)
  fireEvent.click(screen.getByRole('button', { name: t('cost.export') }))
  expect(await screen.findByText(t('cost.exportFailed'))).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: t('cost.kind') }))
  fireEvent.click(await screen.findByRole('menuitem', { name: t('cost.answer') }))
  fireEvent.click(screen.getByRole('button', { name: t('cost.onlyUnpriced') }))
  expect(screen.getByText(t('cost.noMatch'))).toBeTruthy()
  const search = screen.getByPlaceholderText(t('cost.filter'))
  fireEvent.change(search, { target: { value: 'flash' } })
  fireEvent.keyDown(search, { key: 'Escape', isComposing: true })
  expect(screen.getByDisplayValue('flash')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: t('cost.clearSearch') }))
  expect(document.activeElement).toBe(search)
})

it('keeps the newest row pinned at the top across a resize until the reader scrolls down', () => {
  let resized = () => {}
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resized = callback }
    observe() {}
    disconnect = disconnect
  })
  try {
    const rows = Array.from({ length: 40 }, (_, index) => charge(main, main, 'main', row(index + 1)))
    const view = render(<CostStream {...props({ rows })} />)
    const viewport = screen.getByRole('region', { name: t('cost.details') })
    let height = 0
    Object.defineProperty(viewport, 'clientHeight', { get: () => height })
    Object.defineProperty(viewport, 'scrollHeight', { value: 2_000 })
    fireEvent.scroll(viewport)
    act(() => { resized() })
    height = 400
    act(() => { resized(); resized() })
    expect(viewport.scrollTop).toBe(0)
    viewport.scrollTop = 260
    fireEvent.scroll(viewport)
    fireEvent.scroll(viewport)
    height = 280
    act(() => { resized() })
    expect(viewport.scrollTop).toBe(260)
    view.rerender(<CostStream {...props({ rows: rows.slice(0, -1) })} />)
    viewport.scrollTop = 0
    fireEvent.scroll(viewport)
    expect(screen.queryByRole('button', { name: t('cost.backToTop') })).toBeNull()
    view.unmount()
    expect(disconnect).toHaveBeenCalled()
    height = 220
    act(() => { resized() })
    expect(viewport.scrollTop).toBe(0)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('still follows scroll events on older views without a resize observer', () => {
  vi.stubGlobal('ResizeObserver', undefined)
  try {
    const rows = Array.from({ length: 30 }, (_, index) => charge(main, main, 'main', row(index)))
    const view = render(<CostStream {...props({ rows })} />)
    const viewport = screen.getByRole('region', { name: t('cost.details') })
    Object.defineProperty(viewport, 'clientHeight', { value: 300 })
    viewport.scrollTop = 180
    fireEvent.scroll(viewport)
    expect(screen.getByRole('button', { name: t('cost.backToTop') })).toBeTruthy()
    view.unmount()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('highlights incrementally settled rows, resets on scope switch, and skips bulk loads', () => {
  vi.useFakeTimers()
  try {
    const base = [charge(main, main, 'main', row(1))]
    const view = render(<CostStream {...props({ rows: base })} />)
    expect(view.container.querySelectorAll('[data-fresh="true"]')).toHaveLength(0)

    const second = [...base, charge(main, main, 'main', row(2))]
    view.rerender(<CostStream {...props({ rows: second })} />)
    expect(view.container.querySelectorAll('[data-fresh="true"]')).toHaveLength(1)

    const third = [...second, charge(main, main, 'main', row(3))]
    view.rerender(<CostStream {...props({ rows: third })} />)
    expect(view.container.querySelectorAll('[data-fresh="true"]')).toHaveLength(1)

    act(() => { vi.advanceTimersByTime(1_700) })
    expect(view.container.querySelectorAll('[data-fresh="true"]')).toHaveLength(0)

    const fourth = [...third, charge(main, main, 'main', row(4))]
    view.rerender(<CostStream {...props({ rows: fourth })} />)
    expect(view.container.querySelectorAll('[data-fresh="true"]')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: t('cost.byRequest') }))
    expect(view.container.querySelectorAll('[data-fresh="true"]')).toHaveLength(0)

    const bulk = [...fourth, ...Array.from({ length: 25 }, (_, i) => charge(main, main, 'main', row(i + 10)))]
    view.rerender(<CostStream {...props({ rows: bulk })} />)
    expect(view.container.querySelectorAll('[data-fresh="true"]')).toHaveLength(0)

    const fifth = [...bulk, charge(main, main, 'main', row(40))]
    view.rerender(<CostStream {...props({ rows: fifth })} />)
    expect(view.container.querySelectorAll('[data-fresh="true"]')).toHaveLength(1)
    view.unmount()
  } finally {
    vi.useRealTimers()
  }
})

it('collapses filters behind the toggle on narrow stream columns and marks non-main turn groups', () => {
  const callbacks: (() => void)[] = []
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { callbacks.push(callback) }
    observe() {}
    disconnect() {}
  })
  try {
    const btwRows = [
      charge(main, main, 'main', row(1, { durationMs: 450 })),
      charge(other, main, 'btw', row(2, { model: 'pro', durationMs: 2_500 })),
    ]
    const view = render(<CostStream {...props({ id: main, rows: btwRows })} />)
    const streamSection = view.container.querySelector<HTMLElement>('section')!
    Object.defineProperty(streamSection, 'clientWidth', { value: 360, configurable: true })
    act(() => { for (const callback of callbacks) callback() })

    expect(screen.queryByPlaceholderText(t('cost.filter'))).toBeNull()
    const toggle = screen.getByRole('button', { name: t('cost.filtersToggle') })
    fireEvent.click(toggle)
    const search = screen.getByPlaceholderText(t('cost.filter'))
    fireEvent.change(search, { target: { value: 'pro' } })
    expect(screen.getByRole('button', { name: `${t('cost.filtersToggle')} (1)` })).toBeTruthy()

    const heads = view.container.querySelectorAll('[data-kind="head"]')
    expect(heads).toHaveLength(1)
    expect(heads[0]?.textContent).toContain(t('cost.btw'))
    view.unmount()
  } finally {
    vi.unstubAllGlobals()
  }
})
