// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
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
  expect(sessions.map(group => group.sessionId)).toEqual([main, other])
  expect(sessions[0]?.rows).toHaveLength(2)
  expect(groupCostRows(mixed, 'turn', 'hour').map(group => group.key)).toEqual(['t:main#1', 't:other#1'])
  expect(groupCostRows(mixed, 'time', 'day')).toHaveLength(1)
  const requests = groupCostRows(mixed, 'request', 'hour')
  expect(requests.map(group => group.rows.length)).toEqual([1, 1, 1])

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
  const toggle = screen.getAllByRole('button', { expanded: true })[0]!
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

it('stops following after scrolling up, counts unread rows and returns to the bottom', () => {
  const rows = Array.from({ length: 40 }, (_, index) => charge(main, main, 'main', row(index + 1)))
  const live = [{ sessionId: other, time: BASE + 500_000, tokensPerSecond: 18.4, costPerMinute: 2_000 }]
  const billed = new Map([[other, main]])
  const view = render(<CostStream {...props({ rows, live, billed })} />)
  const liveLine = view.container.querySelector('[data-kind="live"]')
  expect(liveLine?.textContent).toContain('18.4')
  expect([...view.container.querySelectorAll('[data-kind]')].at(-1)?.getAttribute('data-kind')).toBe('live')

  const viewport = view.container.querySelector<HTMLElement>('[tabindex="0"]')!
  Object.defineProperty(viewport, 'clientHeight', { value: 560, configurable: true })
  Object.defineProperty(viewport, 'scrollTop', { value: 0, configurable: true, writable: true })
  fireEvent.scroll(viewport)
  expect(screen.getByRole('button', { name: t('cost.backToBottom') })).toBeTruthy()

  const grown = [...rows, ...[41, 42, 43].map(seq => charge(main, main, 'main', row(seq)))]
  view.rerender(<CostStream {...props({ rows: grown, live, billed })} />)
  const unread = screen.getByRole('button', { name: t('cost.unread', { count: 3 }) })
  fireEvent.click(unread)
  expect(screen.queryByRole('button', { name: t('cost.unread', { count: 3 }) })).toBeNull()
})

it('reports the empty window and the loading state', () => {
  const view = render(<CostStream {...props()} />)
  expect(screen.getByText(t('cost.empty'))).toBeTruthy()
  view.rerender(<CostStream {...props({ rows: mixed, loading: true })} />)
  expect(view.container.querySelectorAll('[data-kind="row"]')).toHaveLength(3)
})
