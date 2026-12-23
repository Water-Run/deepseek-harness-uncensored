/** Account and session plots share one scale per unit and a keyboard-readable point inspector. */
import { useState } from 'react'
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
  format: Format
  mode?: 'stack' | 'line' | 'step'
  right?: { name: string; format: Format; maximum?: number }
  mark?: string
}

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

/** @param props - Ordered series, units and translated labels. @returns A responsive plot with exact point values. */
export function CostPlot({ title, points, names, format, mode = 'stack', right, mark }: PlotProps) {
  const [selected, select] = useState<number>()
  const last = points.length - 1
  const focus = Math.min(selected ?? last, last)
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
  const desc = [...names.map((name, i) => ({ name, value: current.values[i], format })),
    ...(right ? [{ name: right.name, value: current.right, format: right.format }] : [])]
  return <section className={css.plot}>
    <h3>{title}</h3>
    <div className={css.axis}><span>{format(top)}</span>{right && <span>{right.format(maxRight)}</span>}</div>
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
      <svg aria-hidden="true" viewBox="0 0 600 134" preserveAspectRatio="none">
        {[8, 48, 88, 128].map(v => <path key={v} d={`M0 ${v}H600`} stroke="var(--dsw-alias-border-l2)" strokeDasharray={v === 128 ? undefined : '3 4'} />)}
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
            <path d={d} stroke={paint(i)} fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            {current.values[i] != null && <circle cx={x(focus)} cy={y(current.values[i])} r="3.5" fill={paint(i)} />}
          </g>
        })}
        {right && <path d={path(points, -1, x, yr, false)} fill="none" stroke={paint(names.length)} vectorEffect="non-scaling-stroke" strokeWidth="2" />}
        {right && current.right != null && <circle cx={x(focus)} cy={yr(current.right)} r="3.5" fill={paint(names.length)} />}
        {points.map((p, i) => p.mark && <path key={i} d={`M${x(i)} 4V128`} stroke={paint(2)} strokeDasharray="3 3" strokeWidth="2" />)}
        <path d={`M${x(focus)} 4V128`} stroke="currentColor" opacity=".35" />
      </svg>
    </div>
    <div className={css.axis}><span>{points[0]?.label}</span>{last > 0 && <span>{points[last]?.label}</span>}</div>
    <div className={css.legend}><strong>{current.label}</strong>
      {desc.map(({ name, value, format: show }, i) => <span key={i}><i style={{ background: paint(i) }} />{name} {value == null ? '—' : show(value)}</span>)}
      {mark && <span><i style={{ background: paint(2) }} />{mark}</span>}
    </div>
  </section>
}
