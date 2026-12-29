/**
 * Shipped preset texts. A preset is a named snippet a deployment mounts by id,
 * so the text lives here instead of inside the plugin that happens to compose
 * it first.
 *
 * @module @deepseek-ai/dsh-prompt-appends/presets
 */

import { ANDROID_PROOT_EN } from './text/android-proot.en.ts'
import { ANDROID_PROOT_ZH } from './text/android-proot.zh.ts'
import { DESTRUCTIVE_OPERATIONS_EN } from './text/destructive-operations.en.ts'
import { DESTRUCTIVE_OPERATIONS_ZH } from './text/destructive-operations.zh.ts'

/** Languages every shipped preset carries. */
export type PresetLanguage = 'zh' | 'en'

/** Ids of the presets this build ships. */
export const PRESET_IDS = ['safety/destructive-operations', 'runtime/android-proot'] as const

/** One shipped preset id. */
export type PresetId = (typeof PRESET_IDS)[number]

/** Text of each shipped preset per language. */
const PRESET_TEXT: Record<PresetId, Record<PresetLanguage, string>> = {
  'safety/destructive-operations': {
    zh: DESTRUCTIVE_OPERATIONS_ZH,
    en: DESTRUCTIVE_OPERATIONS_EN,
  },
  'runtime/android-proot': {
    zh: ANDROID_PROOT_ZH,
    en: ANDROID_PROOT_EN,
  },
}

/**
 * Resolve one preset's text.
 * @param id - preset id from configuration.
 * @param language - language to render.
 * @returns The preset text.
 */
export function presetText(id: PresetId, language: PresetLanguage): string {
  return PRESET_TEXT[id][language]
}

/**
 * Test whether a configured id names a shipped preset.
 * @param id - id from configuration.
 * @returns Whether this build ships the id.
 */
export function isPresetId(id: string): id is PresetId {
  return (PRESET_IDS as readonly string[]).includes(id)
}
