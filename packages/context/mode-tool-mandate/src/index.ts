/**
 * Mode-gated mandates that make the model check a mode's tool and knowledge
 * surfaces item by item before it answers.
 *
 * Every mandate is an ordinary system-prompt section that mounts nothing unless
 * its switch is on and the assembly belongs to the mode that owns the surface,
 * so a deployment with every switch off keeps exactly the prompt it already
 * had. The switches are volatile configuration fields: the mode settings pages
 * edit them live, and each assembly reads the current value without remounting
 * the plugin.
 *
 * The entry exports only what the Cordis Loader reads; the mandate texts, their
 * section names, and the preset gate live in `./mandates.ts`.
 *
 * @module @deepseek-ai/dsh-mode-tool-mandate
 */

import type { Context, Volatile } from '@deepseek-ai/cordis'
import { isVolatile } from '@deepseek-ai/cosmokit'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-settings'
import type { AssembleContext } from '@deepseek-ai/dsh-system-prompt'
import { MANDATES, MANDATE_FIELDS, MANDATE_ORDER_OFFSET, MANDATE_ORDER_STEP, mandateText } from './mandates.ts'

export type { Mandate, MandateAssemblyContext, MandateField } from './mandates.ts'

/** Stable Cordis plugin name; the profile row's id is also its settings namespace. */
export const name = 'mode-tool-mandate'

/** The prompt registry this plugin contributes to. */
export const inject = ['systemPrompt']

/** Read one live boolean switch, whether the field is volatile or plain. */
function readLive(value: Volatile<boolean> | boolean | undefined): boolean {
  if (isVolatile(value)) return value.get()
  return value === true
}

/** Validated runtime configuration delivered to {@link apply}, accepting plain or volatile fields. */
export interface ApplyConfig {
  /** Force a per-item REA workbench check before answering in reverse mode; defaults to false. */
  reaTools?: Volatile<boolean> | boolean | undefined
  /** Force a per-item Seep knowledge check before answering in reverse mode; defaults to false. */
  seepKnowledge?: Volatile<boolean> | boolean | undefined
  /** Force a per-item PayloadsAllTheThings check before answering in security mode; defaults to false. */
  payloadsKnowledge?: Volatile<boolean> | boolean | undefined
}

/** Which mandates this deployment mounts; every switch defaults to off. */
export interface Config {
  /** Force a per-item REA workbench check before answering in reverse mode; defaults to false. */
  reaTools?: boolean
  /** Force a per-item Seep knowledge check before answering in reverse mode; defaults to false. */
  seepKnowledge?: boolean
  /** Force a per-item PayloadsAllTheThings check before answering in security mode; defaults to false. */
  payloadsKnowledge?: boolean
}

/** Schema validating the live volatile mandate switches; all three default to off. */
export const Config = z.object({
  reaTools: z.boolean().default(false).volatile(),
  seepKnowledge: z.boolean().default(false).volatile(),
  payloadsKnowledge: z.boolean().default(false).volatile(),
})

/**
 * Mount the three mandate sections over the prompt registry.
 * @param ctx - plugin context with the `systemPrompt` registry.
 * @param config - validated plugin configuration.
 */
export function apply(ctx: Context, config: ApplyConfig): void {
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
  const base = ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX') + MANDATE_ORDER_OFFSET
  MANDATE_FIELDS.forEach((id, index) => {
    const mandate = MANDATES[id]
    ctx.systemPrompt.section({
      name: mandate.section,
      order: base + index * MANDATE_ORDER_STEP,
      interpolate: false,
      text: (context: AssembleContext): string => mandateText(id, context, readLive(config[id])),
    })
  })
}
