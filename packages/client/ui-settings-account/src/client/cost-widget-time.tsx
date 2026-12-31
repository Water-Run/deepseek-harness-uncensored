/** Time, intensity and latency widgets of the cost panel. @module */
import { memo, useState } from 'react'
import type { ReactElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendOrigin } from '@deepseek-ai/dsh-spend-limit/types'
import { atIndex } from './chart-data.ts'
import { contextOf, hitOf, meanOf, throughputOf, zeroTotals, type CostOriginBucket } from './cost-ledger.ts'
import { CostStackedArea } from './CostAreas.tsx'
import { CostHeatmap } from './CostHeatmap.tsx'
import { CostPlot } from './CostPlot.tsx'
import { CostSegments } from './CostSegments.tsx'
import { CostBars, CostWidgetEmpty } from './CostWidgetParts.tsx'
import { bucketLabel, modelName, ORIGIN_KEYS, PART_KEYS, seriesOf, type CostHistoryProps } from './cost-widget-props.ts'
import { activities, activityLabels, briefCount, briefMoney, components, money, origins, percent } from './cost-report.ts'
import css from './CostWidgets.module.css'

/** Locale keys of the weekdays, Sunday first. */
const WEEKDAY_KEYS = [
  'cost.weekday0', 'cost.weekday1', 'cost.weekday2', 'cost.weekday3',
  'cost.weekday4', 'cost.weekday5', 'cost.weekday6',
] as const

/** Switchable dimensions offered by {@link SessionHeatmap}. */
type HeatmapMode = 'turnPart' | 'modelKind' | 'weekdayHour'

/** Turns one page of the per-turn list shows. */
const PAGE = 8

/** Format one turn's display label, omitting the conversation title for turns belonging to the open session. */
function turnDisplayLabel(
  groupId: string,
  bill: SessionId | undefined,
  label: (id: SessionId) => string,
  turnLabel: string,
): string {
  const cut = groupId.lastIndexOf('#')
  const sid = SessionId(groupId.slice(0, cut))
  const turn = groupId.slice(cut + 1)
  const suffix = `${turnLabel} ${turn === '' ? '—' : turn}`
  return bill !== undefined && sid === bill ? suffix : `${label(sid)} · ${suffix}`
}

/** Build per-request cumulative points when all charges fall inside a single hourly bucket. */
function requestCumulative(rows: readonly NonNullable<CostHistoryProps['rows']>[number][]): CostOriginBucket[] {
  const running: Record<SpendOrigin, number> = { main: 0, side: 0, btw: 0 }
  return rows.map((row) => {
    if (row.cost !== null) running[row.origin] += row.cost
    return { time: row.time, cost: origins.map(origin => running[origin]) }
  })
}

/** Format a request-level timestamp: clock time when all points share one local date, full timestamp otherwise. */
function requestTimeLabel(time: number, sameDay: boolean): string {
  return sameDay
    ? new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : new Date(time).toLocaleString()
}

/** Running cost of every surface over the window. */
export const CumulativeTrend = memo(function CumulativeTrend({ index, rows, t }: CostHistoryProps): ReactElement {
  const span = seriesOf(index)
  const bucketPoints = index.originCumulative(span.daily)
  const useRequests = bucketPoints.length < 2 && rows !== undefined && rows.length > 0
  const points = useRequests ? requestCumulative(rows) : bucketPoints
  if (points.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  let firstTime = 0
  let lastTime = 0
  for (const [position, point] of points.entries()) {
    if (position === 0) firstTime = point.time
    lastTime = point.time
  }
  const sameDay = new Date(firstTime).toDateString() === new Date(lastTime).toDateString()
  return <CostStackedArea title={t('cost.widget.cumulative-trend')} hideTitle buckets={points}
    label={point => useRequests ? requestTimeLabel(point.time, sameDay) : bucketLabel(point.time, span.daily)}
    series={origins.map((origin, position) => ({
      name: t(ORIGIN_KEYS[origin]),
      value: (point: CostOriginBucket) => atIndex(point.cost, position),
    }))}
    other={t('cost.rollup')} empty={t('cost.widgetEmpty')} />
})

/** Switchable session cost heatmap across Turn × Part, Model × Activity, and Weekday × Hour. */
export const SessionHeatmap = memo(function SessionHeatmap({ index, bill, label, t }: CostHistoryProps): ReactElement {
  const [mode, setMode] = useState<HeatmapMode>('weekdayHour')
  if (index.totals().requests === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const modeOptions = [
    { value: 'weekdayHour' as const, label: t('cost.heatmapWeekdayHour') },
    { value: 'turnPart' as const, label: t('cost.heatmapTurnPart') },
    { value: 'modelKind' as const, label: t('cost.heatmapModelKind') },
  ]
  const grid = (() => {
    if (mode === 'turnPart') {
      const turnGroups = index.groups('turn')
      return {
        rows: turnGroups.map(group => ({
          id: group.id,
          label: turnDisplayLabel(group.id, bill, label, t('cost.turn')),
          cells: components.map(part => ({ ...zeroTotals(), cost: group.parts[part] })),
        })),
        columns: components.map(part => t(PART_KEYS[part])),
      }
    }
    if (mode === 'modelKind') {
      const groups = index.groups('modelKind')
      const cells = new Map(groups.map(group => [group.id, group]))
      const models = [...new Set(groups.map(group => group.id.slice(0, group.id.lastIndexOf('|'))))]
      return {
        rows: models.map(model => ({
          id: model,
          label: modelName(model),
          cells: activities.map(kind => cells.get(`${model}|${kind}`) ?? zeroTotals()),
        })),
        columns: activities.map(kind => t(activityLabels[kind])),
      }
    }
    return {
      rows: index.weekdays().map((cells, day) => ({
        id: String(day), label: t(atIndex(WEEKDAY_KEYS, day)), cells,
      })),
      columns: Array.from({ length: 24 }, (_, hour) => String(hour)),
    }
  })()

  return <div className={css.widget}>
    <div className={css.heatmapToolbar}>
      <CostSegments value={mode} options={modeOptions} label={t('cost.heatmapMode')} onChange={setMode} />
    </div>
    <div key={mode} className={css.heatmapStage}>
      <CostHeatmap title={t('cost.widget.cost-heatmap')} hideTitle rows={grid.rows} columns={grid.columns}
        measure={total => total.cost} other={t('cost.rollup')} empty={t('cost.widgetEmpty')} />
    </div>
  </div>
})

/** Cost of every local hour of the day. */
export const HourDistribution = memo(function HourDistribution({ index, t }: CostHistoryProps): ReactElement {
  if (index.totals().requests === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostPlot mode="stack" defaultFocus="peak" hideTitle title={t('cost.widget.hour-distribution')} format={money} brief={briefMoney}
    names={[t('cost.cost')]}
    points={index.hours().map((total, hour) => ({ label: String(hour).padStart(2, '0') + ':00', values: [total.cost] }))} />
})

/** Cost of the costliest turns, one page at a time. */
export const PerTurn = memo(function PerTurn({ index, bill, label, t }: CostHistoryProps): ReactElement {
  const groups = index.groups('turn')
  const [page, setPage] = useState(0)
  if (groups.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const pages = Math.max(1, Math.ceil(groups.length / PAGE))
  const active = Math.min(page, pages - 1)
  const rows = groups.slice(active * PAGE, active * PAGE + PAGE).map((group) => {
    const rowLabel = turnDisplayLabel(group.id, bill, label, t('cost.turn'))
    return {
      id: group.id,
      label: rowLabel,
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
export const Throughput = memo(function Throughput({ index, t }: CostHistoryProps): ReactElement {
  const span = seriesOf(index)
  if (span.buckets.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostPlot mode="line" hideTitle title={t('cost.widget.throughput')} names={[t('cost.speed')]}
    format={value => value.toFixed(1)}
    points={span.buckets.map(bucket => ({
      label: bucketLabel(bucket.time, span.daily), values: [throughputOf(bucket)],
    }))} />
})

/** Mean first-token latency and mean duration over the window. */
export const Latency = memo(function Latency({ index, t }: CostHistoryProps): ReactElement {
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
export const CacheHit = memo(function CacheHit({ index, t }: CostHistoryProps): ReactElement {
  const span = seriesOf(index)
  if (span.buckets.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostPlot mode="line" hideTitle title={t('cost.widget.cache-hit')} names={[t('cost.context')]}
    format={value => value.toLocaleString()} brief={briefCount}
    right={{ name: t('cost.hit'), format: percent, maximum: 1 }}
    points={span.buckets.map(bucket => ({
      label: bucketLabel(bucket.time, span.daily), values: [contextOf(bucket)], right: hitOf(bucket),
    }))} />
})
