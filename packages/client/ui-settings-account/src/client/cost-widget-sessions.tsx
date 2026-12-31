/** Origin, session overview, live, paused and unavailable widgets of the cost panel. @module */
import { memo } from 'react'
import type { ReactElement } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { contextOf, hitOf, meanOf, tokensOf } from './cost-ledger.ts'
import { CostDonut } from './CostArcs.tsx'
import { CostStats, CostWidgetEmpty } from './CostWidgetParts.tsx'
import { ORIGIN_KEYS, type CostHistoryProps, type CostWidgetProps } from './cost-widget-props.ts'
import { briefCount, briefMoney, money, origins, percent } from './cost-report.ts'
import css from './CostWidgets.module.css'

/** Most conversations the unavailable widget lists. */
const LISTED = 20

const ORIGIN_COLORS: Readonly<Record<typeof origins[number], string>> = {
  main: 'var(--cost-0)',
  side: 'var(--cost-1)',
  btw: 'var(--cost-2)',
}

const formatDuration = (ms: number, unitMs: string): string => ms < 1_000
  ? `${String(Math.round(ms))} ${unitMs}`
  : `${(ms / 1_000).toFixed(1)}s`

/** Session-focused KPI summary: total spend, request count, token total, cache hit rate, and mean latency. */
export const SessionOverview = memo(function SessionOverview({ index, t }: CostHistoryProps): ReactElement {
  const totals = index.totals()
  if (totals.requests === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const priced = totals.requests - totals.unpriced
  const turns = index.groups('turn').length
  const tokens = tokensOf(totals)
  const context = contextOf(totals)
  const hit = hitOf(totals)
  const avgDuration = meanOf(totals.durationMs, totals.timed)
  const avgTtft = meanOf(totals.firstTokenMs, totals.firstTimed)
  const originMap = new Map(index.groups('origin').map(group => [group.id, group.cost]))
  const activeOrigins = origins
    .map(origin => ({ origin, cost: originMap.get(origin) ?? 0 }))
    .filter(entry => entry.cost > 0)
  const costText = `${totals.unpriced > 0 ? '≥ ' : ''}${briefMoney(totals.cost)}`
  const costDetail = priced > 0
    ? `${money(totals.cost)} · ${t('cost.perRequestAverage', { cost: money(Math.round(totals.cost / priced)) })}`
    : t('cost.unpriced')
  const requestsSub = totals.unpriced > 0
    ? t('cost.unpricedCount', { count: totals.unpriced })
    : t('cost.turnsCount', { count: turns })
  const requestsDetail = `${t('cost.turnsCount', { count: turns })} · ${
    totals.unpriced > 0 ? t('cost.unpricedCount', { count: totals.unpriced }) : t('cost.allPriced')
  }`
  const tokensDetail = [
    `${t('cost.input')} ${totals.input.toLocaleString()}`,
    `${t('cost.cacheRead')} ${totals.cacheRead.toLocaleString()}`,
    `${t('cost.cacheWrite')} ${totals.cacheWrite.toLocaleString()}`,
    `${t('cost.output')} ${totals.output.toLocaleString()}`,
  ].join(' · ')
  const hitDetail = `${t('cost.cacheRead')} ${totals.cacheRead.toLocaleString()} / ${t('cost.context')} ${context.toLocaleString()}`
  const durationText = avgDuration === null ? '—' : formatDuration(avgDuration, t('cost.unitMs'))
  const ttftSub = avgTtft === null ? undefined : t('cost.ttftShort', { ms: formatDuration(avgTtft, t('cost.unitMs')) })
  const durationDetail = avgDuration === null
    ? t('cost.widgetEmpty')
    : `${t('cost.avgDuration')} ${durationText}${ttftSub === undefined ? '' : ` · ${ttftSub}`}`

  return <div className={css.widget}>
    <div className={css.overviewHero}>
      <div className={css.overviewPrimary}>
        <span className={css.balanceLabel}>{t('cost.current')}</span>
        <Tooltip label={costDetail} side="top" delayMs={150} portal>
          <strong className={css.balanceAmount} title={costDetail}>{costText}</strong>
        </Tooltip>
      </div>
      {activeOrigins.length > 1 && (
        <div className={css.overviewOrigins}>
          {activeOrigins.map(({ origin, cost }) => (
            <Tooltip key={origin} label={`${t(ORIGIN_KEYS[origin])} · ${money(cost)}`} side="top" delayMs={150} portal>
              <span className={css.overviewOriginItem} title={`${t(ORIGIN_KEYS[origin])} ${money(cost)}`}>
                <i style={{ background: ORIGIN_COLORS[origin] }} aria-hidden="true" />
                <span>{t(ORIGIN_KEYS[origin])}</span>
                <b>{briefMoney(cost)}</b>
              </span>
            </Tooltip>
          ))}
        </div>
      )}
    </div>
    <dl className={css.overviewGrid}>
      <Tooltip label={requestsDetail} side="top" delayMs={150} portal>
        <div className={css.overviewCell} title={requestsDetail}>
          <dt>{t('cost.requests')}</dt>
          <dd>{t('cost.times', { count: totals.requests })}</dd>
          <span className={css.overviewSub}>{requestsSub}</span>
        </div>
      </Tooltip>
      <Tooltip label={tokensDetail} side="top" delayMs={150} portal>
        <div className={css.overviewCell} title={tokensDetail}>
          <dt>{t('cost.tokens')}</dt>
          <dd>{tokens > 0 ? briefCount(tokens) : '—'}</dd>
          <span className={css.overviewSub}>{`${t('cost.output')} ${briefCount(totals.output)}`}</span>
        </div>
      </Tooltip>
      <Tooltip label={hitDetail} side="top" delayMs={150} portal>
        <div className={css.overviewCell} title={hitDetail}>
          <dt>{t('cost.hit')}</dt>
          <dd>{hit === null ? '—' : percent(hit)}</dd>
          <span className={css.overviewSub}>{`${t('cost.cacheRead')} ${briefCount(totals.cacheRead)}`}</span>
        </div>
      </Tooltip>
      <Tooltip label={durationDetail} side="top" delayMs={150} portal>
        <div className={css.overviewCell} title={durationDetail}>
          <dt>{t('cost.avgDuration')}</dt>
          <dd>{durationText}</dd>
          {ttftSub !== undefined && <span className={css.overviewSub}>{ttftSub}</span>}
        </div>
      </Tooltip>
    </dl>
  </div>
})

/** Cost of the main conversation, its side questions and its quick questions. */
export const ByOrigin = memo(function ByOrigin({ index, t }: CostHistoryProps): ReactElement {
  const groups = new Map(index.groups('origin').map(group => [group.id, group]))
  const cost = (origin: string): number => groups.get(origin)?.cost ?? 0
  const shares = origins.map(origin => ({ id: origin, label: t(ORIGIN_KEYS[origin]), value: cost(origin) }))
  if (shares.every(share => share.value <= 0)) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <div className={css.widget}>
    <CostDonut title={t('cost.widget.by-origin')} hideTitle shares={shares} other={t('cost.rollup')}
      empty={t('cost.widgetEmpty')} />
    <CostStats items={origins.map(origin => ({
      id: origin, label: t(ORIGIN_KEYS[origin]), value: briefMoney(cost(origin)), title: money(cost(origin)),
    }))} />
  </div>
})

function liveTotal(live: CostWidgetProps['live'], key: 'tokensPerSecond' | 'costPerMinute', format: (value: number) => string): string {
  let total = 0
  let measured = 0
  for (const reading of live) {
    const value = reading[key]
    if (value === null) continue
    measured++
    total += value
  }
  if (measured === 0) return '—'
  return (measured < live.length ? '≥ ' : '') + format(total)
}

/** Missing rates leave a lower bound, or a dash if no rate is available. */
export const LiveRate = memo(function LiveRate({ live, t }: CostWidgetProps): ReactElement {
  if (live.length === 0) return <CostWidgetEmpty text={t('cost.noLive')} />
  return <CostStats items={[
    { id: 'speed', label: t('cost.speed'), value: liveTotal(live, 'tokensPerSecond', value => value.toFixed(1)) },
    { id: 'minute', label: t('cost.perMinute'), value: liveTotal(live, 'costPerMinute', money) },
    { id: 'requests', label: t('cost.requests'), value: String(live.length) },
  ]} />
})

/** Conversations waiting on a limit or left blocked by a dead process. */
export const PausedSessions = memo(function PausedSessions({ snapshot, label, showSession, t }: CostWidgetProps): ReactElement {
  const paused = snapshot?.pausedSessions ?? []
  if (paused.length === 0) return <CostWidgetEmpty text={t('cost.noPaused')} />
  return <ul className={css.list}>
    {paused.map(entry => <li key={entry.sessionId}>
      <button type="button" onClick={() => { showSession(entry.sessionId) }}>{label(entry.sessionId)}</button>
      <span className={css.state}>{t(entry.state === 'blocked' ? 'cost.stateBlocked' : 'cost.stateWaiting')}</span>
      {entry.requiresManualResume === true && <span className={css.state}>{t('cost.manualResume')}</span>}
      {typeof entry.resumeAt === 'number' && <span className={css.state}>
        {t('cost.resumeAt')} {new Date(entry.resumeAt).toLocaleString()}
      </span>}
    </li>)}
  </ul>
})

/** Conversations whose ledger could not be read. */
export const UnavailableSessions = memo(function UnavailableSessions({ unavailable, label, t }: CostHistoryProps): ReactElement {
  if (unavailable.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <div className={css.widget}>
    <p className={css.count}>{t('cost.partial', { count: unavailable.length })}</p>
    <ul className={css.list}>{unavailable.slice(0, LISTED).map(id => <li key={id}>{label(id)}</li>)}</ul>
  </div>
})
