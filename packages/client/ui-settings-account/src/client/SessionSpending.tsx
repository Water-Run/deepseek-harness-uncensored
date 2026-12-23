/** Session cost and active-window readings in the conversation footer. */
import { useEffect, useRef, useState } from 'react'
import { Button, StatPopover } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionSpendUsage, SpendWindow } from '@deepseek-ai/dsh-spend-limit/types'
import type {} from '@deepseek-ai/dsh-token-meter/client'
import type { SpendingInjected } from './SpendingView.tsx'
import { BalanceHistory } from './BalanceHistory.tsx'
import { ExpenseIcon, LimitIcon } from './BudgetIcons.tsx'
import css from './SessionSpending.module.css'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface ResourceProtocolMap { 'session-cost': SessionSpendUsage }
}

const amount = (value: number): string => `￥${value.toFixed(value > 0 && value < 0.01 ? 6 : 2)}`
const occupancy = (window: SpendWindow): number => (window.spent + window.reserved) / window.limit * 100

/**
 * @param props - Current Session, cost resource and global limit snapshot.
 * @returns Two expandable footer readings. An embedded occurrence shows them
 * only when its owner asks for the full footer, as the side panel does.
 */
export function SessionSpending(props: PropsRuntime<'conversation.composer.dock'> & InjectFace<SpendingInjected> & PropsLocale<'settings.account'>) {
  // A side conversation shares its parent's bill, which that conversation's own
  // footer already reports; the composer of a side conversation shows no reading.
  return props.occurrence === 'embedded' ? null : <MainSessionSpending {...props} />
}

function MainSessionSpending({ sessionId, occurrence, useSession, useSessions, useProjection, useResource, useSpending, t }:
PropsRuntime<'conversation.composer.dock'> & InjectFace<SpendingInjected> & PropsLocale<'settings.account'>) {
  const blank = useSession(value => value.blank)
  const recorded = useProjection('sessionSpendRevision')
  const usage = useProjection('tokenUsage')
  const running = useSession(value => value.running)
  const [revision, refresh] = useState(0)
  // A side conversation is billed to the conversation it was opened from: the
  // footer reports the parent's total instead of opening a second bill.
  const parentId = useSessions((list) => {
    const entry = list.byId[sessionId]
    return entry?.origin === 'side' || entry?.projectionValues?.sessionListMetadata?.side !== undefined ? entry.parentId : undefined
  })
  const billingId = parentId ?? sessionId
  // Earlier Hosts publish only the token meter and turn state.
  const costRevision = recorded ?? [
    usage?.uncachedInputTokens, usage?.outputTokens, usage?.cacheReadTokens, usage?.cacheWriteTokens, running,
  ].join('-')
  const sideRevision = useSessions(list => list.ids.flatMap((id) => {
    const side = list.byId[id]
    const isSide = side?.origin === 'side' || side?.projectionValues?.sessionListMetadata?.side !== undefined
    if (side?.parentId !== billingId || !isSide) return []
    return [`${id}:${side.projectionValues?.sessionSpendRevision ?? side.updatedAt}`]
  }).sort().join(','))
  const result = useResource<'session-cost'>(blank && parentId === undefined ? '' : `dsh-resource://session-cost/${encodeURIComponent(billingId)}?v=${costRevision}-${revision}&side=${encodeURIComponent(sideRevision)}`)
  const limitState = useSpending(value => value)
  // The address carries the revision, so every billing change opens a new
  // resource whose first frame has not arrived yet. Keep the last published
  // amount for this Session instead of dropping back to a placeholder, which
  // made the footer flash on each refresh.
  const retained = useRef<{ sessionId: typeof billingId; cost: SessionSpendUsage } | undefined>(undefined)
  useEffect(() => {
    if (result.value !== undefined) retained.current = { sessionId: billingId, cost: result.value }
  }, [billingId, result.value])
  const limits = limitState.data
  if (blank && parentId === undefined) return null
  const cost = result.value ?? (retained.current?.sessionId === billingId ? retained.current.cost : undefined)
  const partial = cost !== undefined && cost.unpricedRequests > 0
  const label = cost === undefined ? '—' : (partial ? '≥ ' : '') + amount(cost.total)
  const activeWindows = limits?.windows.filter(window => window.enabled) ?? []
  const enabled = activeWindows.length > 0
  const paused = enabled && (limits?.paused === true || limits?.pausedSessions.some(value => value.state === 'blocked') === true)
  const nearest = activeWindows.reduce<SpendWindow | undefined>((best, window) =>
    best === undefined || occupancy(window) > occupancy(best) ? window : best, undefined)
  const percent = nearest === undefined ? 0 : occupancy(nearest)
  const shownPercent = percent < 100 ? Math.min(99, Math.round(percent)) : Math.round(percent)
  const nearestLabel = nearest === undefined ? '—' : `${nearest.period} ${shownPercent}%`
  return <div className={css.pills} data-composer-budget>
    <StatPopover title={t('spending.sessionCost')} label={label} icon={<ExpenseIcon />} onOpen={() => { refresh(value => value + 1) }}>
      {cost === undefined ? <p className={css.hint}>{t(result.status === 'failed' ? 'spending.sessionFailed' : 'spending.loading')}</p> : <>
        <div className={css.total}>{label}</div>
        <BalanceHistory samples={cost.points.map(point => ({ time: point.time, value: point.total }))} symbol="¥"
          label={t('spending.sessionCurve')} help={t('balance.historyHelp')} formatValue={amount} />
        <p className={css.hint}>{t('spending.sessionRequests', { count: cost.requests })}</p>
        {partial && <p className={css.hint}>{t('spending.sessionPartial', { count: cost.unpricedRequests })}</p>}
      </>}
      {result.status === 'failed' && <Button size="sm" onClick={() => { refresh(value => value + 1) }}>{t('spending.retry')}</Button>}
      <p className={css.hint}>{t('spending.sessionHint')}</p>
    </StatPopover>
    {/* A side conversation reports the bill it shares with its parent, not the
        quota state: the limit belongs to the conversation the user opened. */}
    {occurrence === 'embedded' ? null : <StatPopover title={t('spending.title')} label={limitState.failed || limits === undefined ? '—'
      : enabled ? nearestLabel : t('spending.offShort')} icon={<LimitIcon className={paused ? css.paused : undefined} />}>
      <p className={css.hint}>{t(limitState.failed || limits === undefined ? 'spending.failed' : paused ? 'spending.paused' : enabled ? 'spending.active' : 'spending.off')}</p>
      {activeWindows.map((window) => {
        const percent = occupancy(window)
        return <div className={css.window} key={window.period}>
          <div className={css.row}><span>{t(`spending.${window.period}`)}</span><span>{percent.toFixed(1)}% · {amount(window.spent + window.reserved)} / {amount(window.limit)}</span></div>
          <div className={css.track} role="progressbar" aria-label={t(`spending.${window.period}`)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, percent)}>
            <span style={{ width: `${Math.min(100, percent)}%` }} data-full={percent >= 100} />
          </div>
        </div>
      })}
      <p className={css.hint}>{t('spending.footerHint')}</p>
    </StatPopover>}
  </div>
}
