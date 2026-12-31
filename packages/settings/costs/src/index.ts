/** Host configuration for the cost panel's layout namespace. */
import type { Context, Volatile } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-settings'
import schema from '@deepseek-ai/schemastery'
import type { CostRangePreference, CostWidgetPlacement } from './types.ts'

export type * from './types.ts'

/** Live cost panel layout: the selected preset, the placed widgets and the sampling window. */
export interface Config {
  /** Preset the layout follows; `custom` once the user edits the placement list. */
  preset: Volatile<string>
  /** Placed widgets in display order. */
  widgets: Volatile<CostWidgetPlacement[]>
  /** Time-bar selection every widget and the billing stream sample. */
  range: Volatile<CostRangePreference>
}

/** Validated live layout fields; the client owns the widget, preset and tier vocabulary. */
export const Config = schema.object({
  preset: schema.string().default('overview').volatile(),
  widgets: schema.array(schema.object({
    id: schema.string(),
    size: schema.string(),
  })).default([]).volatile(),
  range: schema.object({
    tier: schema.string().default('all'),
    start: schema.number().step(1).min(0).max(100).default(0),
    end: schema.number().step(1).min(0).max(100).default(100),
  }).default({ tier: 'all', start: 0, end: 100 }).volatile(),
})

export const name = 'costs'

/**
 * Publish the layout namespace and keep it out of the automatic settings pages.
 * @param ctx - Host context that resolves the settings service.
 * @param _config - Validated live layout fields the cost panel writes.
 */
export function apply(ctx: Context, _config: Config): void {
  ctx.inject(['settings'], (scope) => {
    scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber))
  })
}
