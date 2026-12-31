/** Every cost widget body, keyed by the id the layout stores. @module */
import { createContext, useContext } from 'react'
import type { ComponentType, ReactElement, ReactNode } from 'react'
import type { CostWidgetProps } from './cost-widget-props.ts'
import { isCostWidgetId, type CostWidgetId } from './cost-widgets.ts'
import { BalanceMix, BalanceReconcile, QuotaUsage, ReservedSettled } from './cost-widget-balance.tsx'
import { ByModel, ByPart, ContextMix, ModelKindMatrix, Ranking, UnitPrice } from './cost-widget-models.tsx'
import { CacheHit, CumulativeTrend, HourDistribution, Latency, PerTurn, SessionHeatmap, Throughput } from './cost-widget-time.tsx'
import { ByOrigin, LiveRate, PausedSessions, SessionOverview, UnavailableSessions } from './cost-widget-sessions.tsx'
import { ByKind, RequestCostHistogram, Searches, Unpriced } from './cost-widget-mix.tsx'

/** Every widget body this client renders. */
const WIDGETS: Record<CostWidgetId, ComponentType<CostWidgetProps>> = {
  'session-overview': SessionOverview,
  'balance-reconcile': BalanceReconcile,
  'balance-mix': BalanceMix,
  'quota-usage': QuotaUsage,
  'reserved-settled': ReservedSettled,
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
  'live-rate': LiveRate,
  'paused-sessions': PausedSessions,
  'unavailable-sessions': UnavailableSessions,
  'by-kind': ByKind,
  'request-cost-histogram': RequestCostHistogram,
  'unpriced': Unpriced,
  'searches': Searches,
}

/** What every widget body below one grid reads, shared so the grid's frames keep their memoization. */
const WidgetContext = createContext<CostWidgetProps | null>(null)

/**
 * Bind every widget body below one grid to the same shared reads.
 * @param props - The shared reads and the grid they surround.
 * @returns The grid with its widget bodies bound to those reads.
 */
export function CostWidgetScope({ value, children }: { value: CostWidgetProps; children: ReactNode }): ReactElement {
  return <WidgetContext.Provider value={value}>{children}</WidgetContext.Provider>
}

/**
 * Render one placed widget's body.
 * @param props - The widget's id.
 * @returns The widget's body, or nothing for an id this client does not render or no bound scope.
 */
export function CostWidget({ id }: { id: string }): ReactElement | null {
  const value = useContext(WidgetContext)
  const Widget = isCostWidgetId(id) ? WIDGETS[id] : undefined
  if (value === null || Widget === undefined) return null
  return <Widget {...value} />
}
