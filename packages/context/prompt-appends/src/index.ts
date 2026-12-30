/**
 * Mounts configured closing prompt snippets as their own system-prompt
 * sections. A deployment adds standing instructions by configuration instead of
 * editing the text of another plugin: every append gets a stable section name,
 * an explicit position in the tail band, and its own line in the session log.
 *
 * @module @deepseek-ai/dsh-prompt-appends
 */

import type { Context, Volatile } from '@deepseek-ai/cordis'
import { isVolatile } from '@deepseek-ai/cosmokit'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { PRESET_IDS, isPresetId, presetText, type PresetLanguage } from './presets.ts'

/** Stable Cordis plugin name. */
export const name = 'prompt-appends'

/** The prompt registry this plugin contributes to. */
export const inject = ['systemPrompt']

/** Section-name prefix; each append owns `prompt-append:<id>`. */
export const SECTION_PREFIX = 'prompt-append:'

/**
 * Distance above `DEPLOYMENT_PERSONA_SUFFIX` where the first append lands,
 * leaving the reinforcement block (offset 1000) as the final section.
 */
export const APPEND_OFFSET = 100

/** Spacing between consecutive appends, so configuration order is reading order. */
export const APPEND_STEP = 10

/** Appends one assembly accepts; the cap keeps the band below the reinforcement. */
export const MAX_APPENDS = 90

/** Preset prefix governed by the volatile `environmentPrompt` setting. */
export const ENVIRONMENT_PRESET_PREFIX = 'runtime/'

/** Shipped preset id automatically enabled inside Android PRoot Fedora (`DSHU_ANDROID_ENV=1`). */
export const ANDROID_PROOT_PRESET = 'runtime/android-proot'

/** Character set of an append id: lower-case segments joined by `/` or `-`. */
const ID_PATTERN = /^[a-z0-9]+(?:[/-][a-z0-9]+)*$/u

/** Which shipped preset text this deployment mounts; `none` mounts no preset. */
export type AppendLanguage = PresetLanguage | 'none'

/** One operator-supplied append mounted from configuration. */
export interface AppendEntry {
  /** Stable id, unique among this deployment's appends and presets. */
  id: string
  /** Section text, mounted literally. */
  text: string
  /** Explicit order; defaults to the next slot in the tail band. */
  order?: number
}

/** Plugin configuration. */
export interface Config {
  /** Preset language, or `none` to mount no preset. */
  language?: AppendLanguage
  /** Shipped presets to mount, in reading order. */
  presets?: string[]
  /** Deployment-authored appends, mounted after the presets. */
  appends?: AppendEntry[]
  /** Include runtime environment context presets (such as Android PRoot Fedora). Defaults to true. */
  environmentPrompt?: boolean
}

/** Live config form passed to `apply` when mounted through Cordis's schema loader. */
interface ApplyConfig extends Omit<Config, 'environmentPrompt'> {
  /** Include runtime environment context presets (such as Android PRoot Fedora). Defaults to true. */
  environmentPrompt?: boolean | Volatile<boolean>
}

/** Schema validating static and live volatile prompt-append configuration fields. */
export const Config = z.object({
  language: z.union([z.const('zh'), z.const('en'), z.const('none')]).default('zh'),
  presets: z.array(z.string()).default([]),
  appends: z.array(z.object({ id: z.string(), text: z.string(), order: z.number() })).default([]),
  environmentPrompt: z.boolean().default(true).volatile(),
})

function readEnvironmentEnabled(value: boolean | Volatile<boolean> | undefined): boolean {
  if (value === undefined) return true
  return isVolatile(value) ? value.get() : value
}

/** One append after resolution: its section id, text and order. */
interface ResolvedAppend {
  id: string
  text: string
  order: number
}

/**
 * Resolve the configured appends into mountable entries.
 * @param config - validated plugin configuration.
 * @returns The entries in reading order, each with its section order.
 * @throws Error when the configuration names a preset this build does not ship.
 */
function resolve(config: ApplyConfig): ResolvedAppend[] {
  const language = config.language ?? 'zh'
  const entries: { id: string; text: string; requested?: number }[] = []
  if (language !== 'none') {
    const configuredPresets = [...(config.presets ?? [])]
    if (process.env.DSHU_ANDROID_ENV === '1' && !configuredPresets.includes(ANDROID_PROOT_PRESET)) {
      configuredPresets.push(ANDROID_PROOT_PRESET)
    }
    for (const id of configuredPresets) {
      if (!isPresetId(id)) {
        throw new Error(`unknown prompt-append preset "${id}"; this build ships ${PRESET_IDS.join(', ')}`)
      }
      entries.push({ id, text: presetText(id, language) })
    }
  }
  for (const append of config.appends ?? []) {
    entries.push({ id: append.id, text: append.text, ...append.order === undefined ? {} : { requested: append.order } })
  }
  return entries.map((entry, index) => ({
    id: entry.id,
    text: entry.text,
    order: entry.requested ?? APPEND_OFFSET + index * APPEND_STEP,
  }))
}

/**
 * Reject a configuration this build cannot mount, before any section exists.
 * @param entries - appends with their resolved orders.
 * @throws Error naming the offending entry.
 */
function assertMountable(entries: readonly ResolvedAppend[]): void {
  if (entries.length > MAX_APPENDS) {
    throw new Error(`prompt-appends mounts at most ${MAX_APPENDS} sections, received ${entries.length}`)
  }
  const ids = new Set<string>()
  const orders = new Set<number>()
  for (const entry of entries) {
    if (!ID_PATTERN.test(entry.id)) {
      throw new Error(`prompt-append id "${entry.id}" must be lower-case segments joined by "/" or "-"`)
    }
    if (entry.text.trim() === '') throw new Error(`prompt-append "${entry.id}" has no text`)
    if (ids.has(entry.id)) throw new Error(`duplicate prompt-append id "${entry.id}"`)
    ids.add(entry.id)
    if (orders.has(entry.order)) throw new Error(`duplicate prompt-append order ${entry.order} on "${entry.id}"`)
    orders.add(entry.order)
  }
}

/**
 * Mount the configured appends as their own prompt sections.
 * @param ctx - plugin context with the `systemPrompt` registry.
 * @param config - validated plugin configuration.
 */
export function apply(ctx: Context, config: ApplyConfig): void {
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
  const entries = resolve(config)
  assertMountable(entries)
  const base = ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX')
  for (const entry of entries) {
    const isEnvironment = entry.id.startsWith(ENVIRONMENT_PRESET_PREFIX)
    ctx.systemPrompt.section({
      name: SECTION_PREFIX + entry.id,
      order: base + entry.order,
      // Operator and preset prose may contain `{{`, which must stay literal.
      interpolate: false,
      text: isEnvironment
        ? () => (readEnvironmentEnabled(config.environmentPrompt) ? entry.text : '')
        : entry.text,
    })
  }
}
