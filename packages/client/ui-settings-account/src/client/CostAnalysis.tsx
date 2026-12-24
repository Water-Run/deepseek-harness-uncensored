/** Cost makeup, rolling limits, and per-request and per-turn readings. Long histories stay navigable in exact batches. */
import { memo, useEffect, useRef, useState } from 'react'
import type { UseResource } from '@deepseek-ai/dsh-client-resources/client'
import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SpendKind, SpendSnapshot, SpendWindowPoint } from '@deepseek-ai/dsh-spend-limit/types'
import { CostPlot, paint } from './CostPlot.tsx'
import { OriginBadge } from './CostOverview.tsx'
import {
  activities, activityLabels, auxiliary, briefCount, briefMoney, components, metrics, money, percent, rank, sum,
  type Charge, type reconcile,
} from './cost-report.ts'
import css from './Costs.module.css'

type T = PropsLocale<'settings.account'>['t']
const integer = (value: number) => value.toLocaleString()
const stamp = (ms: number) => new Date(ms).toLocaleString()
const unpriced = (rows: readonly Charge[]) => rows.some(row => row.cost === null)
const batch = 60

/** Batches count back from the newest entry, so new entries never shift the batch being read. */
function useBatch(length: number) {
  const [page, setPage] = useState(0)
  const active = Math.min(page, Math.max(0, Math.ceil(length / batch) - 1))
  const end = length - active * batch
  return { active, start: Math.max(0, end - batch), end, setPage }
}

function Pager({ start, end, active, length, name, setPage, t }: ReturnType<typeof useBatch> & { length: number; name: string; t: T }) {
  return <div className={css.actions}>
    <small>{Math.min(start + 1, length)}–{end} / {length}</small>
    <Button size="sm" aria-label={`${name} · ${t('cost.prev')}`} disabled={start === 0} onClick={() => { setPage(active + 1) }}>{t('cost.prev')}</Button>
    <Button size="sm" aria-label={`${name} · ${t('cost.next')}`} disabled={active === 0} onClick={() => { setPage(active - 1) }}>{t('cost.next')}</Button>
  </div>
}

function Routes({ rows, share, t }: { rows: Charge[]; share: number | null | undefined; t: T }) {
  const routes = rank(rows, row => JSON.stringify([row.provider, row.model]))
  const part = (items: Charge[], key: typeof components[number]) => items.reduce((n, row) => n + (row.parts?.[key] ?? 0), 0)
  return <section className={css.block}>
    <h3>{t('cost.components')}</h3>
    <div className={css.split}>
      {share !== undefined && <div className={css.ring} role="img" aria-label={`${t('cost.share')}: ${share === null ? '—' : percent(share)}`}
        style={{ background: `conic-gradient(${paint(0)} ${percent(share ?? 0)}, var(--dsw-alias-border-l2) 0)` }}>
        <span aria-hidden="true">{share === null ? '—' : percent(share)}</span></div>}
      <div className={css.routes}>
        <div className={css.legend}>{components.map((key, i) => <span key={key} title={money(part(rows, key))}>
          <i style={{ background: paint(i) }} />{t(`cost.${key}`)} {briefMoney(part(rows, key))}</span>)}</div>
        {routes.map(({ id, items, cost }) => <div key={id}>
          <div className={css.row}><span>{items[0]?.provider ?? '—'} / {items[0]?.model ?? '—'}</span>
            <span title={money(cost)}>{unpriced(items) && '≥ '}{briefMoney(cost)} <small>{t('cost.times', { count: items.length })}</small></span></div>
          <div className={css.track}>{components.map((key, i) => <span key={key} title={`${t(`cost.${key}`)} ${money(part(items, key))}`}
            style={{ background: paint(i), width: percent(part(items, key) / (routes[0]?.cost || 1)) }} />)}</div>
        </div>)}
      </div>
    </div>
  </section>
}

function Purposes({ rows, selected, select, t }: { rows: Charge[]; selected: SpendKind | ''; select: (kind: SpendKind | '') => void; t: T }) {
  const total = sum(rows)
  const groups = activities.map((kind) => {
    const items = rows.filter(row => row.kind === kind)
    return { kind, items, cost: sum(items) }
  })
  const largest = Math.max(1, ...groups.map(group => group.cost))
  const support = rows.filter(row => auxiliary.includes(row.kind))
  return <section className={css.block}>
    <h3>{t('cost.purposes')}</h3>
    <div className={css.purposes}>
      {groups.map(({ kind, items, cost }, i) => <button type="button" key={kind} className={css.purpose} aria-pressed={selected === kind}
        title={`${t(activityLabels[kind])} ${money(cost)}`} onClick={() => { select(selected === kind ? '' : kind) }}>
        <span className={css.name}><i style={{ background: paint(i) }} />{t(activityLabels[kind])} <small>{t('cost.times', { count: items.length })}</small></span>
        <span>{unpriced(items) && '≥ '}{briefMoney(cost)}</span>
        {/* Predictions and titles cost far less than answers. A floor keeps their bars visible. */}
        <span className={css.track} aria-hidden="true"><span style={{ width: `${cost ? Math.max(1.5, cost / largest * 100) : 0}%`, background: paint(i) }} /></span>
        <small>{total ? percent(cost / total) : '—'}</small>
      </button>)}
      <div className={css.purpose} data-total="" title={money(sum(support))}>
        <span>{t('cost.auxiliary')} <small>{t('cost.times', { count: support.length })}</small></span>
        <span>{unpriced(support) && '≥ '}{briefMoney(sum(support))}</span>
        <small>{t('cost.auxiliaryHint')}</small>
        <small>{total ? percent(sum(support) / total) : '—'}</small>
      </div>
    </div>
  </section>
}

/**
 * Cost by route, part and purpose, followed by the balance reconciliation.
 * @param props - Scope rows, this conversation's share when one is open, and the activity selected in the request table.
 * @returns One panel. Without requests only the reconciliation remains.
 */
export const CostMakeup = memo(function CostMakeup({ rows, share, audit, selected, select, t }: {
  rows: Charge[]
  /** Undefined for the whole account; null while nothing is priced. */
  share: number | null | undefined
  audit: ReturnType<typeof reconcile>
  selected: SpendKind | ''
  select: (kind: SpendKind | '') => void
  t: T
}) {
  return <section className={css.card} data-makeup="">
    {rows.length > 0 && <div className={css.blocks}>
      <Routes rows={rows} share={share} t={t} />
      <Purposes rows={rows} selected={selected} select={select} t={t} />
    </div>}
    <section className={css.block}>
      <div className={css.head}><h3>{t('cost.audit')}</h3>{audit && <small>{stamp(audit.start)} – {stamp(audit.end)}</small>}</div>
      {audit ? <>
        <dl className={css.audit}>{([['cost.debits', audit.debits], ['cost.total', audit.known], ['cost.delta', audit.difference]] as const)
          .map(([key, value]) => <div key={key}><dt>{t(key)}</dt><dd>{money(value)}</dd></div>)}</dl>
        <small>{audit.difference !== 0 && Math.abs(audit.difference) < audit.unit && `${t('cost.precision')} (${money(audit.unit)}) · `}{t('cost.auditNote')}</small>
      </> : <small>{t('cost.noWallet')}</small>}
    </section>
  </section>
})

/** @param props - Live ledger windows and retained histories. @returns Occupancy and the selected window’s recorded history. */
export const CostLimits = memo(function CostLimits({ data, t, start, account, useResource }: {
  data: SpendSnapshot
  t: T
  useResource: UseResource
  start: number
  account: boolean
}) {
  const [period, choose] = useState<SpendSnapshot['windows'][number]['period']>('1d')
  const windows = data.windows.filter(w => account || w.enabled)
  const selected = windows.find(entry => entry.period === period)?.period ?? windows[0]?.period ?? period
  const from = Math.max(0, Math.floor(start / 60_000) * 60_000)
  const version = `${data.historyRevision ?? 0}-${Math.floor(data.updatedAt / 60_000)}`
  const result = useResource<'window-history'>(windows.length
    ? `dsh-resource://window-history/${selected}?from=${from}&rev=${version}` : '')
  const retained = useRef<{ period: string; points: SpendWindowPoint[] } | undefined>(undefined)
  useEffect(() => {
    if (result.value) retained.current = { period: selected, points: result.value }
  }, [result.value, selected])
  if (!windows.length) return null
  const history = result.value ?? (retained.current?.period === selected ? retained.current.points : undefined)
  return <section className={css.card} data-limits="" aria-label={t('cost.limits')}>
    <h3>{t('cost.limits')}</h3>
    <div className={css.windows}>{windows.map((window) => {
      const used = window.spent + window.reserved, occupancy = used / window.limit
      const amounts = [used, window.limit].map(value => Math.round(value * 1_000_000))
      return <button key={window.period} className={css.tile} type="button" aria-pressed={selected === window.period}
        title={amounts.map(money).join(' / ')} onClick={() => { choose(window.period) }}>
        <span className={css.row}>{t(`spending.${window.period}`)}<strong>{window.enabled ? percent(occupancy) : t('spending.offShort')}</strong></span>
        <span className={css.track} aria-hidden="true"><span data-full={window.enabled && occupancy >= 1} style={{ width: percent(Math.min(1, occupancy)) }} /></span>
        <small>{amounts.map(briefMoney).join(' / ')}</small>
      </button>
    })}</div>
    {history ? <CostPlot mode="step" title={`${t(`spending.${selected}`)} · ${t('cost.rolling')}`} format={money} brief={briefMoney} names={[t('cost.rolling')]}
      points={history.map(p => ({ label: stamp(p.time), x: p.time, values: [p.total] }))} />
      : result.status !== 'failed' && <div className={css.plotLoading} role="status" aria-label={t('cost.loading')}><StateDot state="ongoing" size={16} /></div>}
    {result.status === 'failed' && <p role="alert">{t('cost.failed')}</p>}
    <small>{t('cost.rollingNote')}</small>
  </section>
})

/** @param props - Scope rows in settlement order. @returns Token makeup and context growth for one batch of requests. */
export const CostRequests = memo(function CostRequests({ rows, t }: { rows: Charge[]; t: T }) {
  const pages = useBatch(rows.length)
  const { start, end } = pages
  const points = rows.slice(start, end).map((row, i) => ({ row, label: '#' + String(start + i + 1), ...metrics([row]) }))
  return <section className={css.card} data-cost-section="tokens" tabIndex={-1} aria-label={t('cost.perRequest')}>
    <div className={css.head}><h3>{t('cost.perRequest')}</h3><Pager {...pages} length={rows.length} name={t('cost.perRequest')} t={t} /></div>
    <div className={css.pair} data-even="">
      <CostPlot title={t('cost.tokenMakeup')} format={integer} brief={briefCount}
        names={[t('cost.input'), t('cost.cacheRead'), t('cost.cacheWrite'), t('cost.output')]}
        points={points.map(({ row, label, hit }) =>
          ({ label, values: [row.input, row.cacheRead, row.cacheWrite, row.output], right: hit }))}
        right={{ name: t('cost.hit'), format: percent, maximum: 1 }} />
      <CostPlot title={t('cost.contextCost')} format={integer} brief={briefCount} names={[t('cost.context')]} mode="line" mark={t('cost.summary')}
        points={points.map(({ row, label, context }) => ({ label, values: [context], right: row.cost, mark: row.kind === 'summary' }))}
        right={{ name: t('cost.cost'), format: money, brief: briefMoney }} />
    </div>
  </section>
})

/** @param props - One conversation's rows. @returns Cost, tokens and time for each turn, including side and quick questions. */
export const CostTurns = memo(function CostTurns({ rows, t }: { rows: Charge[]; t: T }) {
  const turns = Array.from(Map.groupBy(rows, row => row.sessionId + '/' + String(row.turn)), ([key, items]) => ({
    key, turn: items[0]?.turn, origin: items[0]?.origin ?? 'main', count: items.length,
    ...metrics(items), cost: sum(items), unknown: unpriced(items),
  }))
  const pages = useBatch(turns.length)
  const max = turns.reduce((value, turn) => Math.max(value, turn.cost), 1)
  return <section className={css.card}>
    <div className={css.head}>
      <h3>{t('cost.turns')}</h3>
      {turns.length > batch && <Pager {...pages} length={turns.length} name={t('cost.turns')} t={t} />}
    </div>
    <div className={css.scroll} data-short="" tabIndex={0} role="region" aria-label={t('cost.turns')}>
      <table className={css.table}>
        <thead><tr>{(['turn', 'requests', 'cost', 'tokens', 'hit', 'durationMs'] as const).map(key =>
          <th key={key} scope="col" data-number={key === 'turn' || key === 'cost' ? undefined : ''}>{t(`cost.${key}`)}</th>)}</tr></thead>
        <tbody>{turns.slice(pages.start, pages.end).map(turn => <tr key={turn.key}>
          <td title={turn.key}><OriginBadge origin={turn.origin} t={t} />{turn.turn ?? '—'}</td>
          <td data-number="">{turn.count}</td>
          <td><div className={css.meter}><div className={css.track} aria-hidden="true"><span style={{ width: percent(turn.cost / max) }} /></div>
            <span>{turn.unknown && '≥ '}{money(turn.cost)}</span></div></td>
          <td data-number="">{turn.tokens?.toLocaleString() ?? '—'}</td><td data-number="">{turn.hit === null ? '—' : percent(turn.hit)}</td>
          <td data-number="">{turn.ms?.toLocaleString() ?? '—'}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>
})
