/** Request and turn breakdowns. Long histories stay navigable in exact batches. */
import { useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { CostPlot, paint } from './CostPlot.tsx'
import { activities, buckets, components, day, metrics, money, rank, sum, type Charge } from './cost-report.ts'
import css from './Costs.module.css'

type T = PropsLocale<'settings.account'>['t']
const integer = (value: number) => value.toLocaleString()
const percent = (value: number) => (value * 100).toFixed(1) + '%'
const batch = 60

function Turns({ rows, t }: { rows: Charge[]; t: T }) {
  const [page, setPage] = useState(0)
  const turns = Array.from(Map.groupBy(rows, row => row.sessionId + '/' + String(row.turn)), ([key, items]) => ({
    key, turn: items[0]?.turn, side: items[0]?.billingId !== items[0]?.sessionId,
    ...metrics(items), cost: sum(items), unknown: items.some(row => row.cost === null),
  }))
  const active = Math.min(page, Math.max(0, Math.ceil(turns.length / batch) - 1))
  const end = turns.length - active * batch
  const start = Math.max(0, end - batch)
  const max = turns.reduce((value, turn) => Math.max(value, turn.cost), 1)
  return <section className={css.card}>
    <div className={css.row}>
      <h3>{t('cost.turns')}</h3>
      {turns.length > batch && <div className={css.actions}>
        <Button size="sm" aria-label={t('cost.turns') + ' · ' + t('cost.prev')} disabled={start === 0}
          onClick={() => { setPage(active + 1) }}>{t('cost.prev')}</Button>
        <span>{start + 1}–{end} / {turns.length}</span>
        <Button size="sm" aria-label={t('cost.turns') + ' · ' + t('cost.next')} disabled={active === 0}
          onClick={() => { setPage(active - 1) }}>{t('cost.next')}</Button>
      </div>}
    </div>
    <div className={css.scroll} tabIndex={0} role="region" aria-label={t('cost.turns')}>
      <table className={css.table}>
        <thead><tr>{(['turn', 'cost', 'tokens', 'hit', 'durationMs'] as const).map(key => <th key={key}>{t(`cost.${key}`)}</th>)}</tr></thead>
        <tbody>{turns.slice(start, end).map(turn => <tr key={turn.key}>
          <td title={turn.key}>{turn.side && t('cost.side')} {turn.turn ?? '—'}</td>
          <td className={css.barCell}><div className={css.track}><span style={{ width: String(turn.cost / max * 100) + '%' }} /></div>
            {turn.unknown && '≥ '}{money(turn.cost)}</td>
          <td>{turn.tokens?.toLocaleString() ?? '—'}</td><td>{turn.hit === null ? '—' : percent(turn.hit)}</td>
          <td>{turn.ms?.toLocaleString() ?? '—'}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>
}

/** @param props - Filtered rows in settlement order. @returns Costs by activity, model, turn and individual request. */
export function CostAnalysis({ rows, t, account }: { rows: Charge[]; t: T; account: boolean }) {
  const [page, setPage] = useState(0)
  if (!rows.length) return <p>{t('cost.empty')}</p>
  const daily = (rows.at(-1)?.time ?? 0) - (rows[0]?.time ?? 0) > 2 * day
  const groups = buckets(rows, daily)
  const routes = rank(rows, row => JSON.stringify([row.provider, row.model]))
  const pages = Math.ceil(rows.length / batch)
  const end = rows.length - Math.min(page, pages - 1) * batch
  const first = Math.max(0, end - batch)
  const points = rows.slice(first, end).map((row, i) => ({ row, label: '#' + String(first + i + 1), ...metrics([row]) }))
  return <>
    <div className={css.card}>
      <CostPlot title={t(daily ? 'cost.daily' : 'cost.hourly')} format={money}
        names={activities.map(kind => t(kind === 'title' ? 'cost.titleGen' : `cost.${kind}`))}
        points={groups.map(({ time, items }) => ({
          label: daily ? new Date(time).toLocaleDateString() : new Date(time).toLocaleString(),
          values: activities.map(kind => sum(items.filter(row => row.kind === kind))),
        }))} />
    </div>
    <section className={css.card}>
      <h3>{t('cost.components')}</h3>
      <div className={css.legend}>{components.map((key, i) => <span key={key}><i style={{ background: paint(i) }} />{t(`cost.${key}`)}
        {' '}{money(rows.reduce((n, row) => n + (row.parts?.[key] ?? 0), 0))}</span>)}</div>
      {routes.map(({ id, items, cost }) => <div key={id}>
        <div className={css.row}><span>{items[0]?.provider ?? '—'} / {items[0]?.model ?? '—'}</span>
          <span>{items.some(row => row.cost === null) && '≥ '}{money(cost)} · {items.length}</span></div>
        <div className={css.track}>{components.map((key, i) => {
          const part = items.reduce((n, row) => n + (row.parts?.[key] ?? 0), 0)
          return <span key={key} title={t(`cost.${key}`) + ' ' + money(part)}
            style={{ background: paint(i), width: String(part / (routes[0]?.cost || 1) * 100) + '%' }} />
        })}</div>
      </div>)}
    </section>
    {!account && <Turns rows={rows} t={t} />}
    <section className={css.card}>
      <div className={css.row}>
        <span>{t('cost.requests')} {first + 1}–{end} / {rows.length}</span>
        <div className={css.actions}>
          <Button size="sm" disabled={first === 0} onClick={() => { setPage(page + 1) }}>{t('cost.prev')}</Button>
          <Button size="sm" disabled={page === 0} onClick={() => { setPage(Math.min(page, pages - 1) - 1) }}>{t('cost.next')}</Button>
        </div>
      </div>
      <CostPlot title={t('cost.tokens')} format={integer} names={[t('cost.input'), t('cost.cacheRead'), t('cost.cacheWrite'), t('cost.output')]}
        points={points.map(({ row, label, hit }) => ({ label,
          values: [row.input, row.cacheRead, row.cacheWrite, row.output], right: hit }))}
        right={{ name: t('cost.hit'), format: percent, maximum: 1 }} />
      <CostPlot title={t('cost.context')} format={integer} names={[t('cost.context')]} mode="line" mark={t('cost.summary')}
        points={points.map(({ row, label, context }) => ({ label, values: [context], right: row.cost, mark: row.kind === 'summary' }))}
        right={{ name: t('cost.cost'), format: money }} />
    </section>
  </>
}
