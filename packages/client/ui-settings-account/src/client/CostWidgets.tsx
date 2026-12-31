/** Every cost widget body, keyed by the id the layout stores. @module */
import { createContext, useContext, useMemo } from 'react'
import type { ComponentType, ReactElement, ReactNode } from 'react'
import type { CostHistoryProps, CostWidgetProps } from './cost-widget-props.ts'
import { isCostWidgetId, type CostWidgetId } from './cost-widgets.ts'
import { BalanceMix, BalanceReconcile, QuotaUsage, ReservedSettled } from './cost-widget-balance.tsx'
import { ByModel, ByPart, ContextMix, ModelKindMatrix, Ranking, UnitPrice } from './cost-widget-models.tsx'
import { CacheHit, CumulativeTrend, HourDistribution, Latency, PerTurn, SessionHeatmap, Throughput } from './cost-widget-time.tsx'
import { ByOrigin, LiveRate, PausedSessions, SessionOverview, UnavailableSessions } from './cost-widget-sessions.tsx'
import { ByKind, RequestCostHistogram, Searches, Unpriced } from './cost-widget-mix.tsx'

/** Widgets that show live readings or account state, which change with every Host frame. */
type AccountWidgetId = 'balance-reconcile' | 'balance-mix' | 'quota-usage' | 'reserved-settled' | 'live-rate' | 'paused-sessions'

const ACCOUNT_WIDGETS: Record<AccountWidgetId, ComponentType<CostWidgetProps>> = {
  'balance-reconcile': BalanceReconcile,
  'balance-mix': BalanceMix,
  'quota-usage': QuotaUsage,
  'reserved-settled': ReservedSettled,
  'live-rate': LiveRate,
  'paused-sessions': PausedSessions,
}

const HISTORY_WIDGETS: Record<Exclude<CostWidgetId, AccountWidgetId>, ComponentType<CostHistoryProps>> = {
  'session-overview': SessionOverview,
  'by-model': ByModel,
  'by-part': ByPart,
  'unit-price': UnitPrice,
  'model-kind-matrix': ModelKindMatrix,
  'ranking': Ranking,
  'context-mix': ContextMix,
  'cumulative-trend': CumulativeTrend,
  'cost-heatmap': SessionHeatmap,
  'hour-distribution': HourDistribution,
  'per-turn': PerTurn,
  'throughput': Throughput,
  'latency': Latency,
  'cache-hit': CacheHit,
  'by-origin': ByOrigin,
  'unavailable-sessions': UnavailableSessions,
  'by-kind': ByKind,
  'request-cost-histogram': RequestCostHistogram,
  'unpriced': Unpriced,
  'searches': Searches,
}

/** Settled rows, shared apart from the live readings so a Host frame without new rows redraws no history chart. */
const HistoryContext = createContext<CostHistoryProps | null>(null)
const AccountContext = createContext<CostWidgetProps | null>(null)

/**
 * Bind every widget body below one grid to the same shared reads.
 * @param props - The shared reads and the grid they surround.
 * @returns The grid with its widget bodies bound to those reads.
 */
export function CostWidgetScope({ value, children }: { value: CostWidgetProps; children: ReactNode }): ReactElement {
  const { index, rows, unavailable, bill, label, t } = value
  const history = useMemo(() => ({ index, rows, unavailable, bill, label, t }), [index, rows, unavailable, bill, label, t])
  return <HistoryContext.Provider value={history}>
    <AccountContext.Provider value={value}>{children}</AccountContext.Provider>
  </HistoryContext.Provider>
}

function isAccountWidget(id: CostWidgetId): id is AccountWidgetId {
  return Object.hasOwn(ACCOUNT_WIDGETS, id)
}

function AccountWidget({ id }: { id: AccountWidgetId }): ReactElement | null {
  const value = useContext(AccountContext)
  const Widget = ACCOUNT_WIDGETS[id]
  return value === null ? null : <Widget {...value} />
}

function HistoryWidget({ id }: { id: Exclude<CostWidgetId, AccountWidgetId> }): ReactElement | null {
  const value = useContext(HistoryContext)
  const Widget = HISTORY_WIDGETS[id]
  return value === null ? null : <Widget {...value} />
}

/**
 * Render one placed widget's body.
 * @param props - The widget's id.
 * @returns The widget's body, or nothing for an id this client does not render or no bound scope.
 */
export function CostWidget({ id }: { id: string }): ReactElement | null {
  if (!isCostWidgetId(id)) return null
  return isAccountWidget(id) ? <AccountWidget id={id} /> : <HistoryWidget id={id} />
}
