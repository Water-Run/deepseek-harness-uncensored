/** Headline readings, the split by conversation surface, and cost trends. */
import { memo, useMemo, useState } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Select, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendLive, SpendOrigin } from '@deepseek-ai/dsh-spend-limit/types'
import { CostPlot, paint } from './CostPlot.tsx'
import { CostRange, fullRange } from './CostRange.tsx'
import type { RangeWindow } from './range-window.ts'
import {
  activities, activityLabels, auxiliary, briefCount, briefMoney, buckets, day, metrics, money, origins, percent, rank, sum,
  type balances, type Charge, type reconcile,
} from './cost-report.ts'
import css from './Costs.module.css'

type T = PropsLocale<'settings.account'>['t']
const stamp = (ms: number) => new Date(ms).toLocaleString()
const unpriced = (rows: readonly Charge[]) => rows.some(row => row.cost === null)
/** Marks a sum that leaves out unpriced requests. */
const bound = (partial: boolean) => partial ? '≥ ' : ''
/** Series color of each surface. */
const originPaint = { main: 0, side: 6, btw: 1 } as const satisfies Record<SpendOrigin, number>

/** @param props - A request's surface. @returns A tinted label for side and quick questions; nothing for the main conversation. */
export function OriginBadge({ origin, t }: { origin: SpendOrigin; t: T }) {
  return origin === 'main' ? null : <span className={css.badge} data-origin={origin}>{t(`cost.${origin}`)}</span>
}

/** Provisional readings of every request in flight, added together. */
function inFlight(live: readonly SpendLive[]) {
  const known = (values: (number | null)[]) => values.every(value => value === null) ? null
    : values.reduce<number>((total, value) => total + (value ?? 0), 0)
  return {
    time: Math.max(...live.map(item => item.time)),
    speed: known(live.map(item => item.tokensPerSecond)),
    cost: known(live.map(item => item.costPerMinute)),
    partial: live.some(item => item.costPerMinute === null),
  }
}

/**
 * Five headline readings. Totals fall back to the session summary until the request history arrives.
 * @param props - Scope rows, totals, in-flight readings and the reconciliation of the same period.
 * @returns Cost, requests, tokens, current speed and the balance difference.
 */
export function CostSummary({ id, rows, all, loaded, total, requests, unknown, partial, live, running, now, audit, t }: {
  id: SessionId | undefined
  rows: Charge[]
  all: Charge[]
  loaded: boolean
  total: number
  requests: number
  unknown: number
  partial: boolean
  live: readonly SpendLive[]
  running: boolean
  now: number
  audit: ReturnType<typeof reconcile>
  t: T
}) {
  const facts = useMemo(() => {
    const timed = rows.filter(row => row.durationMs !== null).length
    const { tokens, hit, ms } = metrics(rows)
    const costOf = (origin: SpendOrigin) => sum(rows.filter(row => row.origin === origin))
    return {
      tokens, hit, average: ms === null ? null : ms / timed, known: sum(rows), account: sum(all),
      otherPartial: unpriced(all.filter(row => row.billingId !== id)),
      split: { main: costOf('main'), side: costOf('side'), btw: costOf('btw') },
    }
  }, [rows, all, id])
  const minute = rows.filter(row => row.time > now - 60_000)
  const streamed = minute.filter(row =>
    row.output !== null && row.durationMs !== null && row.firstTokenMs !== null && row.durationMs > row.firstTokenMs)
  const decode = streamed.reduce((ms, row) => ms + (row.durationMs ?? 0) - (row.firstTokenMs ?? 0), 0)
  const speed = decode ? streamed.reduce((tokens, row) => tokens + (row.output ?? 0), 0) * 1000 / decode : null
  const current = live.length ? inFlight(live) : undefined
  const rate = (value: number | null) => `${value?.toFixed(1) ?? '—'} ${t('cost.speed')}`
  const split = (format: (value: number) => string) => t('cost.split', {
    main: format(facts.split.main), side: format(facts.split.side), btw: format(facts.split.btw) })
  return <dl className={css.summary}>
    <div data-lead="">
      <dt>{t(id ? 'cost.current' : 'cost.total')}
        {id && loaded && <span title={t('cost.share')}>{t('cost.shareShort', { share: facts.account ? percent(facts.known / facts.account) : '—' })}</span>}</dt>
      <dd>{bound(partial)}{money(total)}</dd>
      <dd title={loaded ? split(money) : undefined}>{loaded ? split(briefMoney) : '—'}</dd>
    </div>
    <div>
      <dt>{t('cost.requests')}
        {unknown > 0 && <span className={css.badge} data-origin="unpriced">{t('cost.unpricedCount', { count: unknown })}</span>}</dt>
      <dd>{requests.toLocaleString()}</dd>
      <dd title={id && loaded ? money(facts.account - facts.known) : undefined}>
        {id && loaded ? <>{t('cost.other')} {bound(facts.otherPartial)}{briefMoney(facts.account - facts.known)}</>
          : unknown > 0 ? t('cost.perRequestAverage', { cost: briefMoney(total / Math.max(1, requests - unknown)) }) : t('cost.allPriced')}</dd>
    </div>
    <div>
      <dt>{t('cost.tokens')}</dt>
      <dd title={facts.tokens?.toLocaleString()}>{facts.tokens === null ? '—' : briefCount(facts.tokens)}</dd>
      <dd>{t('cost.efficiency', { hit: facts.hit === null ? '—' : percent(facts.hit),
        ms: facts.average === null ? '—' : Math.round(facts.average).toLocaleString() })}</dd>
    </div>
    <div>
      <dt title={current && stamp(current.time)}>{(current || running) && <i className={css.pulse} aria-hidden="true" />}
        {t(current ? 'cost.inFlight' : running ? 'cost.awaiting' : 'cost.minute')}</dt>
      <dd>{rate(current ? current.speed : speed)}</dd>
      <dd>{current ? <>{bound(current.partial && current.cost !== null)}{current.cost === null ? '—' : briefMoney(current.cost)} {t('cost.perMinute')}</>
        : <>{bound(unpriced(minute))}{briefMoney(sum(minute))} · {t('cost.times', { count: minute.length })}</>}</dd>
    </div>
    <div>
      <dt>{t('cost.audit')}</dt>
      <dd title={audit && money(audit.difference)}>{audit ? briefMoney(audit.difference) : '—'}</dd>
      <dd title={audit && t('cost.auditShort', { debits: money(audit.debits), known: money(audit.known) })}>
        {audit ? t('cost.auditShort', { debits: briefMoney(audit.debits), known: briefMoney(audit.known) }) : t('cost.noWallet')}</dd>
    </div>
  </dl>
}

/**
 * Cost of the main conversation, its side questions and its quick questions.
 * @param props - Scope rows and the surface selected in the request table.
 * @returns Toggles that narrow the request table to one surface.
 */
export const CostSources = memo(function CostSources({ rows, selected, select, t }: {
  rows: Charge[]
  selected: SpendOrigin | ''
  select: (origin: SpendOrigin | '') => void
  t: T
}) {
  const total = sum(rows)
  const support = rows.filter(row => auxiliary.includes(row.kind))
  const commands = { main: '', side: '/side', btw: '/btw' }
  return <section className={css.card} data-cost-section="sources" tabIndex={-1} aria-label={t('cost.sources')}>
    <div className={css.head}>
      <h3>{t('cost.sources')}</h3>
      <small title={money(sum(support))}>{t('cost.auxiliary')} {bound(unpriced(support))}{briefMoney(sum(support))} · {t('cost.auxiliaryHint')}</small>
    </div>
    <div className={css.sources}>{origins.map((origin) => {
      const items = rows.filter(row => row.origin === origin)
      const cost = sum(items)
      return <button type="button" key={origin} className={css.tile} aria-pressed={selected === origin}
        onClick={() => { select(selected === origin ? '' : origin) }}>
        <span className={css.row}><span className={css.name}><i style={{ background: paint(originPaint[origin]) }} />{t(`cost.${origin}`)} <small>{commands[origin]}</small></span>
          <small>{t('cost.times', { count: items.length })} · {total ? percent(cost / total) : '—'}</small></span>
        <strong>{bound(unpriced(items))}{money(cost)}</strong>
        <span className={css.track} aria-hidden="true"><span style={{ width: percent(total ? cost / total : 0), background: paint(originPaint[origin]) }} /></span>
      </button>
    })}</div>
  </section>
})

interface TrendProps {
  id: SessionId | undefined
  rows: Charge[]
  all: Charge[]
  /** The selected period. Changing it restores the full curve. */
  period: string
  label: (id: SessionId) => string
  t: T
}

function Curve({ rows, all, id, period, label, t }: TrendProps) {
  const [compare, setCompare] = useState('')
  const [selection, setSelection] = useState<{ period: string; range: RangeWindow }>({ period, range: fullRange })
  const range = selection.period === period ? selection.range : fullRange
  const others = useMemo(() => id ? rank(all.filter(r => r.billingId !== id), row => row.billingId) : [], [all, id])
  const comparison = others.find(item => item.id === compare)
  const visible = comparison ? all.filter(row => row.billingId === id || row.billingId === comparison.id) : rows
  const first = visible[0]?.time ?? 0, span = (visible.at(-1)?.time ?? first) - first
  const at = (position: number) => first + span * position / fullRange.end
  const start = at(range.start), end = at(range.end)
  const points = [{ label: stamp(start), x: start, values: comparison ? [0, 0] : [0] }]
  let own = 0, other = 0
  const stride = Math.ceil(visible.length / 600)
  for (const [i, row] of visible.entries()) {
    if (row.time < start || row.time > end) continue
    if (id && row.billingId !== id) other += row.cost ?? 0
    else own += row.cost ?? 0
    if (i % stride === 0) points.push({ x: row.time, label: stamp(row.time), values: comparison ? [own, other] : [own] })
  }
  points.push({ x: end, label: stamp(end), values: comparison ? [own, other] : [own] })
  const names = [t(id ? 'cost.current' : 'cost.total')]
  if (comparison) names.push(label(comparison.id))
  return <section className={css.card}>
    <CostPlot title={t('cost.cumulative')} points={points} format={money} brief={briefMoney} names={names} mode="step">
      {others.length > 0 && <Select className={css.select} label={t('cost.compare')} value={comparison?.id ?? ''} onChange={setCompare}
        options={[{ value: '', label: t(comparison ? 'cost.noCompare' : 'cost.compare') }, ...others.map(item => ({ value: item.id, label: label(item.id) }))]} />}
    </CostPlot>
    {span > 0 && <CostRange range={range} label={position => stamp(at(position))} t={t}
      change={(next) => { setSelection({ period, range: next }) }} />}
  </section>
}

function Conversations({ rows, label, t, samples, showSession }: Pick<TrendProps, 'rows' | 'label' | 't'> & {
  samples: ReturnType<typeof balances>
  showSession: (id: SessionId) => void
}) {
  const [overlay, toggle] = useState(false)
  const [expanded, expand] = useState(false)
  const ranked = rank(rows, row => row.billingId)
  const top = ranked.slice(0, 5)
  const names = top.map(entry => label(entry.id))
  if (ranked.length > top.length) names.push(t('cost.other'))
  let cursor = 0
  const points = buckets(rows, true).map(({ time, items }) => {
    const next = new Date(time)
    next.setDate(next.getDate() + 1)
    while ((samples[cursor]?.time ?? Infinity) < next.getTime()) cursor++
    const latest = samples[cursor - 1]
    const values = top.map(entry => sum(items.filter(row => row.billingId === entry.id)))
    if (names.length > top.length) values.push(sum(items) - values.reduce((a, b) => a + b, 0))
    return { label: new Date(time).toLocaleDateString(), values, right: latest && latest.time >= time ? latest.value : null }
  })
  const shown = expanded ? ranked : ranked.slice(0, 8)
  return <div className={css.pair}>
    <section className={css.card}>
      <CostPlot names={names} title={t('cost.dailySessions')} points={points} format={money} brief={briefMoney}
        {...overlay && samples.length > 0 ? { right: { name: t('cost.balance'), format: money, brief: briefMoney } } : {}}>
        {samples.length > 0 && <span className={css.toggle}>{t('cost.overlay')}<Switch label={t('cost.overlay')} checked={overlay} onChange={toggle} /></span>}
      </CostPlot>
    </section>
    <section className={css.card} aria-label={t('cost.ranking')}>
      <div className={css.head}>
        <h3>{t('cost.ranking')} <small>{shown.length} / {ranked.length}</small></h3>
        {ranked.length > 8 && <Button size="sm" aria-expanded={expanded} onClick={() => { expand(!expanded) }}>{t(expanded ? 'cost.less' : 'cost.all')}</Button>}
      </div>
      <div className={css.ranking}>{shown.map((entry, i) =>
        <button type="button" key={entry.id} className={css.rank} onClick={() => { showSession(entry.id) }}>
          <span className={css.name}><small>{i + 1}</small><span title={label(entry.id)}>{label(entry.id)}</span></span>
          <span title={money(entry.cost)}>{bound(unpriced(entry.items))}{briefMoney(entry.cost)}</span>
          <span className={css.track} aria-hidden="true">
            <span style={{ width: percent(entry.cost / (ranked[0]?.cost || 1)), background: paint(Math.min(5, i)) }} /></span>
        </button>)}</div>
    </section>
  </div>
}

/**
 * Cumulative cost beside cost by activity.
 * @param props - Scope rows, the account rows for comparison and the balance samples.
 * @returns Two charts, followed by daily and ranked conversation costs for the whole account.
 */
export const CostTrends = memo(function CostTrends({ samples, showSession, ...props }: TrendProps & {
  samples: ReturnType<typeof balances>
  showSession: (id: SessionId) => void
}) {
  const { rows, id, t } = props
  const daily = (rows.at(-1)?.time ?? 0) - (rows[0]?.time ?? 0) > 2 * day
  return <div className={css.stack} data-cost-section="trends" tabIndex={-1} role="group" aria-label={t('cost.jumpTrends')}>
    <div className={css.pair}>
      <Curve {...props} />
      <section className={css.card}>
        <CostPlot title={t(daily ? 'cost.daily' : 'cost.hourly')} format={money} brief={briefMoney}
          names={activities.map(kind => t(activityLabels[kind]))}
          points={buckets(rows, daily).map(({ time, items }) => ({
            label: daily ? new Date(time).toLocaleDateString() : stamp(time),
            values: activities.map(kind => sum(items.filter(row => row.kind === kind))),
          }))} />
      </section>
    </div>
    {!id && <Conversations {...props} samples={samples} showSession={showSession} />}
  </div>
})
