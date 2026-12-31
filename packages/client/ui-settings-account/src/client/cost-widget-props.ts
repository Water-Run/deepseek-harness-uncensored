/** What every cost widget body reads: the shared aggregation index, the ledger frame and the balance observations. @module */
import type { BalanceWallet } from '@deepseek-ai/dsh-balance/types'
import type { UseResource } from '@deepseek-ai/dsh-client-resources/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendLive, SpendPeriod, SpendSnapshot, SpendWindow } from '@deepseek-ai/dsh-spend-limit/types'
import type { CostBucket, CostIndex } from './cost-ledger.ts'
import type { balances, Charge, reconcile } from './cost-report.ts'

/** Locale-bound translate function of the account namespace. */
export type CostTranslate = PropsLocale<'settings.account'>['t']

/** CNY balance observations inside the window, oldest first. */
export type CostBalancePoints = ReturnType<typeof balances>

/** Reconciliation of the window's balance decreases against its priced rows. */
export type CostAudit = ReturnType<typeof reconcile>

/** What widgets drawn from settled rows read. These props keep their identity until a row or a name changes. */
export interface CostHistoryProps {
  /** Aggregation index of the shared window, already narrowed to the open bill. It folds changes in place. */
  index: CostIndex
  /** Time-ordered rows of the open bill inside the sampling window, replaced whenever the index folds a change. */
  rows?: readonly Charge[] | undefined
  /** Conversations whose ledger could not be read. */
  unavailable: readonly SessionId[]
  /** Bill whose rows the index covers; undefined for the whole account. */
  bill: SessionId | undefined
  /** Display name of a conversation. */
  label: (id: SessionId) => string
  /** Locale-bound translate function of the account namespace. */
  t: CostTranslate
}

/** Props every cost widget body can read, including the readings that change with each Host frame. */
export interface CostWidgetProps extends CostHistoryProps {
  /** Durable totals, rolling windows and paused conversations of the latest frame. */
  snapshot: SpendSnapshot | undefined
  /** Account window shared by the occupancy chart and the reservation totals. */
  quota: SpendWindow | undefined
  /** Start of the selected tier before the local range handles narrow it. */
  historyFrom: number
  /** Select a rolling period without changing the account limits. */
  choosePeriod: (period: SpendPeriod) => void
  /** In-flight readings inside the selected bill and time range. */
  live: readonly SpendLive[]
  /** CNY balance observations inside the window, oldest first. */
  samples: CostBalancePoints
  /** Latest wallet observation matching the sidebar balance card, even when the window has fewer samples. */
  latestWallet?: BalanceWallet | undefined
  /** Reconciliation of the window's balance decreases against account-wide rows; undefined while a single bill is open. */
  audit: CostAudit | undefined
  /** Open a conversation. */
  showSession: (id: SessionId) => void
  /** Resource hook of the panel, for the rolling-window history. */
  useResource: UseResource
}

/** Locale keys of the surfaces a row can come from. */
export const ORIGIN_KEYS = { main: 'cost.main', side: 'cost.side', btw: 'cost.btw' } as const

/** Locale keys of the disjoint billing parts. */
export const PART_KEYS = {
  input: 'cost.input',
  cacheRead: 'cost.cacheRead',
  cacheWrite: 'cost.cacheWrite',
  output: 'cost.output',
  search: 'cost.search',
} as const

/**
 * Format a model id from an aggregation key, replacing empty keys with an em-dash.
 * @param id - Model key stored in the ledger index.
 * @returns Display label for the model.
 */
export function modelName(id: string): string {
  return id === '' ? '—' : id
}

/** One time series a widget plots: its buckets and whether they are local days. */
export interface CostSeries {
  readonly daily: boolean
  readonly buckets: readonly CostBucket[]
}

/**
 * Pick the buckets a time-series widget plots: hourly until the window holds more than two days of hours.
 * @param index - Shared aggregation index.
 * @returns The buckets to plot, in time order.
 */
export function seriesOf(index: CostIndex): CostSeries {
  const hourly = index.buckets(false)
  return hourly.length > 48 ? { daily: true, buckets: index.buckets(true) } : { daily: false, buckets: hourly }
}

/**
 * Label one plotted bucket in the reader's locale.
 * @param time - Bucket start in milliseconds.
 * @param daily - Whether the bucket is a local calendar day.
 * @returns The bucket's local label.
 */
export function bucketLabel(time: number, daily: boolean): string {
  return daily ? new Date(time).toLocaleDateString() : new Date(time).toLocaleString()
}
