/**
 * Pure helpers for per-model built-in armor exclusions stored in
 * `uncensored-armor.excludeRoutes`.
 */

import type { SettingsNamespaceView, SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'

/** Settings namespace owning the built-in armor route exclusions. */
export const ARMOR_SETTINGS_NS = 'uncensored-armor'

/** One provider/model route excluded from built-in armor injection. */
export interface ArmorExcludedRoute {
  readonly provider: string
  readonly model: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Parse valid `{ provider, model }` entries from a raw settings subtree. */
export function parseExcludedRoutes(root: unknown): ArmorExcludedRoute[] {
  if (!isRecord(root)) return []
  const list = root['excludeRoutes']
  if (!Array.isArray(list)) return []
  const seen = new Set<string>()
  const routes: ArmorExcludedRoute[] = []
  for (const item of list) {
    if (!isRecord(item)) continue
    const provider = typeof item['provider'] === 'string' ? item['provider'].trim() : ''
    const model = typeof item['model'] === 'string' ? item['model'].trim() : ''
    if (provider.length === 0 || model.length === 0) continue
    const key = `${provider}\0${model}`
    if (seen.has(key)) continue
    seen.add(key)
    routes.push({ provider, model })
  }
  return routes
}

/**
 * Return the model IDs on `provider` that currently have built-in armor disabled.
 * @param namespace - `uncensored-armor` settings namespace view, when mounted.
 * @param provider - provider route ID.
 * @returns set of trimmed model IDs excluded from armor on that provider.
 */
export function readExcludedArmorModels(
  namespace: SettingsNamespaceView | undefined,
  provider: string,
): Set<string> {
  if (namespace === undefined) return new Set()
  const target = provider.trim()
  return new Set(
    parseExcludedRoutes(namespace.value)
      .filter(entry => entry.provider === target)
      .map(entry => entry.model),
  )
}

function sameRoutes(left: readonly ArmorExcludedRoute[], right: readonly ArmorExcludedRoute[]): boolean {
  if (left.length !== right.length) return false
  const keys = new Set(left.map(entry => `${entry.provider}\0${entry.model}`))
  return right.every(entry => keys.has(`${entry.provider}\0${entry.model}`))
}

/** Per-model built-in armor toggle callbacks passed to model catalog editors. */
export interface ModelListArmorProps {
  /** Trimmed model IDs currently excluded from built-in armor on this provider. */
  readonly disabledModels: ReadonlySet<string>
  /** Toggle built-in armor on or off for one model ID. */
  readonly onToggle: (modelId: string, enabled: boolean) => void
  /** Migrate an exclusion when a model row's ID is edited in place. */
  readonly onRename: (fromId: string, toId: string) => void
  /** Drop an exclusion when a model row is removed from the list. */
  readonly onRemove: (modelId: string) => void
}

/** Return the next disabled-model set after toggling one model's built-in armor. */
export function toggleArmorModel(current: ReadonlySet<string>, modelId: string, enabled: boolean): Set<string> {
  const id = modelId.trim()
  const next = new Set(current)
  if (id.length === 0) return next
  if (enabled) next.delete(id)
  else next.add(id)
  return next
}

/** Migrate a disabled-armor entry when a model ID is renamed in place. */
export function renameArmorModel(current: ReadonlySet<string>, fromId: string, toId: string): Set<string> {
  const from = fromId.trim()
  const to = toId.trim()
  if (from.length === 0 || from === to || !current.has(from)) return new Set(current)
  const next = new Set(current)
  next.delete(from)
  if (to.length > 0) next.add(to)
  return next
}

/** Remove a disabled-armor entry when its model row is deleted. */
export function removeArmorModel(current: ReadonlySet<string>, modelId: string): Set<string> {
  const id = modelId.trim()
  if (id.length === 0 || !current.has(id)) return new Set(current)
  const next = new Set(current)
  next.delete(id)
  return next
}

/**
 * Compute the minimal settings patch for `uncensored-armor.excludeRoutes`
 * replacing only `provider`'s excluded models while preserving every other
 * provider's entries verbatim.
 * @param namespace - latest `uncensored-armor` settings namespace view.
 * @param provider - provider route ID being edited or created.
 * @param disabledModels - model IDs on `provider` whose built-in armor is disabled.
 * @returns path ops to write, or an empty list when nothing changed.
 */
export function buildExcludeRoutesOps(
  namespace: SettingsNamespaceView | undefined,
  provider: string,
  disabledModels: ReadonlySet<string>,
): SettingsPathOpView[] {
  if (namespace === undefined) return []
  const target = provider.trim()
  if (target.length === 0) return []
  const current = parseExcludedRoutes(namespace.value)
  const kept = current.filter(entry => entry.provider !== target)
  const nextForProvider = [...new Set([...disabledModels].map(id => id.trim()).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right))
    .map(model => ({ provider: target, model }))
  const next = [...kept, ...nextForProvider]
  if (sameRoutes(current, next)) return []
  const baseRoutes = parseExcludedRoutes(namespace.base)
  if (next.length === 0 && baseRoutes.length === 0) {
    return [{ op: 'unset', path: ['excludeRoutes'] }]
  }
  return [{
    op: 'set',
    path: ['excludeRoutes'],
    value: next.map(entry => ({ provider: entry.provider, model: entry.model })) as JsonValue,
  }]
}
