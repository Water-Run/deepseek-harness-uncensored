/** Catalog of the cost panel's widgets, their size tiers and the named layout presets. @module */
import type { CostWidgetPlacement } from '@deepseek-ai/dsh-costs/types'

/** Grid tier a widget renders at: a quarter, a half or the full row. */
export type CostWidgetSize = 'S' | 'M' | 'L'

/** Library grouping a widget is listed under. */
export type CostWidgetCategory = 'balance' | 'models' | 'time' | 'sessions' | 'mix'

/** Every widget id this client renders. */
export type CostWidgetId =
  | 'session-overview'
  | 'balance-reconcile' | 'balance-mix' | 'quota-usage' | 'reserved-settled'
  | 'by-model' | 'by-part' | 'unit-price' | 'model-kind-matrix' | 'ranking' | 'context-mix'
  | 'cumulative-trend' | 'cost-heatmap' | 'hour-distribution' | 'per-turn' | 'throughput' | 'latency' | 'cache-hit'
  | 'by-origin' | 'live-rate' | 'paused-sessions' | 'unavailable-sessions'
  | 'by-kind' | 'request-cost-histogram' | 'unpriced' | 'searches'

/** One widget's catalog entry. */
export interface CostWidgetMeta {
  /** Stable widget id stored in the `costs` namespace. */
  readonly id: CostWidgetId
  /** Library grouping the widget is listed under. */
  readonly category: CostWidgetCategory
  /** Tiers the widget renders correctly at. */
  readonly sizes: readonly CostWidgetSize[]
  /** Tier a newly added widget starts at. */
  readonly defaultSize: CostWidgetSize
}

/** Every size tier, smallest first. */
export const COST_WIDGET_SIZES: readonly CostWidgetSize[] = ['S', 'M', 'L']

/** Every library category, in panel order. */
export const COST_WIDGET_CATEGORIES: readonly CostWidgetCategory[] = ['balance', 'models', 'time', 'sessions', 'mix']

const SMALL: readonly CostWidgetSize[] = ['S', 'M']
const MEDIUM: readonly CostWidgetSize[] = ['S', 'M', 'L']
const LARGE: readonly CostWidgetSize[] = ['M', 'L']

/** Every widget the panel can place, in library order. */
export const COST_WIDGETS: readonly CostWidgetMeta[] = [
  { id: 'session-overview', category: 'sessions', sizes: LARGE, defaultSize: 'L' },
  { id: 'balance-reconcile', category: 'balance', sizes: LARGE, defaultSize: 'L' },
  { id: 'balance-mix', category: 'balance', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'quota-usage', category: 'balance', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'reserved-settled', category: 'balance', sizes: SMALL, defaultSize: 'S' },
  { id: 'by-model', category: 'models', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'by-part', category: 'models', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'unit-price', category: 'models', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'model-kind-matrix', category: 'models', sizes: LARGE, defaultSize: 'L' },
  { id: 'ranking', category: 'models', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'context-mix', category: 'models', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'cumulative-trend', category: 'time', sizes: LARGE, defaultSize: 'L' },
  { id: 'cost-heatmap', category: 'time', sizes: LARGE, defaultSize: 'L' },
  { id: 'hour-distribution', category: 'time', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'per-turn', category: 'time', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'throughput', category: 'time', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'latency', category: 'time', sizes: SMALL, defaultSize: 'S' },
  { id: 'cache-hit', category: 'time', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'by-origin', category: 'sessions', sizes: SMALL, defaultSize: 'M' },
  { id: 'live-rate', category: 'sessions', sizes: SMALL, defaultSize: 'S' },
  { id: 'paused-sessions', category: 'sessions', sizes: SMALL, defaultSize: 'S' },
  { id: 'unavailable-sessions', category: 'sessions', sizes: SMALL, defaultSize: 'S' },
  { id: 'by-kind', category: 'mix', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'request-cost-histogram', category: 'mix', sizes: MEDIUM, defaultSize: 'M' },
  { id: 'unpriced', category: 'mix', sizes: SMALL, defaultSize: 'S' },
  { id: 'searches', category: 'mix', sizes: SMALL, defaultSize: 'S' },
]

const BY_ID = new Map<string, CostWidgetMeta>(COST_WIDGETS.map(widget => [widget.id, widget]))

/**
 * Look up one widget's catalog entry.
 * @param id - widget id.
 * @returns the catalog entry, or undefined for an id this client does not know.
 */
export function costWidget(id: string): CostWidgetMeta | undefined {
  return BY_ID.get(id)
}

/**
 * Whether an id names a widget this client renders.
 * @param id - candidate widget id.
 * @returns whether this client can render the widget.
 */
export function isCostWidgetId(id: string): id is CostWidgetId {
  return BY_ID.has(id)
}

function isWidgetSize(value: string): value is CostWidgetSize {
  return COST_WIDGET_SIZES.some(size => size === value)
}

/**
 * Coerce a stored size to a tier the widget supports.
 * @param id - widget id.
 * @param size - stored size tier.
 * @returns the stored tier when the widget supports it, otherwise the widget's default tier.
 */
export function normalizeWidgetSize(id: string, size: string): CostWidgetSize {
  const meta = BY_ID.get(id)
  if (meta === undefined) return 'M'
  return isWidgetSize(size) && meta.sizes.some(tier => tier === size) ? size : meta.defaultSize
}

/** Layout the panel follows until the user edits the placement list. */
export type CostPresetId = 'overview' | 'models' | 'time' | 'sessions' | 'mix' | 'custom'

/** One named layout preset. */
export interface CostPreset {
  /** Preset id stored in the `costs` namespace. */
  readonly id: Exclude<CostPresetId, 'custom'>
  /** Placements the preset places, in display order. */
  readonly widgets: readonly CostWidgetPlacement[]
}

const DEFAULT_SIZE = Object.fromEntries(
  COST_WIDGETS.map(widget => [widget.id, widget.defaultSize]),
) as Readonly<Record<CostWidgetId, CostWidgetSize>>

function place(...ids: readonly CostWidgetId[]): readonly CostWidgetPlacement[] {
  return ids.map(id => ({ id, size: DEFAULT_SIZE[id] }))
}

/** Fixed curated widget layout rendered by the single-version cost panel. */
export const FIXED_COST_WIDGETS: readonly CostWidgetPlacement[] = place(
  'session-overview', 'cumulative-trend', 'by-model', 'by-kind', 'by-part', 'per-turn', 'cost-heatmap',
)

/** Every named preset, in switcher order. */
export const COST_PRESETS: readonly CostPreset[] = [
  { id: 'overview', widgets: FIXED_COST_WIDGETS },
  { id: 'models', widgets: place('by-model', 'by-part', 'unit-price', 'model-kind-matrix', 'ranking', 'cache-hit', 'context-mix') },
  { id: 'time', widgets: place('cost-heatmap', 'hour-distribution', 'cumulative-trend', 'per-turn', 'throughput', 'latency') },
  { id: 'sessions', widgets: place('quota-usage', 'balance-reconcile', 'balance-mix', 'paused-sessions', 'unavailable-sessions', 'ranking') },
  { id: 'mix', widgets: place('by-origin', 'request-cost-histogram', 'unpriced', 'searches', 'by-part', 'context-mix') },
]

/**
 * Whether an id names a preset this client knows.
 * @param id - candidate preset id.
 * @returns whether the id names a preset this client knows, `custom` included.
 */
export function isCostPresetId(id: string): id is CostPresetId {
  return id === 'custom' || COST_PRESETS.some(preset => preset.id === id)
}

/**
 * Read one named preset's placements.
 * @param id - preset id.
 * @returns the placements one named preset places, or undefined for `custom` and unknown ids.
 */
export function presetPlacements(id: string): readonly CostWidgetPlacement[] | undefined {
  return COST_PRESETS.find(preset => preset.id === id)?.widgets
}
