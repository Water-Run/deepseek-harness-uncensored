/** Origin, live, paused and unavailable widgets of the cost panel. @module */
import { memo } from 'react'
import type { ReactElement } from 'react'
import { CostDonut } from './CostArcs.tsx'
import { CostStats, CostWidgetEmpty } from './CostWidgetParts.tsx'
import { ORIGIN_KEYS, type CostWidgetProps } from './cost-widget-props.ts'
import { briefMoney, money, origins } from './cost-report.ts'
import css from './CostWidgets.module.css'

/** Most conversations the unavailable widget lists. */
const LISTED = 20

/** Cost of the main conversation, its side questions and its quick questions. */
export const ByOrigin = memo(function ByOrigin({ index, t }: CostWidgetProps): ReactElement {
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

/** Speed and cost rate of every request in flight. */
export const LiveRate = memo(function LiveRate({ live, t }: CostWidgetProps): ReactElement {
  if (live.length === 0) return <CostWidgetEmpty text={t('cost.noLive')} />
  const speed = live.reduce((total, item) => total + (item.tokensPerSecond ?? 0), 0)
  const perMinute = live.reduce((total, item) => total + (item.costPerMinute ?? 0), 0)
  return <CostStats items={[
    { id: 'speed', label: t('cost.speed'), value: speed.toFixed(1) },
    { id: 'minute', label: t('cost.perMinute'), value: money(perMinute) },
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
export const UnavailableSessions = memo(function UnavailableSessions({ unavailable, label, t }: CostWidgetProps): ReactElement {
  if (unavailable.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <div className={css.widget}>
    <p className={css.count}>{t('cost.partial', { count: unavailable.length })}</p>
    <ul className={css.list}>{unavailable.slice(0, LISTED).map(id => <li key={id}>{label(id)}</li>)}</ul>
  </div>
})
