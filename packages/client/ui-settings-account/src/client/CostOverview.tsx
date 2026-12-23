/** Cumulative estimates, wallet reconciliation, conversation rankings and independent rolling limits. */
import { useEffect, useRef, useState } from 'react'
import type { UseResource } from '@deepseek-ai/dsh-client-resources/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Select, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendSnapshot, SpendWindowPoint } from '@deepseek-ai/dsh-spend-limit/types'
import { CostPlot, paint } from './CostPlot.tsx'
import { type balances, buckets, money, rank, reconcile, sum, type Charge } from './cost-report.ts'
import css from './Costs.module.css'

type T = PropsLocale<'settings.account'>['t']
interface Scope {
  rows: Charge[]
  all: Charge[]
  id: SessionId | undefined
  label: (id: SessionId) => string
  t: T
}
const stamp = (ms: number) => new Date(ms).toLocaleString()
const share = (n: number) => (n * 100).toFixed(1) + '%'

function Curve({ rows, all, id, label, t }: Scope) {
  const [compare, setCompare] = useState('')
  const [bounds, change] = useState<[number, number]>([0, 100])
  const others = id ? rank(all.filter(r => r.billingId !== id), row => row.billingId) : []
  const comparison = others.find(item => item.id === compare)
  const visible = comparison ? all.filter(row => row.billingId === id || row.billingId === comparison.id) : rows
  if (!visible.length) return null
  const first = visible[0]?.time ?? 0, span = (visible.at(-1)?.time ?? first) - first
  const start = first + span * bounds[0] / 100, end = first + span * bounds[1] / 100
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
    {others.length > 0 && <div className={css.compare}><Select label={t('cost.compare')} value={comparison?.id ?? ''}
      options={[{ value: '', label: t('cost.compare') }, ...others.map(item => ({ value: item.id, label: label(item.id) }))]} onChange={setCompare} /></div>}
    <CostPlot title={t('cost.cumulative')} points={points} format={money} names={names} mode="step" />
    {span > 0 && <div className={css.range}>
      <input type="range" aria-label={t('balance.start')} min={0} max={99} value={bounds[0]} aria-valuetext={stamp(start)}
        onChange={(event) => { change([Math.min(event.currentTarget.valueAsNumber, bounds[1] - 1), bounds[1]]) }} />
      <input type="range" aria-label={t('balance.end')} min={1} max={100} value={bounds[1]} aria-valuetext={stamp(end)}
        onChange={(event) => { change([bounds[0], Math.max(event.currentTarget.valueAsNumber, bounds[0] + 1)]) }} />
    </div>}
  </section>
}

function Ranking({ rows, label, t, samples, showSession }: Scope & {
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
  return <>
    <section className={css.card}>
      {samples.length > 0 && <div className={css.row}>{t('balance.curve')}<Switch label={t('balance.curve')} checked={overlay} onChange={toggle} /></div>}
      <CostPlot names={names} title={t('cost.daily')} points={points} format={money}
        {...overlay && samples.length > 0 ? { right: { name: t('balance.title'), format: money } } : {}} />
    </section>
    <section className={css.card}>
      <h3>{t('cost.ranking')}</h3>
      {(expanded ? ranked : ranked.slice(0, 8)).map((entry, i) =>
        <button type="button" key={entry.id} className={css.rank} onClick={() => { showSession(entry.id) }}>
          <span className={css.row}><span>{i + 1}　{label(entry.id)}</span>
            <span>{entry.items.some(r => r.cost === null) && '≥ '}{money(entry.cost)}</span></span>
          <span className={css.track} aria-hidden="true">
            <span style={{ width: share(entry.cost / (ranked[0]?.cost || 1)), background: paint(Math.min(5, i)) }} /></span>
        </button>)}
      {ranked.length > 8 && <Button size="sm" variant="ghost" onClick={() => { expand(!expanded) }}>{t(expanded ? 'cost.less' : 'cost.all')}</Button>}
    </section>
  </>
}

/** @param props - Account history and scope selection. @returns Cost share and CNY reconciliation. */
export function CostOverview(props: Scope & {
  samples: ReturnType<typeof balances>
  showSession: (id: SessionId) => void
}) {
  const { all, rows, samples, id, t } = props
  const known = sum(rows), total = sum(all), ratio = total ? known / total : 0
  const unknown = rows.filter(row => row.cost === null).length
  const otherUnknown = id ? all.filter(row => row.billingId !== id && row.cost === null).length : 0
  const audit = reconcile(all, samples)
  return <>
    {id && <section className={css.card}>
      <div className={css.split}>
        <div
          className={css.ring}
          role="img"
          aria-label={`${t('cost.share')}: ${total ? share(ratio) : '—'}`}
          style={{ background: `conic-gradient(${paint(0)} ${share(ratio)}, var(--dsw-alias-border-l2) 0)` }}
        >
          <span aria-hidden="true">{total ? share(ratio) : '—'}</span>
        </div>
        <div className={css.stack}>
          <h3>{t('cost.share')}</h3>
          <div className={css.row}>{t('cost.current')}<strong>{unknown > 0 && '≥ '}{money(known)}</strong></div>
          <div className={css.row}>{t('cost.other')}<strong>{otherUnknown > 0 && '≥ '}{money(total - known)}</strong></div>
          <div className={css.row}>{t('cost.unpriced')}<strong>{unknown} / {rows.length}</strong></div>
          {unknown > 0 && <div className={css.track} aria-hidden="true"><span style={{ width: share(unknown / rows.length), background: paint(2) }} /></div>}
        </div>
      </div>
    </section>}
    {rows.length > 0 ? <Curve {...props} /> : <div className={css.card}>{t('cost.empty')}</div>}
    {!id && rows.length > 0 && <Ranking {...props} />}
    <section className={css.card}>
      <h3>{t('cost.audit')}</h3>
      {audit ? <>
        <small>{stamp(audit.start)} – {stamp(audit.end)}</small>
        <div className={css.metrics}>{([[t('cost.debits'), audit.debits], [t('cost.total'), audit.known], [t('cost.delta'), audit.difference]] as const)
          .map(([name, value]) => <div key={name}>{name}<strong>{money(value)}</strong></div>)}</div>
        {audit.difference !== 0 && Math.abs(audit.difference) < audit.unit &&
          <small>{t('cost.precision')} · {money(audit.unit)}</small>}
        <small>{t('cost.auditNote')}</small>
      </> : <small>{t('cost.noWallet')}</small>}
    </section>
  </>
}

/** @param props - Live ledger windows and retained histories. @returns Occupancy and the selected window’s recorded history. */
export function CostLimits({ data, t, start, account, useResource }: {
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
  return <section className={css.card}>
    <h3>{t('spending.title')}</h3>
    <div className={css.windows}>{windows.map((window) => {
      const occupancy = (window.spent + window.reserved) / window.limit
      return <button key={window.period} className={css.window} type="button" aria-pressed={selected === window.period}
        onClick={() => { choose(window.period) }}>
        <span className={css.row}>{t(`spending.${window.period}`)}<strong>{window.enabled ? share(occupancy) : t('spending.offShort')}</strong></span>
        <span className={css.track}><span style={{ width: share(Math.min(1, occupancy)) }} /></span>
        <small>{money(Math.round((window.spent + window.reserved) * 1_000_000))} / {money(Math.round(window.limit * 1_000_000))}</small>
      </button>
    })}</div>
    {history && <CostPlot mode="step" title={t(`spending.${selected}`)} format={money} names={[t('cost.rolling')]}
      points={history.map(p => ({ label: stamp(p.time), x: p.time, values: [p.total] }))} />}
    {result.status === 'failed' && <p role="alert">{t('cost.failed')}</p>}
    <small>{t('cost.rollingNote')}</small>
  </section>
}
