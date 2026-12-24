// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendSnapshot } from '@deepseek-ai/dsh-spend-limit/types'
import { CostLimits, CostMakeup, CostRequests, CostTurns } from '../src/client/CostAnalysis.tsx'
import { CostSources, CostSummary, CostTrends } from '../src/client/CostOverview.tsx'
import { allRequests, CostDetails, selectRequests, type RequestView } from '../src/client/CostDetails.tsx'
import { CostLedger } from '../src/client/CostLedger.tsx'
import { CostSegments } from '../src/client/CostSegments.tsx'
import { CostPlot } from '../src/client/CostPlot.tsx'
import { CostRange, fullRange } from '../src/client/CostRange.tsx'
import { en, zh, ja, de, fr, pt, es, ru } from '../src/client/locales.ts'
import { reconcile, type Charge } from '../src/client/cost-report.ts'

afterEach(cleanup)

const id = SessionId('main')
const rows: Charge[] = Array.from({ length: 61 }, (_, i) => ({
  sessionId: id, billingId: id, origin: 'main', seq: i, time: i * 1000, kind: i === 2 ? 'summary' : 'answer', turn: i, step: 1,
  input: 12, output: 8, cacheRead: 20, cacheWrite: 8, firstTokenMs: 40, durationMs: 80,
  provider: 'test', model: 'model', searches: 0, cost: 48, parts: { input: 12, output: 8, cacheRead: 20, cacheWrite: 8, search: 0 },
}))

const summaryProps: Parameters<typeof CostSummary>[0] = {
  id, rows, all: rows, loaded: true, total: 61 * 48, requests: 61, unknown: 0, partial: false, live: [], running: false,
  now: 0, audit: undefined, t: makeTranslate(en),
}
const reading = (name: string) => screen.getByText(name).closest('div')?.textContent

/** The request table with the state its report normally owns. */
function Details({ source = rows, t }: { source?: Charge[]; t: Parameters<typeof CostDetails>[0]['t'] }) {
  const [view, setView] = useState<RequestView>(allRequests)
  return <CostDetails rows={selectRequests(source, view)} view={view} t={t}
    change={(patch) => { setView(previous => ({ ...previous, page: 0, ...patch })) }} />
}

it.each([en, zh, ja, de, fr, pt, es, ru].map(labels => [labels['cost.title'], labels] as const))(
  'presents accessible keyboard charts and paged request details in %s', (_language, labels) => {
    const t = makeTranslate(labels)
    const view = render(<CostTrends id={id} label={key => key} t={t} rows={rows} all={rows} period="all" samples={[]} showSession={vi.fn()} />)
    const plot = screen.getByRole('slider', { name: t('cost.cumulative') })
    fireEvent.keyDown(plot, { key: 'Home' })
    expect(plot.getAttribute('aria-valuetext')).toContain('¥0.00')
    fireEvent.keyDown(plot, { key: 'ArrowRight' })
    expect(plot.getAttribute('aria-valuetext')).toContain('¥0.000048')
    view.rerender(<CostRequests rows={rows} t={t} />)
    const curves = () => [t('cost.tokenMakeup'), t('cost.contextCost')].map(name => screen.getByRole('slider', { name }).getAttribute('aria-valuemax'))
    expect(curves()).toEqual(['60', '60'])
    fireEvent.click(screen.getByRole('button', { name: `${t('cost.perRequest')} · ${t('cost.prev')}` }))
    expect(curves()).toEqual(['1', '1'])
    view.rerender(<Details t={t} />)
    expect(screen.getAllByRole('columnheader')).toHaveLength(20)
    expect(screen.getAllByRole('row')).toHaveLength(26)
    fireEvent.click(screen.getByRole('button', { name: t('cost.next') }))
    fireEvent.click(screen.getByRole('button', { name: t('cost.next') }))
    expect(screen.getAllByRole('row')).toHaveLength(12)
    fireEvent.click(screen.getByRole('button', { name: t('cost.turn') }))
    expect(screen.getByRole('columnheader', { name: t('cost.turn') }).getAttribute('aria-sort')).toBe('descending')
    expect(screen.getAllByRole('row')).toHaveLength(26)
  },
)

it('counts only current-session unpriced requests and marks incomplete totals', () => {
  const otherId = SessionId('other')
  const own = rows.slice(0, 1)
  const missing: Charge = { ...rows[0]!, seq: 2, cost: null, parts: null }
  const all = [...own, { ...missing, sessionId: otherId, billingId: otherId }]
  const view = render(<CostSummary {...summaryProps} rows={own} all={all} total={48} requests={1} />)
  expect(reading(en['cost.requests'])).not.toContain('Unpriced')
  expect(reading(en['cost.requests'])).toContain(`${en['cost.other']} ≥ ¥0.00`)
  expect(screen.getByText('¥0.000048')).toBeTruthy()
  const mixed = [...own, missing]
  view.rerender(<CostSummary {...summaryProps} rows={mixed} all={mixed} total={48} requests={2} unknown={1} partial />)
  expect(screen.getByText('≥ ¥0.000048')).toBeTruthy()
  expect(reading(en['cost.requests'])).toContain('Unpriced 1')
  view.rerender(<CostSummary {...summaryProps} id={undefined} rows={mixed} total={48} requests={2} unknown={1} partial />)
  expect(reading(en['cost.requests'])).toContain('¥0.000048 per priced request')
  view.rerender(<CostSummary {...summaryProps} id={undefined} />)
  expect(reading(en['cost.requests'])).toContain(en['cost.allPriced'])
})

it('adds up every request in flight and falls back to the last minute of receipts', () => {
  const live = [
    { sessionId: id, time: 1, tokensPerSecond: 20, costPerMinute: 1_000 },
    { sessionId: id, time: 2, tokensPerSecond: 5, costPerMinute: null },
  ]
  const view = render(<CostSummary {...summaryProps} live={live} running />)
  expect(reading(en['cost.inFlight'])).toContain('25.0')
  expect(reading(en['cost.inFlight'])).toContain('≥ ¥0.001')
  view.rerender(<CostSummary {...summaryProps} now={90_000} />)
  // Thirty requests settled after second 30, each decoding eight tokens in 40 ms.
  expect(reading(en['cost.minute'])).toContain('200.0')
  expect(reading(en['cost.minute'])).toContain('30×')
})

it('separates side and quick questions and toggles the matching filters', () => {
  const t = makeTranslate(en)
  const mixed = rows.slice(0, 10).map((row, i): Charge => i < 6 ? row
    : { ...row, sessionId: SessionId(`aside-${i}`), origin: i < 9 ? 'side' : 'btw', kind: i === 9 ? 'title' : row.kind })
  const select = vi.fn()
  const view = render(<CostSources rows={mixed} selected="" select={select} t={t} />)
  const tile = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`, 'u') })
  expect(tile(en['cost.main']).textContent).toContain('6× · 60.0%¥0.000288')
  expect(tile(en['cost.side']).textContent).toContain('3× · 30.0%¥0.000144')
  expect(tile(en['cost.btw']).textContent).toContain('1× · 10.0%¥0.000048')
  fireEvent.click(tile(en['cost.btw']))
  expect(select).toHaveBeenLastCalledWith('btw')
  view.rerender(<CostSources rows={mixed} selected="btw" select={select} t={t} />)
  expect(tile(en['cost.btw']).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(tile(en['cost.btw']))
  expect(select).toHaveBeenLastCalledWith('')

  view.rerender(<CostMakeup rows={mixed} share={0.5} audit={undefined} selected="" select={select} t={t} />)
  expect(screen.getByRole('img', { name: `${en['cost.share']}: 50.0%` })).toBeTruthy()
  // Every activity stays listed, including those without requests.
  expect(screen.getAllByRole('button')).toHaveLength(7)
  expect(screen.getByText(en['cost.auxiliary']).parentElement?.textContent).toContain('¥0.000096')
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${en['cost.titleGen']}`, 'u') }))
  expect(select).toHaveBeenLastCalledWith('title')

  view.rerender(<CostTurns rows={mixed} t={t} />)
  expect(screen.getAllByText(en['cost.side'])).toHaveLength(3)
  expect(screen.getAllByText(en['cost.btw'])).toHaveLength(1)
})

it('filters requests by text, activity, surface and missing price with missing values last', () => {
  const mixed: Charge[] = [rows[0]!, { ...rows[1]!, origin: 'btw', cost: null, parts: null }, { ...rows[2]!, origin: 'side', model: 'Other', cost: 90 }]
  const seqs = (patch: Partial<RequestView>) => selectRequests(mixed, { ...allRequests, ...patch }).map(row => row.seq)
  expect(seqs({})).toEqual([2, 1, 0])
  expect(seqs({ query: ' other ' })).toEqual([2])
  expect(seqs({ kind: 'summary' })).toEqual([2])
  expect(seqs({ origin: 'btw' })).toEqual([1])
  expect(seqs({ unpriced: true })).toEqual([1])
  expect(seqs({ sort: { key: 'cost', ascending: false } })).toEqual([2, 0, 1])
  expect(seqs({ sort: { key: 'cost', ascending: true } })).toEqual([0, 2, 1])
})

it('clears the search with Escape before the surrounding dialog sees it, and returns focus from the clear button', () => {
  const t = makeTranslate(en)
  render(<Details t={t} />)
  const search = screen.getByPlaceholderText(en['cost.filter'])
  fireEvent.change(search, { target: { value: 'absent' } })
  expect(screen.getByText(en['cost.noMatch'])).toBeTruthy()
  expect(fireEvent.keyDown(search, { key: 'Escape' })).toBe(false)
  expect(screen.getAllByRole('row')).toHaveLength(26)
  expect(fireEvent.keyDown(search, { key: 'Escape' })).toBe(true)
  fireEvent.change(search, { target: { value: 'absent' } })
  fireEvent.click(screen.getByRole('button', { name: en['cost.clearSearch'] }))
  expect(document.activeElement).toBe(search)
  expect(screen.queryByRole('button', { name: en['cost.clearSearch'] })).toBeNull()
})

it('keeps the two range handles apart and shifts the selection by dragging', () => {
  const change = vi.fn()
  const label = (position: number) => `${position}%`
  const view = render(<CostRange range={fullRange} label={label} change={change} t={makeTranslate(en)} />)
  const [from, to] = screen.getAllByRole('slider')
  fireEvent.change(from!, { target: { value: '100' } })
  expect(change).toHaveBeenLastCalledWith({ start: 99, end: 100 })
  fireEvent.change(to!, { target: { value: '0' } })
  expect(change).toHaveBeenLastCalledWith({ start: 0, end: 1 })

  view.rerender(<CostRange range={{ start: 20, end: 40 }} label={label} change={change} t={makeTranslate(en)} />)
  expect(from!.getAttribute('aria-valuetext')).toBe('20%')
  const selection = view.container.querySelector<HTMLElement>('[data-dragging]')!
  selection.setPointerCapture = vi.fn()
  vi.spyOn(selection.parentElement!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 28))
  fireEvent.pointerDown(selection, { pointerId: 1, button: 0, clientX: 50 })
  fireEvent.pointerMove(selection, { pointerId: 1, clientX: 80 })
  expect(change).toHaveBeenLastCalledWith({ start: 35, end: 55 })
  fireEvent.pointerMove(selection, { pointerId: 1, clientX: 900 })
  expect(change).toHaveBeenLastCalledWith({ start: 80, end: 100 })
  change.mockClear()
  fireEvent.pointerUp(selection, { pointerId: 1 })
  fireEvent.pointerMove(selection, { pointerId: 1, clientX: 60 })
  expect(change).not.toHaveBeenCalled()
})

it('shows the sampled decrease, estimates and difference with the wallet precision', () => {
  const t = makeTranslate(en)
  const samples = [{ time: 0, value: 1_000_000, unit: 10_000 }, { time: 60_000, value: 1_000_000, unit: 10_000 }]
  const audit = reconcile(rows, samples)
  render(<><CostSummary {...summaryProps} audit={audit} /><CostMakeup rows={[]} share={undefined} audit={audit} selected="" select={vi.fn()} t={t} /></>)
  expect(screen.getByText(new RegExp(en['cost.precision'], 'u')).textContent).toContain('¥0.01')
  expect(screen.getAllByText('-¥0.00288').length).toBeGreaterThan(0)
  expect(screen.queryByText(en['cost.purposes'])).toBeNull()
})

it('lists six limit windows for the account and only enabled ones in a conversation', () => {
  const t = makeTranslate(en)
  const data = {
    updatedAt: 0, historyRevision: 1,
    windows: (['15m', '1h', '5h', '1d', '7d', '30d'] as const).map((period, i) => ({ period, enabled: i === 3, spent: 1, reserved: 0.5, limit: 2 })),
  } as SpendSnapshot
  const useResource = ((address: string) => ({ status: 'live', failure: undefined,
    value: address.includes('/1d?') ? [{ time: 1, total: 1_500_000 }] : undefined })) as Parameters<typeof CostLimits>[0]['useResource']
  const view = render(<CostLimits data={data} t={t} start={0} account useResource={useResource} />)
  expect(screen.getAllByRole('button')).toHaveLength(6)
  expect(screen.getByRole('button', { pressed: true }).textContent).toContain('75.0%')
  expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toContain('¥1.50')
  view.rerender(<CostLimits data={data} t={t} start={0} account={false} useResource={useResource} />)
  expect(screen.getAllByRole('button')).toHaveLength(1)
})

it('closes step fills at the first non-null x', () => {
  render(<CostPlot title="Step" mode="step" format={value => String(value)} names={['Total']} points={[
    { label: 't0', x: 0, values: [null] },
    { label: 't1', x: 100, values: [10] },
    { label: 't2', x: 200, values: [20] },
  ]} />)
  const area = document.querySelector('svg path[opacity=".1"]')
  expect(area?.getAttribute('d')).toMatch(/^M300 .*H300Z$/u)
})

it('renders equal-width segment metadata and tracks the selected sliding index', () => {
  const onChange = vi.fn()
  const { rerender } = render(<CostSegments value="all" label="Range" onChange={onChange} options={[
    { value: 'all', label: 'All' },
    { value: '7', label: '1 week' },
    { value: '30', label: '1 month' },
  ]} />)
  const group = screen.getByRole('group', { name: 'Range' })
  expect(group.style.getPropertyValue('--seg-count')).toBe('3')
  expect(group.style.getPropertyValue('--seg-index')).toBe('0')
  fireEvent.click(screen.getByRole('button', { name: '1 month' }))
  expect(onChange).toHaveBeenCalledWith('30')
  rerender(<CostSegments value="30" label="Range" onChange={onChange} options={[
    { value: 'all', label: 'All' },
    { value: '7', label: '1 week' },
    { value: '30', label: '1 month' },
  ]} />)
  expect(group.style.getPropertyValue('--seg-index')).toBe('2')
})

it('groups the primary billing ledger by session or time, expands nested requests, and shows active requests', () => {
  const t = makeTranslate(en)
  const otherId = SessionId('second')
  const showSession = vi.fn()
  const sample: Charge[] = [
    { ...rows[0]!, time: 1_700_000_000_000, turn: 1, seq: 1 },
    { ...rows[1]!, sessionId: otherId, billingId: otherId, origin: 'main', time: 1_700_000_100_000, turn: 1, seq: 2 },
    { ...rows[2]!, sessionId: SessionId('btw-1'), billingId: id, origin: 'btw', time: 1_700_000_200_000, turn: 1, seq: 3 },
  ]
  const live = [{ sessionId: otherId, time: 1_700_000_201_000, tokensPerSecond: 18.4, costPerMinute: 2_000 }]
  const billed = new Map(sample.map(row => [row.sessionId, row.billingId]))
  const labels: Record<string, string> = { main: 'Alpha', second: 'Beta' }
  render(<CostLedger
    id={undefined}
    rows={sample}
    live={live}
    billed={billed}
    view={allRequests}
    change={vi.fn()}
    label={key => labels[key] ?? key}
    showSession={showSession}
    t={t}
  />)
  expect(screen.getByRole('status', { name: t('cost.liveNow') }).textContent).toContain('18.4')
  const alphaToggle = screen.getByRole('button', { name: /Alpha/u })
  fireEvent.click(alphaToggle)
  expect(alphaToggle.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getAllByText('test / model')).toHaveLength(2)
  fireEvent.click(screen.getAllByRole('button', { name: t('cost.openSession') })[0]!)
  expect(showSession).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: t('cost.byTime') }))
  expect(screen.getByRole('group', { name: t('cost.granularity') })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: t('cost.granularityDay') }))
  expect(screen.getAllByRole('button', { expanded: false }).length).toBeGreaterThanOrEqual(1)
})
