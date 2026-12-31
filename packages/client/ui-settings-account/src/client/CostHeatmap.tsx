/** Fixed weekday-by-hour or model-by-kind grid of the cost panel; every cell is reachable from the keyboard. */
import { useState } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { CostTotals } from './cost-ledger.ts'
import { heatCellTint } from './cost-chart-geometry.ts'
import { briefMoney, money } from './cost-report.ts'
import css from './CostCharts.module.css'

/** One grid row: a translated label and one totals slice per column, as the aggregation index produces them. */
export interface CostHeatRow {
  readonly id: string
  readonly label: string
  readonly cells: readonly CostTotals[]
}

/** Most rows one heat grid draws; every further row joins one explicit other row. */
export const MAX_HEAT_ROWS = 12

/** Most columns one heat grid draws; every further column joins one explicit other column. */
export const MAX_HEAT_COLUMNS = 24

/** Props of {@link CostHeatmap}. */
export interface CostHeatmapProps {
  /** Translated chart title, also the accessible name of the read-out. */
  title: string
  /** Rows in display order; a row may carry fewer cells than there are columns. */
  rows: readonly CostHeatRow[]
  /** Translated column labels, one per cell position. */
  columns: readonly string[]
  /** Plotted measure of one cell. */
  measure: (total: CostTotals) => number
  /** Exact values, read by assistive technology and shown on hover. */
  format?: ((value: number) => string) | undefined
  /** Shorter values for the axis and legend. */
  brief?: ((value: number) => string) | undefined
  /** Translated name of the row and the column that collect everything beyond the caps. */
  other: string
  /** Translated message shown when the grid has no row or no column. */
  empty: string
  /** Leave the title out of the heading row; the read-out keeps its accessible name. */
  hideTitle?: boolean
  /** Controls sharing the title row. */
  children?: ReactNode
}

/** One drawn cell: its column label and plotted value. */
interface HeatCell {
  readonly column: string
  readonly value: number
}

/** One drawn row: its label and one cell per column. */
interface HeatGridRow {
  readonly label: string
  readonly cells: readonly HeatCell[]
}

/** One drawn grid. */
interface HeatGrid {
  readonly columns: readonly string[]
  readonly rows: readonly HeatGridRow[]
}

/**
 * @param rows - Rows in display order.
 * @param columns - Translated column labels.
 * @param measure - Plotted measure of one cell.
 * @param other - Translated name of the rollup row and column.
 * @returns A grid of at most {@link MAX_HEAT_ROWS} rows over at most {@link MAX_HEAT_COLUMNS} columns, totals preserved.
 */
function gridOf(
  rows: readonly CostHeatRow[],
  columns: readonly string[],
  measure: (total: CostTotals) => number,
  other: string,
): HeatGrid {
  const normalized = rows.map(row => ({
    label: row.label,
    cells: columns.map((column, index) => {
      const cell = row.cells[index]
      return { column, value: cell === undefined ? 0 : measure(cell) }
    }),
  }))
  const keptColumns = columns.length > MAX_HEAT_COLUMNS ? MAX_HEAT_COLUMNS - 1 : columns.length
  const columnLabels = columns.length > keptColumns ? [...columns.slice(0, keptColumns), other] : [...columns]
  const capped = normalized.map((row) => {
    if (row.cells.length <= keptColumns) return row
    let rest = 0
    for (const cell of row.cells.slice(keptColumns)) rest += cell.value
    return { label: row.label, cells: [...row.cells.slice(0, keptColumns), { column: other, value: rest }] }
  })
  const keptRows = capped.length > MAX_HEAT_ROWS ? MAX_HEAT_ROWS - 1 : capped.length
  const gridRows = capped.slice(0, keptRows)
  if (capped.length > keptRows) {
    const folded = new Map<string, number>()
    for (const row of capped.slice(keptRows)) {
      for (const cell of row.cells) folded.set(cell.column, (folded.get(cell.column) ?? 0) + cell.value)
    }
    const merged: HeatCell[] = []
    for (const [column, value] of folded) merged.push({ column, value })
    gridRows.push({ label: other, cells: merged })
  }
  return { columns: columnLabels, rows: gridRows }
}

/**
 * @param props - Rows, columns, the plotted measure, translated labels and value formatters.
 * @returns A heat grid whose focused cell is readable from the keyboard and in the legend.
 */
export function CostHeatmap({
  title, rows, columns, measure, format = money, brief = briefMoney, other, empty, hideTitle = false, children,
}: CostHeatmapProps): ReactElement {
  const [selected, select] = useState<number>()
  const grid = gridOf(rows, columns, measure, other)
  const cells = grid.rows.flatMap(row => row.cells.map(cell => ({ row: row.label, column: cell.column, value: cell.value })))
  const width = grid.columns.length
  const last = cells.length - 1
  const focus = Math.min(selected ?? 0, last)
  const current = cells[focus]
  const head = hideTitle
    ? (children === undefined ? null : <div className={css.head}>{children}</div>)
    : <div className={css.head}><h3 className={css.title}>{title}</h3>{children}</div>
  if (current === undefined) return <div className={css.chart}>{head}<p className={css.empty}>{empty}</p></div>
  const max = cells.reduce((top, cell) => Math.max(top, cell.value), 0)
  const focusRow = Math.floor(focus / width)
  const focusColumn = focus % width
  const steps: Record<string, number> = {
    ArrowLeft: focus - 1, ArrowRight: focus + 1, ArrowUp: focus - width, ArrowDown: focus + width, Home: 0, End: last,
  }
  return <div className={css.chart}>
    {head}
    <div className={css.axis}><span title={format(max)}>{brief(max)}</span></div>
    <div className={[css.figure, css.heat].join(' ')} role="slider" tabIndex={0} aria-label={title} aria-valuemin={1}
      aria-valuemax={cells.length} aria-valuenow={focus + 1}
      aria-valuetext={`${current.row} ${current.column} ${format(current.value)}`}
      onKeyDown={(event) => {
        const next = steps[event.key]
        if (next === undefined) return
        event.preventDefault()
        select(Math.min(last, Math.max(0, next)))
      }}>
      <table className={css.heatTable} data-dense={width >= 12 ? 'true' : undefined} aria-hidden="true">
        <thead>
          <tr>
            <th className={css.heatCorner} />
            {grid.columns.map((column, index) => (
              <th key={index} scope="col" className={css.heatHead}
                data-major={width >= 12 ? (index % 4 === 0 ? 'true' : 'false') : undefined}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.rows.map((row, rowIndex) => <tr key={rowIndex}>
            <Tooltip label={row.label} side="top" delayMs={150} portal>
              <th scope="row" className={css.heatRowHead} title={row.label}>{row.label}</th>
            </Tooltip>
            {row.cells.map((cell, columnIndex) => <td key={columnIndex} className={css.heatCell}
              data-selected={rowIndex === focusRow && columnIndex === focusColumn ? 'true' : 'false'}
              title={`${row.label} ${cell.column} ${format(cell.value)}`}
              style={{ background: heatCellTint(cell.value / (max || 1)) }}
              onPointerMove={() => { select(rowIndex * width + columnIndex) }} />)}
          </tr>)}
        </tbody>
      </table>
    </div>
    <div className={css.legend}>
      <span className={css.legendItem} title={`${current.row} ${current.column} ${format(current.value)}`}>
        <strong>{`${current.row} ${current.column}`}</strong>
        <span>{brief(current.value)}</span>
      </span>
    </div>
  </div>
}
