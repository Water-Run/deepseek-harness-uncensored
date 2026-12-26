/** Resolution of the time bar's tier and handles into the one window every widget, the stream and the export sample. @module */
import type { CostRangePreference } from '@deepseek-ai/dsh-costs/types'
import type { CostWindow } from './cost-ledger.ts'

/** Tier id the time bar offers; `all` and `today` are absolute, the rest are rolling day counts. */
export type CostTierId = 'all' | 'today' | '0.5' | '1' | '7' | '15' | '30'

/** Every tier, in switcher order. */
export const COST_TIERS: readonly CostTierId[] = ['all', 'today', '0.5', '1', '7', '15', '30']

/** Tiers a conversation view keeps; the wider rolling tiers stay account-only. */
export const SESSION_COST_TIERS: readonly CostTierId[] = ['all', 'today', '7', '30']

/** Default tier of the account view. */
const ACCOUNT_TIER: CostTierId = '7'
/** Default tier of a conversation view. */
const SESSION_TIER: CostTierId = 'all'

const DAY_MS = 86_400_000
const MINUTE_MS = 60_000

/**
 * Whether an id names a tier this client offers.
 * @param id - candidate tier id.
 * @returns whether the id names a tier this client knows.
 */
export function isCostTierId(id: string): id is CostTierId {
  return COST_TIERS.some(tier => tier === id)
}

/**
 * Coerce a stored tier to one the view offers.
 * @param tier - stored tier id.
 * @param session - whether a conversation view resolves the window.
 * @returns the stored tier when the view offers it, otherwise the view's default tier.
 */
export function resolveTier(tier: string, session: boolean): CostTierId {
  if (!isCostTierId(tier)) return session ? SESSION_TIER : ACCOUNT_TIER
  return session && !SESSION_COST_TIERS.some(allowed => allowed === tier) ? SESSION_TIER : tier
}

/** Locale key of one tier's label. */
export type CostTierLabelKey = 'cost.all' | 'cost.today' | `balance.${Exclude<CostTierId, 'all' | 'today'>}`

/**
 * The locale key one tier's label reads.
 * @param tier - resolved tier id.
 * @returns the locale key of the tier's label.
 */
export function tierLabelKey(tier: CostTierId): CostTierLabelKey {
  if (tier === 'all') return 'cost.all'
  if (tier === 'today') return 'cost.today'
  return `balance.${tier}`
}

/**
 * The tier's own window, before the handles narrow it.
 * @param tier - resolved tier id.
 * @param now - current time in milliseconds.
 * @param earliest - First relevant charge or balance sample when the full history is selected.
 * @returns the tier's start and end.
 */
export function tierWindow(tier: CostTierId, now: number, earliest = 0): CostWindow {
  if (tier === 'all') return { from: Math.min(earliest, now), to: now }
  if (tier === 'today') return { from: new Date(now).setHours(0, 0, 0, 0), to: now }
  // Rolling tiers advance once a minute, so a per-second clock does not move every window.
  const anchor = Math.floor(now / MINUTE_MS) * MINUTE_MS
  return { from: anchor - Number(tier) * DAY_MS, to: now }
}

function percent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

/**
 * Resolve the time bar's selection into the shared sampling window.
 * @param range - stored tier and whole percentages of the tier window.
 * @param options - current time and whether a conversation view resolves the window.
 * @returns the window every widget, the billing stream and the export sample.
 */
export function resolveCostWindow(range: CostRangePreference, options: { now: number; session: boolean; earliest?: number }): CostWindow {
  const { from, to } = tierWindow(resolveTier(range.tier, options.session), options.now, options.earliest)
  const start = percent(range.start)
  const end = Math.max(start, percent(range.end))
  const span = to - from
  return { from: Math.round(from + span * start / 100), to: Math.round(from + span * end / 100) }
}
