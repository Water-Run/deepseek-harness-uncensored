/** Account and session plots share one scale per unit and a keyboard-readable point inspector. */
import { useState } from 'react'
import type { ReactNode } from 'react'
import css from './Costs.module.css'

/** Display one bucket, request or sample. The optional secondary series has an independent scale. */
export interface CostPoint {
  label: string
  values: (number | null)[]
  x?: number
  right?: number | null
  mark?: boolean
}

/** @param index - Series order. @returns Theme-aware paint shared by chart and legend. */
export function paint(index: number): string { return `var(--cost-${index % 7})` }

type Format = (value: number) => string
interface PlotProps {
  title: string
  points: CostPoint[]
  names: string[]
  /** Exact values, read by assistive technology and shown on hover. */
  format: Format
  /** Shorter values for the axis and legend. */
  brief?: Format
  mode?: 'stack' | 'line' | 'step'
  right?: { name: string; format: Format; brief?: Format; maximum?: number }
  mark?: string
  /** Which point is focused before the reader hovers or moves with the keyboard. */
  defaultFocus?: 'last' | 'peak'
  /** Leave the title out of the heading row; the read-out keeps its accessible name. */
  hideTitle?: boolean
  /** Controls sharing the title row. */
  children?: ReactNode
}

/** Drawing units. The baseline sits above the lower edge so its stroke is not clipped. */
const HEIGHT = 134

function path(points: CostPoint[], index: number, x: (i: number) => number, y: (value: number) => number, step: boolean) {
  let result = '', drawing = false
  for (const [i, point] of points.entries()) {
    const value = index === -1 ? point.right : point.values[index]
    if (value == null) { drawing = false; continue }
    const command = !drawing ? 'M' : step ? 'H' : 'L'
    result += command + String(x(i)) + (step && drawing ? 'V' : ' ') + String(y(value))
    drawing = true
  }
  return result
}

function stepAreaPath(points: CostPoint[], index: number, x: (i: number) => number, y: (value: number) => number): string {
  let result = '', segment = '', startX = 0, drawing = false
  for (const [i, point] of points.entries()) {
    const value = point.values[index]
    if (value == null) {
      if (drawing) {
        result += `${segment}V128H${String(startX)}Z`
        segment = ''
        drawing = false
      }
      continue
    }
    const px = x(i)
    const py = y(value)
    if (!drawing) {
      startX = px
      segment = `M${String(px)} ${String(py)}`
      drawing = true
    } else {
      segment += `H${String(px)}V${String(py)}`
    }
  }
  if (drawing) result += `${segment}V128H${String(startX)}Z`
  return result
}

/**
 * Pick the non-empty peak point for non-chronological distributions such as histograms.
 * @param points - Plotted buckets.
 * @returns Index of the bucket with the largest total, or 0 when every bucket is empty.
 */
function peakIndex(points: readonly CostPoint[]): number {
  let best = 0
  let highest = -1
  for (const [index, point] of points.entries()) {
    const total = point.values.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    if (total > highest) {
      highest = total
      best = index
    }
  }
  return best
}

/** @param props - Ordered series, units and translated labels. @returns A responsive plot with exact point values. */
export function CostPlot({
  title, points, names, format, brief = format, mode = 'stack', right, mark, defaultFocus = 'last', hideTitle = false, children,
}: PlotProps) {
  const [selected, select] = useState<number>()
  const last = points.length - 1
  const initialFocus = defaultFocus === 'peak' ? peakIndex(points) : last
  const focus = Math.min(selected ?? initialFocus, last)
  const current = points[focus]
  if (!current) return null
  const start = points[0]?.x ?? 0, end = points[last]?.x ?? last
  const x = (i: number) => mode === 'stack' || start === end ? (i + .5) * 600 / points.length : ((points[i]?.x ?? i) - start) * 600 / (end - start)
  const top = points.reduce((max, p) => Math.max(max, mode === 'stack' ? p.values.reduce<number>((n, v) => n + (v ?? 0), 0)
    : Math.max(...p.values.map(v => v ?? 0))), 0)
  const maxRight = right?.maximum ?? points.reduce((max, p) => Math.max(max, p.right ?? 0), 0)
  const y = (n: number) => 128 - n / (top || 1) * 120
  const yr = (n: number) => 128 - n / (maxRight || 1) * 120
  const width = Math.min(50, 480 / points.length)
  // A line drawn over stacked bars takes a color that no bar uses.
  const overlay = paint(mode === 'stack' ? Math.max(5, names.length) : names.length)
  const desc = [...names.map((name, i) => ({ name, value: current.values[i], format, brief, color: paint(i) })),
    ...(right ? [{ ...right, value: current.right, brief: right.brief ?? right.format, color: overlay }] : [])]
  // Dots are positioned outside the stretched drawing so they stay round at every width.
  const dots = [...(mode === 'stack' ? [] : names.map((_, i) => ({ paint: paint(i), value: current.values[i], at: y }))),
    ...(right ? [{ paint: overlay, value: current.right, at: yr }] : [])]
  return <div className={css.plot}>
    {hideTitle
      ? (children === undefined ? null : <div className={css.head}>{children}</div>)
      : <div className={css.head}><h3>{title}</h3>{children}</div>}
    <div className={css.axis}><span title={format(top)}>{brief(top)}</span>
      {right && <span title={right.format(maxRight)}>{(right.brief ?? right.format)(maxRight)}</span>}</div>
    <div className={css.graph} role="slider" tabIndex={0} aria-label={title} aria-valuemin={1} aria-valuemax={points.length}
      aria-valuenow={focus + 1} aria-valuetext={[current.label, ...desc.map(item => item.name + ' ' + (item.value == null ? '—' : item.format(item.value))), current.mark ? mark : ''].join(' ')}
      onKeyDown={(event) => {
        const index = { ArrowLeft: focus - 1, ArrowDown: focus - 1, ArrowRight: focus + 1, ArrowUp: focus + 1,
          Home: 0, End: last }[event.key]
        if (index !== undefined) { event.preventDefault(); select(Math.min(last, Math.max(0, index))) }
      }}
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        const target = (event.clientX - rect.left) * 600 / rect.width
        let low = 0, high = last
        while (low < high) {
          const mid = (low + high) >>> 1
          if (x(mid) < target) low = mid + 1
          else high = mid
        }
        select(low > 0 && target - x(low - 1) < x(low) - target ? low - 1 : low)
      }}
      onPointerLeave={() => { select(undefined) }}>
      <svg aria-hidden="true" viewBox={`0 0 600 ${HEIGHT}`} preserveAspectRatio="none">
        {[8, 48, 88, 128].map(v => <path key={v} d={`M0 ${v}H600`} stroke="var(--dsw-alias-border-l2)"
          strokeDasharray={v === 128 ? undefined : '3 4'} vectorEffect="non-scaling-stroke" />)}
        {mode === 'stack' ? points.map((point, i) => {
          let base = 0
          return <g key={i}>{point.values.map((v, j) => {
            if (!v) return null
            const before = y(base)
            base += v
            return <rect key={j} x={x(i) - width / 2} y={y(base)} width={width} height={before - y(base)} fill={paint(j)} />
          })}</g>
        }) : names.map((_, i) => {
          const d = path(points, i, x, y, mode === 'step')
          const fill = mode === 'step' ? stepAreaPath(points, i, x, y) : ''
          return <g key={i}>
            {fill && <path d={fill} fill={paint(i)} opacity=".1" />}
            <path d={d} stroke={paint(i)} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </g>
        })}
        {right && <path d={path(points, -1, x, yr, false)} fill="none" stroke={overlay} strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
        {points.map((p, i) => p.mark && <path key={i} d={`M${x(i)} 4V128`} stroke={paint(2)} strokeDasharray="3 3" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />)}
        <path d={`M${x(focus)} 4V128`} stroke="currentColor" opacity=".35" vectorEffect="non-scaling-stroke" />
      </svg>
      {dots.map((dot, i) => dot.value != null && <i key={i} className={css.point} aria-hidden="true"
        style={{ left: `${x(focus) / 6}%`, top: `${dot.at(dot.value) / HEIGHT * 100}%`, background: dot.paint }} />)}
    </div>
    <div className={css.axis}><span>{points[0]?.label}</span>{last > 0 && <span>{points[last]?.label}</span>}</div>
    <div className={css.legend} data-columns={desc.length > 3 ? '' : undefined}><strong>{current.label}</strong>
      {desc.map(({ name, value, format: exact, brief: show, color }, i) => <span key={i} title={`${name} ${value == null ? '—' : exact(value)}`}>
        <i style={{ background: color }} /><span>{name}</span> {value == null ? '—' : show(value)}</span>)}
      {mark && <span><i style={{ background: paint(2) }} />{mark}</span>}
    </div>
  </div>
}
