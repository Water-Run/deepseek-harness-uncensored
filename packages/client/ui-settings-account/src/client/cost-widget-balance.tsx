/** Balance, quota and in-flight widgets of the cost panel. @module */
import { memo, useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import type { SpendPeriod, SpendWindowPoint } from '@deepseek-ai/dsh-spend-limit/types'
import { CostStackedArea } from './CostAreas.tsx'
import { CostPlot } from './CostPlot.tsx'
import { CostStats, CostWidgetEmpty } from './CostWidgetParts.tsx'
import type { CostWidgetProps } from './cost-widget-props.ts'
import { balanceParts, briefMoney, money, percent } from './cost-report.ts'
import css from './CostWidgets.module.css'

/** Rolling-window amounts are yuan; every displayed amount is integer micro-CNY. */
const micro = (value: number): number => Math.round(value * 1_000_000)

/** Locale keys of the rolling windows. */
const PERIOD_KEYS = {
  '15m': 'spending.15m', '1h': 'spending.1h', '5h': 'spending.5h',
  '1d': 'spending.1d', '7d': 'spending.7d', '30d': 'spending.30d',
} as const satisfies Record<SpendPeriod, string>

/** Balance decreases against priced rows, with the observed balance over the window. */
export const BalanceReconcile = memo(function BalanceReconcile({ samples, audit, t }: CostWidgetProps): ReactElement {
  if (audit === undefined || samples.length < 2) return <CostWidgetEmpty text={t('cost.noWallet')} />
  return <div className={css.widget}>
    <CostPlot mode="step" hideTitle title={t('cost.widget.balance-reconcile')} format={money} brief={briefMoney}
      names={[t('cost.balance')]}
      points={samples.map(sample => ({ label: new Date(sample.time).toLocaleString(), x: sample.time, values: [sample.value] }))} />
    <CostStats items={[
      { id: 'debits', label: t('cost.debits'), value: money(audit.debits) },
      { id: 'known', label: t('cost.total'), value: money(audit.known) },
      { id: 'delta', label: t('cost.delta'), value: money(audit.difference) },
    ]} />
  </div>
})

/** Purchased and granted credit over the window's balance observations. */
export const BalanceMix = memo(function BalanceMix({ index, wallet, t }: CostWidgetProps): ReactElement {
  const points = balanceParts(wallet, index.window.from)
  if (points.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostStackedArea title={t('cost.widget.balance-mix')} hideTitle buckets={points}
    label={point => new Date(point.time).toLocaleString()}
    series={[
      { name: t('cost.toppedUp'), value: point => point.toppedUp },
      { name: t('cost.granted'), value: point => point.granted },
    ]}
    other={t('cost.rollup')} empty={t('cost.widgetEmpty')} />
})

/** Occupancy of every rolling window, with the recorded history of the selected one. */
export const QuotaUsage = memo(function QuotaUsage({ index, snapshot, useResource, t }: CostWidgetProps): ReactElement {
  const windows = snapshot?.windows ?? []
  const [period, choose] = useState<SpendPeriod>('1d')
  const selected = windows.find(entry => entry.period === period)?.period ?? windows[0]?.period ?? period
  const revision = snapshot === undefined ? 0 : (snapshot.historyRevision ?? 0) + Math.floor(snapshot.updatedAt / 60_000)
  const from = Math.max(0, Math.floor(index.window.from / 60_000) * 60_000)
  const address = windows.length > 0
    ? 'dsh-resource://window-history/' + selected + '?from=' + String(from) + '&rev=' + String(revision)
    : ''
  const result = useResource<'window-history'>(address)
  const retained = useRef<{ period: string; points: SpendWindowPoint[] } | undefined>(undefined)
  useEffect(() => {
    if (result.value !== undefined) retained.current = { period: selected, points: result.value }
  }, [result.value, selected])
  if (windows.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const history = result.value ?? (retained.current?.period === selected ? retained.current.points : undefined)
  return <div className={css.widget}>
    <div className={css.tiles}>
      {windows.map((window) => {
        const used = window.spent + window.reserved
        const occupancy = window.limit > 0 ? used / window.limit : 0
        return <button key={window.period} type="button" className={css.tile} aria-pressed={selected === window.period}
          title={money(micro(used)) + ' / ' + money(micro(window.limit))} onClick={() => { choose(window.period) }}>
          <span className={css.tileHead}>{t(PERIOD_KEYS[window.period])}<strong>{window.enabled ? percent(occupancy) : t('spending.offShort')}</strong></span>
          <span className={css.track} aria-hidden="true"><span style={{ width: percent(Math.min(1, occupancy)) }} /></span>
        </button>
      })}
    </div>
    {history === undefined
      ? <CostWidgetEmpty text={result.status === 'failed' ? t('cost.failed') : t('cost.loading')} />
      : <CostPlot mode="step" hideTitle title={t('cost.widget.quota-usage')} format={money} brief={briefMoney}
        names={[t('cost.rolling')]}
        points={history.map(point => ({ label: new Date(point.time).toLocaleString(), x: point.time, values: [point.total] }))} />}
  </div>
})

/** Settled, in-flight and uncertain amounts across every rolling window. */
export const ReservedSettled = memo(function ReservedSettled({ snapshot, t }: CostWidgetProps): ReactElement {
  const windows = snapshot?.windows ?? []
  if (windows.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const settled = windows.reduce((total, window) => total + window.spent, 0)
  const reserved = windows.reduce((total, window) => total + window.reserved, 0)
  const uncertain = windows.reduce((total, window) => total + window.uncertain, 0)
  return <CostStats items={[
    { id: 'settled', label: t('spending.spent'), value: money(micro(settled)) },
    { id: 'reserved', label: t('spending.reserved'), value: money(micro(reserved)) },
    { id: 'uncertain', label: t('cost.uncertain'), value: money(micro(uncertain)) },
  ]} />
})
