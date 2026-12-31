/** Stacked area over the index's time buckets, with a keyboard read-out of every series at the focused bucket. */
import { useState } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { paint } from './CostPlot.tsx'
import { briefMoney, money } from './cost-report.ts'
import css from './CostCharts.module.css'

/** Least one plotted point carries: the start of its bucket. */
export interface CostAreaPoint {
  readonly time: number
}

/** One stacked series: a translated name and the measure it reads from every point. */
export interface CostAreaSeries<Point extends CostAreaPoint> {
  readonly name: string
  readonly value: (point: Point) => number
}

/**
 * Most named series one area chart stacks. The cap leaves the seventh series color to the rollup series, so no two
 * drawn series share a color.
 */
export const MAX_AREA_SERIES = 6

/** Most buckets one area chart draws; a longer history keeps every `step`-th bucket and the newest one. */
export const MAX_AREA_POINTS = 120

/** Drawing units. The baseline sits above the lower edge so its stroke is not clipped. */
const WIDTH = 600
const HEIGHT = 134
const BASE = 128
const SPAN = 120

/** Props of {@link CostStackedArea}. */
export interface CostStackedAreaProps<Point extends CostAreaPoint> {
  /** Translated chart title, also the accessible name of the read-out. */
  title: string
  /** Points in order, as the aggregation index or a balance series produces them. */
  buckets: readonly Point[]
  /** Series in display order; the order decides which series survive {@link MAX_AREA_SERIES}. Names must be unique. */
  series: readonly CostAreaSeries<Point>[]
  /** Translated label of one point. */
  label: (point: Point) => string
  /** Exact values, read by assistive technology and shown on hover. */
  format?: ((value: number) => string) | undefined
  /** Shorter values for the axis and legend. */
  brief?: ((value: number) => string) | undefined
  /** Translated name of the series that collects every series beyond {@link MAX_AREA_SERIES}. */
  other: string
  /** Translated message shown when the window holds no bucket. */
  empty: string
  /** Leave the title out of the heading row; the read-out keeps its accessible name. */
  hideTitle?: boolean
  /** Controls sharing the title row. */
  children?: ReactNode
}

/** One drawn series value with the color of its band. */
interface AreaValue {
  readonly name: string
  readonly value: number
  readonly color: string
}

/** One drawn bucket: its label and one value per drawn series. */
interface AreaPoint {
  readonly label: string
  readonly values: readonly AreaValue[]
}

/** One stacked position of a series at one point. */
interface StackedPoint {
  readonly x: number
  readonly base: number
  readonly top: number
}

/** One series' stacked positions in time order. */
interface SeriesStack {
  readonly color: string
  readonly points: StackedPoint[]
}

/**
 * @param buckets - Buckets in time order.
 * @param series - Series in display order.
 * @param label - Translated label of one bucket.
 * @param other - Translated name of the rollup series.
 * @returns At most {@link MAX_AREA_POINTS} points, each carrying one value per drawn series.
 */
function pointsOf<Point extends CostAreaPoint>(
  buckets: readonly Point[],
  series: readonly CostAreaSeries<Point>[],
  label: (point: Point) => string,
  other: string,
): AreaPoint[] {
  const kept = series.slice(0, MAX_AREA_SERIES)
  const folded = series.slice(MAX_AREA_SERIES)
  const rows = buckets.map((bucket) => {
    const values = kept.map((item, index) => ({ name: item.name, value: item.value(bucket), color: paint(index) }))
    if (folded.length === 0) return { label: label(bucket), values }
    let rest = 0
    for (const item of folded) rest += item.value(bucket)
    return { label: label(bucket), values: [...values, { name: other, value: rest, color: paint(kept.length) }] }
  })
  const step = Math.max(1, Math.ceil((rows.length - 1) / (MAX_AREA_POINTS - 1)))
  return rows.filter((_, index) => index % step === 0 || index === rows.length - 1)
}

/**
 * @param points - Points in time order.
 * @param x - Horizontal position of a point.
 * @returns Every series' stacked band, keyed by name in first-seen order.
 */
function stacksOf(points: readonly AreaPoint[], x: (index: number) => number): Map<string, SeriesStack> {
  const stacks = new Map<string, SeriesStack>()
  for (const [index, point] of points.entries()) {
    let base = 0
    for (const entry of point.values) {
      const top = base + entry.value
      const stack = stacks.get(entry.name)
      if (stack === undefined) stacks.set(entry.name, { color: entry.color, points: [{ x: x(index), base, top }] })
      else stack.points.push({ x: x(index), base, top })
      base = top
    }
  }
  return stacks
}

/**
 * @param stack - One series' stacked positions in time order.
 * @param y - Vertical position of a value.
 * @returns The series' filled band and the path of its upper edge.
 */
function bandOf(stack: readonly StackedPoint[], y: (value: number) => number): { area: string; edge: string } {
  if (stack.length === 1) {
    let topY = '0'
    let baseY = '0'
    for (const point of stack) {
      topY = String(y(point.top))
      baseY = String(y(point.base))
    }
    return {
      edge: `M0 ${topY}L${String(WIDTH)} ${topY}`,
      area: `M0 ${topY}L${String(WIDTH)} ${topY}L${String(WIDTH)} ${baseY}L0 ${baseY}Z`,
    }
  }
  let edge = ''
  for (const [index, point] of stack.entries()) {
    edge += `${index === 0 ? 'M' : 'L'}${String(point.x)} ${String(y(point.top))}`
  }
  let area = edge
  for (const point of [...stack].reverse()) area += `L${String(point.x)} ${String(y(point.base))}`
  return { area: `${area}Z`, edge }
}

/**
 * @param points - Points in time order.
 * @returns The labels of the oldest and newest drawn point.
 */
function endsOf(points: readonly AreaPoint[]): { first: string; newest: string } {
  let first = ''
  let newest = ''
  for (const [index, point] of points.entries()) {
    if (index === 0) first = point.label
    newest = point.label
  }
  return { first, newest }
}

/**
 * @param props - Buckets, series, translated labels and value formatters.
 * @returns A stacked area whose focused bucket is readable from the keyboard and in the legend.
 */
export function CostStackedArea<Point extends CostAreaPoint>({
  title, buckets, series, label, format = money, brief = briefMoney, other, empty, hideTitle = false, children,
}: CostStackedAreaProps<Point>): ReactElement {
  const [selected, select] = useState<number>()
  const points = pointsOf(buckets, series, label, other)
  const last = points.length - 1
  const focus = Math.min(selected ?? last, last)
  const current = points[focus]
  const head = hideTitle
    ? (children === undefined ? null : <div className={css.head}>{children}</div>)
    : <div className={css.head}><h3 className={css.title}>{title}</h3>{children}</div>
  if (current === undefined) return <div className={css.chart}>{head}<p className={css.empty}>{empty}</p></div>
  const top = points.reduce((max, point) => Math.max(max, point.values.reduce((sum, entry) => sum + entry.value, 0)), 0)
  const x = (index: number): number => points.length === 1 ? WIDTH / 2 : index * WIDTH / (points.length - 1)
  const y = (value: number): number => BASE - value / (top || 1) * SPAN
  const stacks = stacksOf(points, x)
  const ends = endsOf(points)
  const steps: Record<string, number> = {
    ArrowLeft: focus - 1, ArrowDown: focus - 1, ArrowRight: focus + 1, ArrowUp: focus + 1, Home: 0, End: last,
  }
  return <div className={css.chart}>
    {head}
    <div className={css.axis}><span title={format(top)}>{brief(top)}</span></div>
    <div className={css.figure} data-scrub="true" role="slider" tabIndex={0} aria-label={title} aria-valuemin={1}
      aria-valuemax={points.length} aria-valuenow={focus + 1}
      aria-valuetext={[current.label, ...current.values.map(entry => `${entry.name} ${format(entry.value)}`)].join(' ')}
      onKeyDown={(event) => {
        const next = steps[event.key]
        if (next === undefined) return
        event.preventDefault()
        select(Math.min(last, Math.max(0, next)))
      }}
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        if (rect.width <= 0 || last === 0) return
        const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
        select(Math.round(ratio * last))
      }}
      onPointerLeave={() => { select(undefined) }}>
      <svg className={css.area} aria-hidden="true" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none">
        {[8, 48, 88, BASE].map(value => <path key={value} d={`M0 ${String(value)}H${String(WIDTH)}`} stroke="var(--dsw-alias-border-l2)"
          strokeDasharray={value === BASE ? undefined : '3 4'} vectorEffect="non-scaling-stroke" />)}
        {[...stacks].map(([name, stack]) => {
          const { area, edge } = bandOf(stack.points, y)
          return <g key={name}>
            <path d={area} fill={stack.color} fillOpacity={0.28} />
            <path d={edge} stroke={stack.color} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
              vectorEffect="non-scaling-stroke" />
          </g>
        })}
        <path d={`M${String(x(focus))} 4V${String(BASE)}`} stroke="currentColor" opacity=".35" vectorEffect="non-scaling-stroke" />
      </svg>
      {[...stacks.values()].map((stack, index) => {
        const point = stack.points[focus]
        if (point === undefined || point.top <= point.base) return null
        return <i key={index} className={css.dot} aria-hidden="true"
          style={{ left: `${String(point.x / WIDTH * 100)}%`, top: `${String(y(point.top) / HEIGHT * 100)}%`, background: stack.color }} />
      })}
    </div>
    <div className={css.axis}><span>{ends.first}</span>{last > 0 && <span>{ends.newest}</span>}</div>
    <div className={css.legend}>
      <strong>{current.label}</strong>
      {current.values.map(entry => <span key={entry.name} className={css.legendItem} title={`${entry.name} ${format(entry.value)}`}>
        <i className={css.chip} style={{ background: entry.color }} />
        <span className={css.legendName}>{entry.name}</span>
        <span>{brief(entry.value)}</span>
      </span>)}
    </div>
  </div>
}
