/** Balance, quota and in-flight widgets of the cost panel. @module */
import { memo, useEffect, useRef } from 'react'
import type { ReactElement } from 'react'
import { Big } from 'big.js'
import { Select } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SpendPeriod, SpendWindowPoint } from '@deepseek-ai/dsh-spend-limit/types'
import { BalanceHistory } from './BalanceHistory.tsx'
import { CostStackedArea } from './CostAreas.tsx'
import { CostPlot } from './CostPlot.tsx'
import { CostStats, CostWidgetEmpty } from './CostWidgetParts.tsx'
import type { CostWindow } from './cost-ledger.ts'
import type { CostWidgetProps } from './cost-widget-props.ts'
import { briefMoney, money, percent } from './cost-report.ts'
import { formatBalance, formatBalanceDetail, splitSubCent } from './formatBalance.ts'
import css from './CostWidgets.module.css'

/** Rolling-window amounts are yuan; every displayed amount is integer micro-CNY. */
const micro = (value: number): number => Math.round(value * 1_000_000)

/** Locale keys of the rolling windows. */
const PERIOD_KEYS = {
  '15m': 'spending.15m', '1h': 'spending.1h', '5h': 'spending.5h',
  '1d': 'spending.1d', '7d': 'spending.7d', '30d': 'spending.30d',
} as const satisfies Record<SpendPeriod, string>

/** Balance decreases against priced rows, sharing the sidebar's balance curve and currency precision. */
export const BalanceReconcile = memo(function BalanceReconcile({ samples, latestWallet, audit, t }: CostWidgetProps): ReactElement {
  const latestSample = samples.at(-1)
  const displayTotal = latestSample?.exactValue
    ?? (latestWallet !== undefined ? new Big(latestWallet.toppedUp).plus(latestWallet.granted).toString() : undefined)
  const displayToppedUp = latestSample?.toppedUpExact ?? latestWallet?.toppedUp
  const displayGranted = latestSample?.grantedExact ?? latestWallet?.granted
  if (displayTotal === undefined) return <CostWidgetEmpty text={t('cost.noWallet')} />
  const exactTotal = splitSubCent(formatBalanceDetail(displayTotal, '¥'))
  const headline = formatBalance(displayTotal, '¥')
  const subCent = exactTotal.head === headline ? exactTotal.tail : ''
  const showGranted = displayGranted !== undefined && new Big(displayGranted).gt(0)
  const chartSamples = samples.map(sample => ({
    time: sample.time,
    value: Number(sample.exactValue),
    exactValue: sample.exactValue,
  }))
  return <div className={css.widget}>
    <div className={css.balanceSummary}>
      <div className={css.balancePrimary}>
        <span className={css.balanceLabel}>{t('balance.total')}</span>
        <strong className={css.balanceAmount} title={formatBalanceDetail(displayTotal, '¥')}>
          {headline}
          {subCent !== '' && <span className={css.balanceSubCent}>{subCent}</span>}
        </strong>
      </div>
      {showGranted && displayToppedUp !== undefined && (
        <div className={css.balanceBreakdown}>
          <span>{t('bonusBalance')} <b>{formatBalance(displayGranted, '¥')}</b></span>
          <span>{t('balance')} <b>{formatBalance(displayToppedUp, '¥')}</b></span>
        </div>
      )}
    </div>
    {chartSamples.length > 0 && (
      <BalanceHistory
        samples={chartSamples}
        symbol="¥"
        label={t('cost.widget.balance-reconcile')}
        help={t('cost.auditNote')}
        dashHint={t('balance.dashHint')}
        stepIncreases
      />
    )}
    {audit !== undefined ? (
      <div className={css.reconcileFooter}>
        <CostStats items={[
          { id: 'debits', label: t('cost.debits'), value: money(audit.debits) },
          { id: 'known', label: t('cost.total'), value: money(audit.known) },
          { id: 'delta', label: t('cost.delta'), value: money(audit.difference) },
        ]} />
      </div>
    ) : (
      <p className={css.note}>{t('cost.noWallet')}</p>
    )}
  </div>
})

/** Purchased and granted credit over the window's balance observations. */
export const BalanceMix = memo(function BalanceMix({ samples, t }: CostWidgetProps): ReactElement {
  if (samples.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostStackedArea title={t('cost.widget.balance-mix')} hideTitle buckets={samples}
    label={point => new Date(point.time).toLocaleString()}
    series={[
      { name: t('cost.toppedUp'), value: point => point.toppedUp },
      { name: t('cost.granted'), value: point => point.granted },
    ]}
    other={t('cost.rollup')} empty={t('cost.widgetEmpty')} />
})

/** Clip the step chart without including a later debit or losing the occupancy in effect at either handle. */
function visibleHistory(points: SpendWindowPoint[], { from, to }: CostWindow): SpendWindowPoint[] {
  const end = points.at(-1)
  if (from >= to || !end || end.time < from) return []
  const visible = points.filter(point => point.time >= from && point.time < to)
  if (visible[0]?.time !== from) {
    const start = points.findLast(point => point.time < from)
    if (start) visible.unshift({ time: from, total: start.total })
  }
  const last = visible.at(-1)
  if (last && last.time < to - 1 && end.time >= to) visible.push({ time: to - 1, total: last.total })
  return visible
}

/** Occupancy of every rolling window, with the recorded history of the selected one. */
export const QuotaUsage = memo(function QuotaUsage({
  index, snapshot, quota, historyFrom, choosePeriod, useResource, t,
}: CostWidgetProps): ReactElement {
  const windows = snapshot?.windows ?? []
  const selected = quota?.period
  const revision = snapshot === undefined ? 0 : (snapshot.historyRevision ?? 0) + Math.floor(snapshot.updatedAt / 60_000)
  const from = Math.max(0, Math.floor(historyFrom / 60_000) * 60_000)
  const address = selected !== undefined
    ? 'dsh-resource://window-history/' + selected + '?from=' + String(from) + '&rev=' + String(revision)
    : ''
  const result = useResource<'window-history'>(address)
  const retained = useRef<{ period: string; points: SpendWindowPoint[] } | undefined>(undefined)
  useEffect(() => {
    if (result.value !== undefined && selected !== undefined) retained.current = { period: selected, points: result.value }
  }, [result.value, selected])
  if (selected === undefined) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const points = result.value ?? (retained.current?.period === selected ? retained.current.points : undefined)
  const history = points && visibleHistory(points, index.window)
  return <div className={css.widget}>
    <div className={css.tiles}>
      {windows.map((window) => {
        const used = window.spent + window.reserved
        const occupancy = window.limit > 0 ? used / window.limit : 0
        return <button key={window.period} type="button" className={css.tile} aria-pressed={selected === window.period}
          title={money(micro(used)) + ' / ' + money(micro(window.limit))} onClick={() => { choosePeriod(window.period) }}>
          <span className={css.tileHead}>{t(PERIOD_KEYS[window.period])}<strong>{window.enabled ? percent(occupancy) : t('spending.offShort')}</strong></span>
          <span className={css.track} aria-hidden="true"><span style={{ width: percent(Math.min(1, occupancy)) }} /></span>
        </button>
      })}
    </div>
    {history === undefined
      ? <CostWidgetEmpty text={result.status === 'failed' ? t('cost.failed') : t('cost.loading')} />
      : history.length === 0 ? <CostWidgetEmpty text={t('cost.widgetEmpty')} />
        : <CostPlot mode="step" hideTitle title={t('cost.widget.quota-usage')} format={money} brief={briefMoney}
          names={[t('cost.rolling')]}
          points={history.map(point => ({ label: new Date(point.time).toLocaleString(), x: point.time, values: [point.total] }))} />}
  </div>
})

/** Rolling windows overlap. The selected window's estimate already includes its uncertain charges. */
export const ReservedSettled = memo(function ReservedSettled({ snapshot, quota, choosePeriod, t }: CostWidgetProps): ReactElement {
  if (!quota || !snapshot) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <div className={css.widget}>
    <Select label={t('cost.widget.reserved-settled')} value={quota.period} onChange={choosePeriod}
      options={snapshot.windows.map(({ period }) => ({ value: period, label: t(PERIOD_KEYS[period]) }))} />
    <CostStats items={[
      { id: 'spent', label: t('spending.spent'), value: money(micro(quota.spent)) },
      { id: 'uncertain', label: t('spending.unknown'), value: money(micro(quota.uncertain)) },
      { id: 'reserved', label: t('spending.reserved'), value: money(micro(quota.reserved)) },
    ]} />
  </div>
})
