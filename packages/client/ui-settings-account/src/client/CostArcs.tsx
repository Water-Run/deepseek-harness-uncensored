/** Multi-segment ring and pie primitives of the cost panel; both draw one share list and read it out to the keyboard. */
import { useState } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { paint } from './CostPlot.tsx'
import { briefMoney, money, percent } from './cost-report.ts'
import css from './CostCharts.module.css'

/** One plotted share; callers map an index group or one of its measures into it. */
export interface CostShare {
  readonly id: string
  readonly label: string
  readonly value: number
}

/**
 * Most named segments one ring or pie draws. The cap leaves the seventh series color to the rollup segment, so no two
 * drawn segments share a color.
 */
export const MAX_ARC_SEGMENTS = 6

/** Side of the square view box both primitives draw in. */
const SIZE = 120
const CENTER = SIZE / 2
const OUTER = 56
const RING_INNER = 34
const TAU = Math.PI * 2

/** Props of {@link CostDonut} and {@link CostPie}. */
export interface CostArcsProps {
  /** Translated chart title, also the accessible name of the read-out. */
  title: string
  /** Shares to draw, in any order; a share without a positive value is left out. */
  shares: readonly CostShare[]
  /** Exact values, read by assistive technology and shown on hover. */
  format?: ((value: number) => string) | undefined
  /** Shorter values for the legend. */
  brief?: ((value: number) => string) | undefined
  /** Translated name of the segment that collects every share beyond {@link MAX_ARC_SEGMENTS}. */
  other: string
  /** Translated message shown when no share carries a value. */
  empty: string
  /** Leave the title out of the heading row; the read-out keeps its accessible name. */
  hideTitle?: boolean
  /** Controls sharing the title row. */
  children?: ReactNode
}

/**
 * @param radius - Distance from the centre.
 * @param turn - Position as a fraction of one turn, counted clockwise from twelve o'clock.
 * @returns That position in view-box units.
 */
function polar(radius: number, turn: number): string {
  const angle = turn * TAU - TAU / 4
  return `${String(CENTER + radius * Math.cos(angle))} ${String(CENTER + radius * Math.sin(angle))}`
}

/**
 * @param from - Start of the wedge as a fraction of one turn.
 * @param to - End of the wedge as a fraction of one turn, at most half a turn past the start.
 * @param inner - Inner radius; zero closes the wedge at the centre.
 * @returns One closed wedge path.
 */
function wedge(from: number, to: number, inner: number): string {
  const arc = (radius: number, sweep: 0 | 1): string => `A${String(radius)} ${String(radius)} 0 0 ${String(sweep)} `
  const body = `M${polar(OUTER, from)}${arc(OUTER, 1)}${polar(OUTER, to)}`
  const back = inner === 0 ? `L${polar(0, to)}` : `L${polar(inner, to)}${arc(inner, 0)}${polar(inner, from)}`
  return `${body}${back}Z`
}

/**
 * @param from - Start of the segment as a fraction of one turn.
 * @param to - End of the segment as a fraction of one turn.
 * @param inner - Inner radius; zero draws a pie wedge.
 * @returns The segment path, cut into wedges of at most half a turn so that a full circle stays drawable.
 */
function segmentPath(from: number, to: number, inner: number): string {
  const wedges = Math.max(1, Math.ceil((to - from) / 0.5 - 1e-9))
  const step = (to - from) / wedges
  let path = ''
  for (let index = 0; index < wedges; index++) path += wedge(from + index * step, from + (index + 1) * step, inner)
  return path
}

/**
 * @param shares - Shares in any order.
 * @param other - Translated name of the rollup segment.
 * @returns Every positive share ranked by value, with all shares beyond the cap summed into one other segment.
 */
function segmentsOf(shares: readonly CostShare[], other: string): CostShare[] {
  const ranked = shares.filter(share => share.value > 0)
    .sort((left, right) => right.value - left.value || left.id.localeCompare(right.id))
  if (ranked.length <= MAX_ARC_SEGMENTS) return ranked
  const rest = ranked.slice(MAX_ARC_SEGMENTS).reduce((total, share) => total + share.value, 0)
  return [...ranked.slice(0, MAX_ARC_SEGMENTS), { id: 'other', label: other, value: rest }]
}

/**
 * @param props - Shares, translated labels, value formatters and whether the segments leave an open centre.
 * @returns A ring or pie whose drawn segments and legend follow one selected segment.
 */
function Arcs({ title, shares, format = money, brief = briefMoney, other, empty, ring, hideTitle = false, children }: CostArcsProps & {
  ring: boolean
}): ReactElement {
  const [selected, select] = useState<number>()
  const segments = segmentsOf(shares, other)
  const total = segments.reduce((sum, segment) => sum + segment.value, 0)
  const last = segments.length - 1
  const focus = Math.min(selected ?? 0, Math.max(0, last))
  const current = segments[focus]
  const head = hideTitle
    ? (children === undefined ? null : <div className={css.head}>{children}</div>)
    : <div className={css.head}><h3 className={css.title}>{title}</h3>{children}</div>
  if (current === undefined) return <div className={css.chart}>{head}<p className={css.empty}>{empty}</p></div>
  const steps: Record<string, number> = {
    ArrowLeft: focus - 1, ArrowDown: focus - 1, ArrowRight: focus + 1, ArrowUp: focus + 1, Home: 0, End: last,
  }
  let cursor = 0
  return <div className={css.chart}>
    {head}
    <div className={css.figure} role="slider" tabIndex={0} aria-label={title} aria-valuemin={1} aria-valuemax={segments.length}
      aria-valuenow={focus + 1} aria-valuetext={`${current.label} ${format(current.value)} ${percent(current.value / total)}`}
      onKeyDown={(event) => {
        const next = steps[event.key]
        if (next === undefined) return
        event.preventDefault()
        select(Math.min(last, Math.max(0, next)))
      }}>
      <svg className={css.arcs} aria-hidden="true" viewBox={`0 0 ${SIZE} ${SIZE}`}>
        {segments.map((segment, index) => {
          const from = cursor
          cursor += segment.value / total
          return <path key={index} d={segmentPath(from, cursor, ring ? RING_INNER : 0)} fill={paint(index)}
            opacity={index === focus ? 1 : 0.72} onPointerMove={() => { select(index) }} />
        })}
      </svg>
    </div>
    <div className={css.legend}>
      {segments.map((segment, index) => <span key={index} className={css.legendItem}
        data-selected={index === focus ? 'true' : 'false'} title={`${segment.label} ${format(segment.value)}`}>
        <i className={css.chip} style={{ background: paint(index) }} />
        <span className={css.legendName}>{segment.label}</span>
        <span>{brief(segment.value)}</span>
        <span>{percent(segment.value / total)}</span>
      </span>)}
    </div>
  </div>
}

/**
 * @param props - Shares, translated labels and value formatters.
 * @returns A multi-segment ring whose selected segment is readable from the keyboard and in the legend.
 */
export function CostDonut(props: CostArcsProps): ReactElement {
  return <Arcs {...props} ring />
}

/**
 * @param props - Shares, translated labels and value formatters.
 * @returns A pie of the same shares, drawn to the centre.
 */
export function CostPie(props: CostArcsProps): ReactElement {
  return <Arcs {...props} ring={false} />
}
