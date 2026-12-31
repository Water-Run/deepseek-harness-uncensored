/** Activity, distribution and search widgets of the cost panel. @module */
import { memo } from 'react'
import type { ReactElement } from 'react'
import { HISTOGRAM_EDGES } from './cost-ledger.ts'
import { CostPie } from './CostArcs.tsx'
import { CostPlot } from './CostPlot.tsx'
import { CostStats, CostWidgetEmpty } from './CostWidgetParts.tsx'
import { bucketLabel, seriesOf, type CostHistoryProps } from './cost-widget-props.ts'
import { activities, activityLabels, briefMoney, percent } from './cost-report.ts'
import css from './CostWidgets.module.css'

/** Cost of the seven activities. */
export const ByKind = memo(function ByKind({ index, t }: CostHistoryProps): ReactElement {
  const groups = new Map(index.groups('kind').map(group => [group.id, group]))
  const shares = activities.map(kind => ({ id: kind, label: t(activityLabels[kind]), value: groups.get(kind)?.cost ?? 0 }))
  if (shares.every(share => share.value <= 0)) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostPie title={t('cost.widget.by-kind')} hideTitle shares={shares} other={t('cost.rollup')}
    empty={t('cost.widgetEmpty')} />
})

/** How many requests fell into each cost band. */
export const RequestCostHistogram = memo(function RequestCostHistogram({ index, t }: CostHistoryProps): ReactElement {
  const counts = index.histogramCounts()
  if (counts.every(count => count === 0)) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const labels = HISTOGRAM_EDGES.map((edge, position) => position === 0
    ? '< ' + briefMoney(edge)
    : briefMoney(HISTOGRAM_EDGES[position - 1] ?? 0) + ' – ' + briefMoney(edge))
  labels.push('≥ ' + briefMoney(HISTOGRAM_EDGES[HISTOGRAM_EDGES.length - 1] ?? 0))
  return <CostPlot mode="stack" defaultFocus="peak" hideTitle title={t('cost.widget.request-cost-histogram')} names={[t('cost.requests')]}
    format={value => value.toLocaleString()}
    points={counts.map((count, position) => ({ label: labels[position] ?? '', values: [count] }))} />
})

/** Requests without enough evidence to price, and their share of the window. */
export const Unpriced = memo(function Unpriced({ index, t }: CostHistoryProps): ReactElement {
  const totals = index.totals()
  if (totals.requests === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <div className={css.widget}>
    <CostStats items={[
      { id: 'unpriced', label: t('cost.unpriced'), value: totals.unpriced.toLocaleString() },
      { id: 'requests', label: t('cost.requests'), value: totals.requests.toLocaleString() },
    ]} />
    <p className={css.note}>{t('cost.shareOfRequests', { share: percent(totals.unpriced / totals.requests) })}</p>
  </div>
})

/** Native searches over the window. */
export const Searches = memo(function Searches({ index, t }: CostHistoryProps): ReactElement {
  const totals = index.totals()
  const span = seriesOf(index)
  if (totals.requests === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <div className={css.widget}>
    <CostStats items={[{ id: 'searches', label: t('cost.searches'), value: totals.searches.toLocaleString() }]} />
    <CostPlot mode="stack" hideTitle title={t('cost.widget.searches')} names={[t('cost.searches')]}
      format={value => value.toLocaleString()}
      points={span.buckets.map(bucket => ({ label: bucketLabel(bucket.time, span.daily), values: [bucket.searches] }))} />
  </div>
})
