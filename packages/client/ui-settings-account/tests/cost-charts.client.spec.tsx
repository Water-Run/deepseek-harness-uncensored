// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { CostDonut, CostPie, MAX_ARC_SEGMENTS } from '../src/client/CostArcs.tsx'
import { CostStackedArea, MAX_AREA_POINTS, MAX_AREA_SERIES } from '../src/client/CostAreas.tsx'
import { CostHeatmap, MAX_HEAT_COLUMNS, MAX_HEAT_ROWS } from '../src/client/CostHeatmap.tsx'
import { CostPlot } from '../src/client/CostPlot.tsx'
import { CostBars } from '../src/client/CostWidgetParts.tsx'
import { zeroTotals, type CostBucket, type CostTotals } from '../src/client/cost-ledger.ts'
import { money, percent } from '../src/client/cost-report.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = makeTranslate(en)

/**
 * @param cost - Priced amount of the slice.
 * @returns Totals of one bucket or heat cell.
 */
function totals(cost: number): CostTotals {
  return { ...zeroTotals(), cost, requests: 1 }
}

/**
 * @param time - Bucket start in milliseconds.
 * @param cost - Priced amount of the bucket.
 * @returns One time bucket.
 */
function bucket(time: number, cost: number): CostBucket {
  return { time, ...totals(cost) }
}

/**
 * @param items - Items to read.
 * @param index - Position to read.
 * @returns The item at that position.
 */
function at<T>(items: readonly T[], index: number): T {
  const item = items[index]
  if (item === undefined) throw new Error(`missing item at ${index}`)
  return item
}

it('ranks donut shares, rolls the tail into one other segment and reads the selected segment out', () => {
  const shares = Array.from({ length: MAX_ARC_SEGMENTS + 3 }, (_, i) => ({
    id: `model-${i}`, label: `Model ${i}`, value: (MAX_ARC_SEGMENTS + 3 - i) * 1_000_000,
  }))
  const total = shares.reduce((sum, share) => sum + share.value, 0)
  const rest = shares.slice(MAX_ARC_SEGMENTS).reduce((sum, share) => sum + share.value, 0)
  const biggest = at(shares, 0)
  const { container } = render(<CostDonut title={t('cost.components')} shares={shares} other={t('cost.other')}
    empty={t('cost.empty')} />)
  const slider = screen.getByRole('slider', { name: t('cost.components') })
  const paths = [...container.querySelectorAll('svg path')]
  expect(paths).toHaveLength(MAX_ARC_SEGMENTS + 1)
  expect(slider.getAttribute('aria-valuemax')).toBe(String(MAX_ARC_SEGMENTS + 1))
  expect(slider.getAttribute('aria-valuenow')).toBe('1')
  expect(slider.getAttribute('aria-valuetext')).toBe(`${biggest.label} ${money(biggest.value)} ${percent(biggest.value / total)}`)
  fireEvent.keyDown(slider, { key: 'ArrowRight' })
  expect(slider.getAttribute('aria-valuenow')).toBe('2')
  fireEvent.keyDown(slider, { key: 'End' })
  expect(slider.getAttribute('aria-valuetext')).toBe(`${t('cost.other')} ${money(rest)} ${percent(rest / total)}`)
  fireEvent.keyDown(slider, { key: 'ArrowRight' })
  expect(slider.getAttribute('aria-valuenow')).toBe(String(MAX_ARC_SEGMENTS + 1))
  fireEvent.keyDown(slider, { key: 'ArrowLeft' })
  expect(slider.getAttribute('aria-valuenow')).toBe(String(MAX_ARC_SEGMENTS))
  fireEvent.keyDown(slider, { key: 'ArrowDown' })
  expect(slider.getAttribute('aria-valuenow')).toBe(String(MAX_ARC_SEGMENTS - 1))
  fireEvent.keyDown(slider, { key: 'ArrowUp' })
  expect(slider.getAttribute('aria-valuenow')).toBe(String(MAX_ARC_SEGMENTS))
  fireEvent.keyDown(slider, { key: 'Home' })
  expect(slider.getAttribute('aria-valuenow')).toBe('1')
  fireEvent.keyDown(slider, { key: 'a' })
  expect(slider.getAttribute('aria-valuenow')).toBe('1')
  fireEvent.pointerMove(at(paths, 2))
  expect(slider.getAttribute('aria-valuenow')).toBe('3')
  const secondLegend = screen.getByTitle(`${at(shares, 1).label} ${money(at(shares, 1).value)}`)
  fireEvent.pointerEnter(secondLegend)
  expect(slider.getAttribute('aria-valuenow')).toBe('2')
  fireEvent.click(screen.getByTitle(`${biggest.label} ${money(biggest.value)}`))
  expect(slider.getAttribute('aria-valuenow')).toBe('1')
})

it('orders equal shares by id so the ring stays deterministic', () => {
  const { container } = render(<CostDonut title="Ties" shares={[
    { id: 'b', label: 'Second', value: 2_000_000 },
    { id: 'a', label: 'First', value: 2_000_000 },
  ]} other={t('cost.other')} empty={t('cost.empty')} />)
  const slider = screen.getByRole('slider', { name: 'Ties' })
  expect(container.querySelectorAll('svg path')).toHaveLength(2)
  expect(slider.getAttribute('aria-valuetext')).toContain('First')
  fireEvent.keyDown(slider, { key: 'ArrowRight' })
  expect(slider.getAttribute('aria-valuetext')).toContain('Second')
})

it('draws a pie to the centre and keeps a single full-turn segment drawable', () => {
  const { container } = render(<CostPie title={t('cost.purposes')} shares={[
    { id: 'answer', label: t('cost.answer'), value: 0 },
    { id: 'search', label: t('cost.search'), value: 5_000_000 },
  ]} other={t('cost.other')} empty={t('cost.empty')} />)
  const paths = [...container.querySelectorAll('svg path')]
  expect(paths).toHaveLength(1)
  const d = at(paths, 0).getAttribute('d') ?? ''
  expect(d).not.toContain('NaN')
  expect(d.match(/M/gu)).toHaveLength(2)
  expect(d.match(/Z/gu)).toHaveLength(2)
  expect(screen.getByRole('slider', { name: t('cost.purposes') }).getAttribute('aria-valuemax')).toBe('1')
})

it('shows the translated empty message without a read-out when no share carries a value', () => {
  render(<CostDonut title={t('cost.components')} hideTitle shares={[{ id: 'none', label: 'None', value: 0 }]} other={t('cost.other')}
    empty={t('cost.empty')}><span>control</span></CostDonut>)
  expect(screen.getByText(t('cost.empty'))).toBeTruthy()
  expect(screen.getByText('control')).toBeTruthy()
  expect(screen.queryByRole('slider')).toBeNull()
})

it('stacks capped series over decimated buckets and reads every series at the focused bucket', () => {
  const buckets = Array.from({ length: 240 }, (_, i) => bucket(i * 3_600_000, 1_000_000))
  const series = [
    { name: t('cost.main'), value: (item: CostBucket) => item.cost },
    { name: t('cost.side'), value: () => 500_000 },
  ]
  const { container } = render(<CostStackedArea title={t('cost.cumulative')} buckets={buckets} series={series}
    label={item => `t${item.time}`} other={t('cost.other')} empty={t('cost.empty')} />)
  const slider = screen.getByRole('slider', { name: t('cost.cumulative') })
  const newest = at(buckets, buckets.length - 1)
  expect(slider.getAttribute('aria-valuemax')).toBe('81')
  expect(Number(slider.getAttribute('aria-valuemax'))).toBeLessThanOrEqual(MAX_AREA_POINTS)
  expect(slider.getAttribute('aria-valuenow')).toBe('81')
  expect(slider.getAttribute('aria-valuetext'))
    .toBe(`t${newest.time} ${t('cost.main')} ${money(1_000_000)} ${t('cost.side')} ${money(500_000)}`)
  expect(container.querySelectorAll('svg path[fill-opacity]')).toHaveLength(2)
  expect(screen.getByTitle(money(1_500_000))).toBeTruthy()
  fireEvent.keyDown(slider, { key: 'ArrowLeft' })
  expect(slider.getAttribute('aria-valuenow')).toBe('80')
  fireEvent.keyDown(slider, { key: 'ArrowRight' })
  expect(slider.getAttribute('aria-valuenow')).toBe('81')
  fireEvent.keyDown(slider, { key: 'Home' })
  expect(slider.getAttribute('aria-valuenow')).toBe('1')
  fireEvent.keyDown(slider, { key: 'a' })
  expect(slider.getAttribute('aria-valuenow')).toBe('1')
  fireEvent.pointerMove(slider, { clientX: 50 })
  expect(slider.getAttribute('aria-valuenow')).toBe('1')
  slider.getBoundingClientRect = () => new DOMRect(0, 0, 200, 132)
  fireEvent.pointerMove(slider, { clientX: 100 })
  expect(slider.getAttribute('aria-valuenow')).toBe('41')
  fireEvent.pointerLeave(slider)
  expect(slider.getAttribute('aria-valuenow')).toBe('81')
  for (const path of container.querySelectorAll('svg path')) expect(path.getAttribute('d') ?? '').not.toContain('NaN')
})

it('folds extra series into one other series, stays finite for one all-zero bucket, and draws a full-width band for a single non-zero bucket', () => {
  const series = Array.from({ length: MAX_AREA_SERIES + 2 }, (_, i) => ({ name: `S${i}`, value: () => 0 }))
  const { container, rerender } = render(<CostStackedArea title="Stack" buckets={[bucket(0, 0)]} series={series}
    label={() => 'only'} other={t('cost.other')} empty={t('cost.empty')} />)
  const slider = screen.getByRole('slider', { name: 'Stack' })
  expect(container.querySelectorAll('svg path[fill-opacity]')).toHaveLength(MAX_AREA_SERIES + 1)
  expect(slider.getAttribute('aria-valuemax')).toBe('1')
  rerender(<CostStackedArea title="Single" buckets={[bucket(0, 165_000)]}
    series={[{ name: t('cost.main'), value: item => item.cost }]}
    label={() => 'only'} other={t('cost.other')} empty={t('cost.empty')} />)
  const area = container.querySelector('svg path[fill-opacity]')
  expect(area?.getAttribute('d')).toContain('M0 ')
  expect(area?.getAttribute('d')).toContain('L600 ')
  expect(slider.getAttribute('aria-valuetext')).toContain(t('cost.main'))
  for (const path of container.querySelectorAll('svg path')) expect(path.getAttribute('d') ?? '').not.toContain('NaN')
})

it('shows the translated empty message when the window holds no bucket', () => {
  render(<CostStackedArea title="Stack" hideTitle buckets={[]} series={[]} label={() => 'none'} other={t('cost.other')}
    empty={t('cost.empty')}><span>extra</span></CostStackedArea>)
  expect(screen.getByText(t('cost.empty'))).toBeTruthy()
  expect(screen.getByText('extra')).toBeTruthy()
  expect(screen.queryByRole('slider')).toBeNull()
})

it('caps the heat grid, keeps the rollup row and reads any cell out to the keyboard', () => {
  const rows = Array.from({ length: MAX_HEAT_ROWS + 2 }, (_, r) => ({
    id: `row-${r}`, label: `Row ${r}`,
    cells: Array.from({ length: 24 }, (_, c) => totals((r + 1) * (c + 1) * 1_000)),
  }))
  const columns = Array.from({ length: 24 }, (_, c) => `h${c}`)
  const { container } = render(<CostHeatmap title={t('cost.daily')} rows={rows} columns={columns}
    measure={item => item.cost} other={t('cost.other')} empty={t('cost.empty')} />)
  const slider = screen.getByRole('slider', { name: t('cost.daily') })
  expect(container.querySelectorAll('td')).toHaveLength(MAX_HEAT_ROWS * 24)
  expect(container.querySelectorAll('thead th')).toHaveLength(25)
  expect(container.querySelectorAll('tbody th')).toHaveLength(MAX_HEAT_ROWS)
  expect(slider.getAttribute('aria-valuemax')).toBe(String(MAX_HEAT_ROWS * 24))
  expect(slider.getAttribute('aria-valuetext')).toBe('Row 0 h0 ¥0.001')
  fireEvent.keyDown(slider, { key: 'ArrowRight' })
  expect(slider.getAttribute('aria-valuetext')).toBe('Row 0 h1 ¥0.002')
  fireEvent.keyDown(slider, { key: 'ArrowDown' })
  expect(slider.getAttribute('aria-valuetext')).toBe('Row 1 h1 ¥0.004')
  fireEvent.keyDown(slider, { key: 'ArrowUp' })
  expect(slider.getAttribute('aria-valuetext')).toBe('Row 0 h1 ¥0.002')
  fireEvent.keyDown(slider, { key: 'ArrowLeft' })
  expect(slider.getAttribute('aria-valuetext')).toBe('Row 0 h0 ¥0.001')
  fireEvent.keyDown(slider, { key: 'End' })
  const folded = rows.slice(MAX_HEAT_ROWS - 1).reduce((sum, row) => sum + at(row.cells, 23).cost, 0)
  expect(slider.getAttribute('aria-valuetext')).toBe(`${t('cost.other')} h23 ${money(folded)}`)
  fireEvent.keyDown(slider, { key: 'Home' })
  expect(slider.getAttribute('aria-valuenow')).toBe('1')
  fireEvent.keyDown(slider, { key: 'a' })
  expect(slider.getAttribute('aria-valuenow')).toBe('1')
  fireEvent.pointerMove(at([...container.querySelectorAll('td')], 25))
  expect(slider.getAttribute('aria-valuenow')).toBe('26')
})

it('folds overflow columns and reads a missing cell as zero', () => {
  const columns = Array.from({ length: MAX_HEAT_COLUMNS + 2 }, (_, c) => `c${c}`)
  const rows = [
    { id: 'short', label: 'Short', cells: [totals(1_000)] },
    { id: 'zero', label: 'Zero', cells: [] },
  ]
  const { container } = render(<CostHeatmap title="Grid" rows={rows} columns={columns} measure={item => item.cost}
    other={t('cost.other')} empty={t('cost.empty')} />)
  const slider = screen.getByRole('slider', { name: 'Grid' })
  expect(container.querySelectorAll('td')).toHaveLength(2 * MAX_HEAT_COLUMNS)
  expect(container.querySelectorAll('thead th')).toHaveLength(MAX_HEAT_COLUMNS + 1)
  expect(slider.getAttribute('aria-valuetext')).toBe('Short c0 ¥0.001')
  fireEvent.keyDown(slider, { key: 'ArrowDown' })
  expect(slider.getAttribute('aria-valuetext')).toBe('Zero c0 ¥0.00')
  fireEvent.keyDown(slider, { key: 'End' })
  expect(slider.getAttribute('aria-valuetext')).toBe(`Zero ${t('cost.other')} ¥0.00`)
})

it('tints an all-zero grid without dividing by zero', () => {
  const { container } = render(
    <CostHeatmap title="Zero" hideTitle rows={[{ id: 'z', label: 'Zero', cells: [totals(0), totals(0)] }]}
      columns={['c0', 'c1']} measure={item => item.cost} other={t('cost.other')} empty={t('cost.empty')}>
      <span>Controls</span>
    </CostHeatmap>,
  )
  expect(screen.getByText('Controls')).toBeTruthy()
  for (const cell of container.querySelectorAll('td')) expect(cell.getAttribute('style') ?? '').not.toContain('NaN')
})

it('shows the translated empty message when the grid has no row or no column', () => {
  const { rerender } = render(<CostHeatmap title="Grid" rows={[]} columns={['c0']} measure={item => item.cost}
    other={t('cost.other')} empty={t('cost.empty')} />)
  expect(screen.getByText(t('cost.empty'))).toBeTruthy()
  expect(screen.queryByRole('slider')).toBeNull()
  rerender(<CostHeatmap title="Grid" rows={[{ id: 'r', label: 'Row', cells: [] }]} columns={[]} measure={item => item.cost}
    other={t('cost.other')} empty={t('cost.empty')} />)
  expect(screen.getByText(t('cost.empty'))).toBeTruthy()
  expect(screen.queryByRole('slider')).toBeNull()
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

it('focuses the highest-count bucket by default when defaultFocus is peak', () => {
  render(<CostPlot title="Histogram" mode="stack" defaultFocus="peak" format={value => String(value)} names={['Count']} points={[
    { label: 'b0', values: [null] },
    { label: 'b1', values: [6] },
    { label: 'b2', values: [0] },
  ]} />)
  const slider = screen.getByRole('slider', { name: 'Histogram' })
  expect(slider.getAttribute('aria-valuenow')).toBe('2')
  expect(slider.getAttribute('aria-valuetext')).toContain('b1 Count 6')
})

it('renders zero-value ranked bars cleanly without an explicit title', () => {
  const { container } = render(<CostBars rows={[{ id: 'zero', label: 'zero-model', value: 0, text: '—' }]} />)
  expect(screen.getByText('zero-model')).toBeTruthy()
  const fill = container.querySelector('li span[aria-hidden="true"] > span')
  expect(fill?.getAttribute('style')).toContain('width: 0%')
})
