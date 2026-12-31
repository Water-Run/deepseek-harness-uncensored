/** Small pieces every cost widget body is built from: figure rows, ranked bars and the empty state. @module */
import type { ReactElement } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './CostWidgets.module.css'

/** One figure of a widget's number row. */
export interface CostStat {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly title?: string | undefined
}

/**
 * @param props - Figures in display order.
 * @returns A definition list of labelled figures.
 */
export function CostStats({ items }: { items: readonly CostStat[] }): ReactElement {
  return <dl className={css.stats}>
    {items.map(item => <div key={item.id} className={css.stat}>
      <dt>{item.label}</dt>
      <dd title={item.title}>{item.value}</dd>
    </div>)}
  </dl>
}

/** One row of a ranked bar list. */
export interface CostBarRow {
  readonly id: string
  readonly label: string
  readonly value: number
  readonly text: string
  readonly title?: string | undefined
}

/**
 * @param props - Rows in rank order.
 * @returns A ranked list with one bar per row, scaled to the largest row.
 */
export function CostBars({ rows }: { rows: readonly CostBarRow[] }): ReactElement {
  const max = rows.reduce((top, row) => Math.max(top, row.value), 0)
  return <ul className={css.bars}>
    {rows.map(row => (
      <Tooltip
        key={row.id}
        label={row.title !== undefined ? `${row.label} · ${row.title}` : `${row.label} · ${row.text}`}
        side="top"
        delayMs={150}
        portal
      >
        <li className={css.barRow} title={row.title}>
          <span className={css.barName}>{row.label}</span>
          <span className={css.barTrack} aria-hidden="true">
            <span style={{ width: `${String(max > 0 ? Math.max(1.5, row.value / max * 100) : 0)}%` }} />
          </span>
          <span className={css.barValue}>{row.text}</span>
        </li>
      </Tooltip>
    ))}
  </ul>
}

/**
 * @param props - Translated message.
 * @returns The widget's empty state.
 */
export function CostWidgetEmpty({ text }: { text: string }): ReactElement {
  return <p className={css.empty}>{text}</p>
}
