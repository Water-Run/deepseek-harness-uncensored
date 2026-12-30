/** Time, intensity and latency widgets of the cost panel. @module */
import { memo, useState } from 'react'
import type { ReactElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { contextOf, hitOf, meanOf, throughputOf, type CostOriginBucket } from './cost-ledger.ts'
import { CostStackedArea } from './CostAreas.tsx'
import { CostHeatmap } from './CostHeatmap.tsx'
import { CostPlot } from './CostPlot.tsx'
import { CostBars, CostWidgetEmpty } from './CostWidgetParts.tsx'
import { bucketLabel, ORIGIN_KEYS, seriesOf, type CostWidgetProps } from './cost-widget-props.ts'
import { briefCount, briefMoney, money, origins, percent } from './cost-report.ts'
import css from './CostWidgets.module.css'

/** Locale keys of the weekdays, Sunday first. */
const WEEKDAY_KEYS = [
  'cost.weekday0', 'cost.weekday1', 'cost.weekday2', 'cost.weekday3',
  'cost.weekday4', 'cost.weekday5', 'cost.weekday6',
] as const

/** Turns one page of the per-turn list shows. */
const PAGE = 8

/** Running cost of every surface over the window. */
export const CumulativeTrend = memo(function CumulativeTrend({ index, t }: CostWidgetProps): ReactElement {
  const span = seriesOf(index)
  const points = index.originCumulative(span.daily)
  if (points.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostStackedArea title={t('cost.widget.cumulative-trend')} hideTitle buckets={points}
    label={point => bucketLabel(point.time, span.daily)}
    series={origins.map((origin, position) => ({
      name: t(ORIGIN_KEYS[origin]),
      value: (point: CostOriginBucket) => point.cost[position] ?? 0,
    }))}
    other={t('cost.rollup')} empty={t('cost.widgetEmpty')} />
})

/** Cost of every weekday and local hour. */
export const WeekdayHeatmap = memo(function WeekdayHeatmap({ index, t }: CostWidgetProps): ReactElement {
  if (index.totals().requests === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const rows = index.weekdays().map((cells, day) => ({
    id: String(day), label: t(WEEKDAY_KEYS[day] ?? WEEKDAY_KEYS[0]), cells,
  }))
  const columns = Array.from({ length: 24 }, (_, hour) => String(hour))
  return <CostHeatmap title={t('cost.widget.cost-heatmap')} hideTitle rows={rows} columns={columns}
    measure={total => total.cost} other={t('cost.rollup')} empty={t('cost.widgetEmpty')} />
})

/** Cost of every local hour of the day. */
export const HourDistribution = memo(function HourDistribution({ index, t }: CostWidgetProps): ReactElement {
  if (index.totals().requests === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostPlot mode="stack" defaultFocus="peak" hideTitle title={t('cost.widget.hour-distribution')} format={money} brief={briefMoney}
    names={[t('cost.cost')]}
    points={index.hours().map((total, hour) => ({ label: String(hour).padStart(2, '0') + ':00', values: [total.cost] }))} />
})

/** Cost of the costliest turns, one page at a time. */
export const PerTurn = memo(function PerTurn({ index, label, t }: CostWidgetProps): ReactElement {
  const groups = index.groups('turn')
  const [page, setPage] = useState(0)
  if (groups.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const pages = Math.max(1, Math.ceil(groups.length / PAGE))
  const active = Math.min(page, pages - 1)
  const rows = groups.slice(active * PAGE, active * PAGE + PAGE).map((group) => {
    const cut = group.id.lastIndexOf('#')
    const turn = group.id.slice(cut + 1)
    return {
      id: group.id,
      label: label(SessionId(group.id.slice(0, cut))) + ' · ' + t('cost.turn') + ' ' + (turn === '' ? '—' : turn),
      value: group.cost,
      text: briefMoney(group.cost) + ' · ' + t('cost.times', { count: group.requests }),
      title: money(group.cost),
    }
  })
  return <div className={css.widget}>
    <CostBars rows={rows} />
    {pages > 1 && <div className={css.pager}>
      <button type="button" disabled={active === 0} onClick={() => { setPage(active - 1) }}>{t('cost.prev')}</button>
      <span>{active + 1} / {pages}</span>
      <button type="button" disabled={active >= pages - 1} onClick={() => { setPage(active + 1) }}>{t('cost.next')}</button>
    </div>}
  </div>
})

/** Decoded tokens per second over the window. */
export const Throughput = memo(function Throughput({ index, t }: CostWidgetProps): ReactElement {
  const span = seriesOf(index)
  if (span.buckets.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostPlot mode="line" hideTitle title={t('cost.widget.throughput')} names={[t('cost.speed')]}
    format={value => value.toFixed(1)}
    points={span.buckets.map(bucket => ({
      label: bucketLabel(bucket.time, span.daily), values: [throughputOf(bucket)],
    }))} />
})

/** Mean first-token latency and mean duration over the window. */
export const Latency = memo(function Latency({ index, t }: CostWidgetProps): ReactElement {
  const span = seriesOf(index)
  if (span.buckets.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostPlot mode="line" hideTitle title={t('cost.widget.latency')}
    names={[t('cost.firstTokenMs'), t('cost.durationMs')]} format={value => String(Math.round(value))}
    points={span.buckets.map(bucket => ({
      label: bucketLabel(bucket.time, span.daily),
      values: [meanOf(bucket.firstTokenMs, bucket.firstTimed), meanOf(bucket.durationMs, bucket.timed)],
    }))} />
})

/** Context size with the cache hit rate on the secondary axis. */
export const CacheHit = memo(function CacheHit({ index, t }: CostWidgetProps): ReactElement {
  const span = seriesOf(index)
  if (span.buckets.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostPlot mode="line" hideTitle title={t('cost.widget.cache-hit')} names={[t('cost.context')]}
    format={value => value.toLocaleString()} brief={briefCount}
    right={{ name: t('cost.hit'), format: percent, maximum: 1 }}
    points={span.buckets.map(bucket => ({
      label: bucketLabel(bucket.time, span.daily), values: [contextOf(bucket)], right: hitOf(bucket),
    }))} />
})
