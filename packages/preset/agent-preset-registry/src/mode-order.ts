/**
 * Display-only ordering for the three specialized modes. Unlisted presets,
 * including `standard`, keep the roster slots their declarations assigned.
 * @module @deepseek-ai/dsh-agent-preset-registry/mode-order
 */

/** Mode ids a user can permute relative to one another. */
export const SPECIAL_MODE_IDS = ['security', 'reverse', 'writing'] as const

/** Identity of a mode whose relative position is user-configurable. */
export type SpecialModeId = (typeof SPECIAL_MODE_IDS)[number]

/**
 * Whether an id is one of the user-orderable specialized modes.
 * @param id - Preset identity to test.
 * @returns True only for `security`, `reverse`, or `writing`.
 */
export function isSpecialModeId(id: string): id is SpecialModeId {
  return id === 'security' || id === 'reverse' || id === 'writing'
}

/**
 * Resolve a persisted order to a permutation of the three specialized ids,
 * ignoring unknown or repeated ids and appending omitted ones in default order.
 * @param order - Stored order, possibly partial or from an older version.
 * @returns Complete ordered list of the three specialized ids.
 */
export function normalizeModeOrder(order: readonly string[] | undefined): SpecialModeId[] {
  const result: SpecialModeId[] = []
  for (const id of order ?? []) {
    if (isSpecialModeId(id) && !result.includes(id)) result.push(id)
  }
  for (const id of SPECIAL_MODE_IDS) {
    if (!result.includes(id)) result.push(id)
  }
  return result
}

/**
 * Permute only the slots occupied by specialized modes. Every other row keeps
 * its index, so `standard` and custom presets never move.
 * @param rows - Roster rows in declaration order.
 * @param order - Preferred specialized-mode order; undefined or default keeps roster order.
 * @returns Rows in the resolved display order.
 */
export function sortSpecialModes<T extends { readonly id: string }>(
  rows: readonly T[],
  order: readonly string[] | undefined,
): T[] {
  const normalized = normalizeModeOrder(order)
  if (normalized.every((id, index) => id === SPECIAL_MODE_IDS[index])) return [...rows]
  const byId = new Map(rows.map(row => [row.id, row]))
  const queue: T[] = []
  for (const id of normalized) {
    const row = byId.get(id)
    if (row !== undefined) queue.push(row)
  }
  let next = 0
  return rows.map((row) => {
    if (!isSpecialModeId(row.id)) return row
    const replacement = queue[next]
    next += 1
    return replacement ?? row
  })
}

/**
 * Move one specialized mode directly before or after another in the complete order.
 * @param order - Current persisted order.
 * @param source - Mode being moved.
 * @param target - Mode relative to which `source` is placed.
 * @param placement - Side of `target` receiving `source`.
 * @returns Updated permutation of the three specialized ids.
 */
export function reorderSpecialMode(
  order: readonly string[] | undefined,
  source: string,
  target: string,
  placement: 'before' | 'after',
): SpecialModeId[] {
  const next = normalizeModeOrder(order)
  if (!isSpecialModeId(source) || !isSpecialModeId(target) || source === target) return next
  next.splice(next.indexOf(source), 1)
  next.splice(next.indexOf(target) + (placement === 'after' ? 1 : 0), 0, source)
  return next
}

/**
 * Swap one specialized mode with its neighbor in the complete order, for keyboard control.
 * @param order - Current persisted order.
 * @param id - Mode to shift.
 * @param delta - `-1` to move earlier, `1` to move later; boundary calls leave the order unchanged.
 * @returns Updated permutation of the three specialized ids.
 */
export function shiftSpecialMode(order: readonly string[] | undefined, id: string, delta: -1 | 1): SpecialModeId[] {
  const next = normalizeModeOrder(order)
  if (!isSpecialModeId(id)) return next
  const from = next.indexOf(id)
  const to = from + delta
  if (to < 0 || to >= next.length) return next
  next[from] = next[to] as SpecialModeId
  next[to] = id
  return next
}
