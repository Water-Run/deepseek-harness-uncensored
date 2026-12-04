/** Compare DSHU's product mode identities with the preset declarations a bundle ships. */
import { z } from 'zod'

/** Product modes a new main conversation offers, in display order. */
export const PRIMARY_MODES = ['standard', 'security', 'reverse', 'writing'] as const

const preset = z.object({
  id: z.string().min(1),
  hidden: z.boolean().optional(),
  order: z.number().optional(),
  broken: z.string().optional(),
})

/** One declaration as the bundle, a registry export, or a smoke report states it. */
export type ModeRow = z.infer<typeof preset>

/**
 * Compare registered identities in display order. Hidden compatibility entries never satisfy a product mode.
 * @param declarations - Preset configuration objects from the bundle's declared patch files, or a registry export.
 * @returns Selectable and hidden identities, missing and unexpected entries, and whether the visible order matches.
 */
export function assessPrimaryModes(declarations: readonly unknown[]) {
  const rows = declarations.map(value => preset.parse(value))
  const ids = rows.map(row => row.id)
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate preset ID in the shipped bundle')
  rows.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.id.localeCompare(b.id))
  const visible = rows.filter(row => !row.hidden).map(row => row.id)
  const hidden = rows.filter(row => row.hidden).map(row => row.id)
  const missing = PRIMARY_MODES.filter(id => !visible.includes(id))
  const unexpected = visible.filter(id => !PRIMARY_MODES.some(expected => expected === id))
  const unavailable = rows.filter(row => !row.hidden && row.broken !== undefined).map(row => row.id)
  const ordered = PRIMARY_MODES.every((id, index) => visible[index] === id)
  const matches = unavailable.length === 0 && visible.length === PRIMARY_MODES.length && ordered
  return { expected: [...PRIMARY_MODES], visible, hidden, missing, unexpected, unavailable, matches }
}
