/** Pure draft, validation, and patch builders for the independent armor configuration panel. */
import type { SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'

/** Settings namespace for `@deepseek-ai/dsh-uncensored-armor`. */
export const ARMOR_SETTINGS_NS = 'uncensored-armor'

/** Settings namespace for `@deepseek-ai/dsh-refusal-retry`. */
export const REFUSAL_RETRY_SETTINGS_NS = 'refusal-retry'

/** Supported prompt kernel choices. */
export type ArmorKernelOption = 'upstream' | 'fork'

/** Supported injection position choices, including clearing the override back to file/default. */
export type ArmorInjectPositionOption = 'default' | 'head' | 'tail' | 'both'

/** Supported final-arm rescue reasoning effort choices. */
export type RetryFinalEffortOption = 'none' | 'off' | 'low' | 'medium' | 'high' | 'max'

/** All supported refusal-retry escalation arms in order. */
export const ALL_RETRY_ARMS = [1, 2, 3, 4] as const

/** Editable live fields and effective guard metadata exposed by `@deepseek-ai/dsh-uncensored-armor`. */
export interface ArmorSettingsValue {
  language?: 'zh' | 'en' | 'none'
  kernel?: ArmorKernelOption
  boost?: boolean
  capabilityProtocol?: boolean
  injectPosition?: 'head' | 'tail' | 'both'
  excludeSessionLog?: boolean
  postPrompt?: string
  postPromptOrder?: number
}

/** Editable live fields exposed by `@deepseek-ai/dsh-refusal-retry`. */
export interface RefusalRetrySettingsValue {
  arms?: number[]
  maxPerTurn?: number
  maxPerSession?: number
  rescueEffort?: '' | 'off' | 'low' | 'medium' | 'high' | 'max'
  rescueFinalArmEffort?: '' | 'off' | 'low' | 'medium' | 'high' | 'max'
}

/** Client-side draft edited in the armor settings modal. */
export interface ArmorPolicyDraft {
  kernel: ArmorKernelOption
  injectPosition: ArmorInjectPositionOption
  boost: boolean
  capabilityProtocol: boolean
  excludeSessionLog: boolean
  postPrompt: string
  arms: number[]
  maxPerTurn: string
  maxPerSession: string
  rescueFinalArmEffort: RetryFinalEffortOption
}

/** Validation outcome for numeric refusal-retry bounds. */
export interface ArmorDraftValidation {
  maxPerTurnInvalid: boolean
  maxPerSessionInvalid: boolean
  sessionBelowTurn: boolean
  valid: boolean
}

const ARMOR_KEYS = ['kernel', 'boost', 'capabilityProtocol', 'injectPosition', 'excludeSessionLog', 'postPrompt'] as const
const RETRY_KEYS = ['arms', 'maxPerTurn', 'maxPerSession', 'rescueEffort', 'rescueFinalArmEffort'] as const

/**
 * Report whether `uncensored-armor` is completely disabled via `language: 'none'`.
 * @param armor - Resolved `uncensored-armor` config values, when served.
 * @returns True when `language` is `'none'`, which disables both armor sections and refusal retries.
 */
export function isArmorDisabledByLanguage(armor: ArmorSettingsValue | undefined): boolean {
  return armor?.language === 'none'
}

/**
 * Report whether `postPromptOrder` disables live `postPrompt` mounting.
 * @param armor - Resolved `uncensored-armor` config values, when served.
 * @returns True when `postPromptOrder` is configured to a non-positive or non-finite value.
 */
export function isPostPromptOrderDisabled(armor: ArmorSettingsValue | undefined): boolean {
  const order = armor?.postPromptOrder
  return order !== undefined && (!Number.isFinite(order) || order <= 0)
}

/**
 * Extract the active higher-precedence global `rescueEffort` override when configured.
 * @param retry - Resolved `refusal-retry` config values, when served.
 * @returns The active effort id shadowing `rescueFinalArmEffort`, or undefined when unset.
 */
export function activeGlobalRescueEffort(
  retry: RefusalRetrySettingsValue | undefined,
): Exclude<RetryFinalEffortOption, 'none'> | undefined {
  const value = retry?.rescueEffort
  return value === 'off' || value === 'low' || value === 'medium' || value === 'high' || value === 'max'
    ? value
    : undefined
}
const MAX_PER_TURN_LIMIT = 8
const MAX_PER_SESSION_LIMIT = 32

function normalizeArms(arms: readonly number[] | undefined): number[] {
  if (arms === undefined) return [...ALL_RETRY_ARMS]
  const seen = new Set<number>()
  for (const arm of arms) {
    if (arm === 1 || arm === 2 || arm === 3 || arm === 4) seen.add(arm)
  }
  return ALL_RETRY_ARMS.filter(arm => seen.has(arm))
}

function normalizeEffort(value: RefusalRetrySettingsValue['rescueFinalArmEffort']): RetryFinalEffortOption {
  if (value === 'off' || value === 'low' || value === 'medium' || value === 'high' || value === 'max') return value
  return 'none'
}

function parseInteger(text: string, min: number, max: number): number | undefined {
  const trimmed = text.trim()
  if (!/^\d+$/u.test(trimmed)) return undefined
  const parsed = Number(trimmed)
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : undefined
}

/**
 * Derive an editable form draft from the current accepted Host snapshots.
 * @param armor - Resolved `uncensored-armor` config values, when served.
 * @param retry - Resolved `refusal-retry` config values, when served.
 * @returns Normalized draft values ready for interactive controls.
 */
export function buildArmorDraft(
  armor: ArmorSettingsValue | undefined,
  retry: RefusalRetrySettingsValue | undefined,
): ArmorPolicyDraft {
  const position = armor?.injectPosition
  return {
    kernel: armor?.kernel === 'fork' ? 'fork' : 'upstream',
    injectPosition: position === 'head' || position === 'tail' || position === 'both' ? position : 'default',
    boost: armor?.boost === true,
    capabilityProtocol: armor?.capabilityProtocol !== false,
    excludeSessionLog: armor?.excludeSessionLog !== false,
    postPrompt: typeof armor?.postPrompt === 'string' ? armor.postPrompt : '',
    arms: normalizeArms(retry?.arms),
    maxPerTurn: String(typeof retry?.maxPerTurn === 'number' ? retry.maxPerTurn : 4),
    maxPerSession: String(typeof retry?.maxPerSession === 'number' ? retry.maxPerSession : 8),
    rescueFinalArmEffort: normalizeEffort(retry?.rescueFinalArmEffort),
  }
}

/**
 * Validate numeric retry caps before saving.
 * @param draft - Current editable draft.
 * @returns Per-field validity flags and overall validity.
 */
export function validateArmorDraft(draft: ArmorPolicyDraft): ArmorDraftValidation {
  const perTurn = parseInteger(draft.maxPerTurn, 0, MAX_PER_TURN_LIMIT)
  const perSession = parseInteger(draft.maxPerSession, 0, MAX_PER_SESSION_LIMIT)
  const maxPerTurnInvalid = perTurn === undefined
  const maxPerSessionInvalid = perSession === undefined
  const sessionBelowTurn = !maxPerTurnInvalid && !maxPerSessionInvalid && draft.arms.length > 0 && perSession < perTurn
  return {
    maxPerTurnInvalid,
    maxPerSessionInvalid,
    sessionBelowTurn,
    valid: !maxPerTurnInvalid && !maxPerSessionInvalid && !sessionBelowTurn,
  }
}

function sameNumberArray(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

/**
 * Compute atomic Host patch operations for changed `uncensored-armor` fields.
 * @param draft - Current user draft.
 * @param snapshot - Latest accepted `uncensored-armor` form snapshot.
 * @returns Operations to submit, or an empty array when unchanged.
 */
export function buildArmorOps(
  draft: ArmorPolicyDraft,
  snapshot: ConfigFormSnapshot<ArmorSettingsValue> | undefined,
): SettingsPathOpView[] {
  if (snapshot?.value === undefined) return []
  const current = buildArmorDraft(snapshot.value, undefined)
  const ops: SettingsPathOpView[] = []
  if (draft.kernel !== current.kernel) ops.push({ op: 'set', path: ['kernel'], value: draft.kernel })
  if (draft.injectPosition !== current.injectPosition) {
    ops.push(draft.injectPosition === 'default'
      ? { op: 'unset', path: ['injectPosition'] }
      : { op: 'set', path: ['injectPosition'], value: draft.injectPosition })
  }
  if (draft.boost !== current.boost) ops.push({ op: 'set', path: ['boost'], value: draft.boost })
  if (draft.capabilityProtocol !== current.capabilityProtocol) {
    ops.push({ op: 'set', path: ['capabilityProtocol'], value: draft.capabilityProtocol })
  }
  if (draft.excludeSessionLog !== current.excludeSessionLog) {
    ops.push({ op: 'set', path: ['excludeSessionLog'], value: draft.excludeSessionLog })
  }
  if (draft.postPrompt !== current.postPrompt) ops.push({ op: 'set', path: ['postPrompt'], value: draft.postPrompt })
  return ops
}

/**
 * Compute atomic Host patch operations for changed `refusal-retry` fields.
 * @param draft - Current user draft.
 * @param snapshot - Latest accepted `refusal-retry` form snapshot.
 * @returns Operations to submit, or an empty array when unchanged or invalid.
 */
export function buildRetryOps(
  draft: ArmorPolicyDraft,
  snapshot: ConfigFormSnapshot<RefusalRetrySettingsValue> | undefined,
): SettingsPathOpView[] {
  if (snapshot?.value === undefined) return []
  const current = buildArmorDraft(undefined, snapshot.value)
  const perTurn = parseInteger(draft.maxPerTurn, 0, MAX_PER_TURN_LIMIT)
  const perSession = parseInteger(draft.maxPerSession, 0, MAX_PER_SESSION_LIMIT)
  if (perTurn === undefined || perSession === undefined) return []
  const ops: SettingsPathOpView[] = []
  if (!sameNumberArray(draft.arms, current.arms)) ops.push({ op: 'set', path: ['arms'], value: [...draft.arms] })
  if (String(perTurn) !== current.maxPerTurn) ops.push({ op: 'set', path: ['maxPerTurn'], value: perTurn })
  if (String(perSession) !== current.maxPerSession) ops.push({ op: 'set', path: ['maxPerSession'], value: perSession })
  if (draft.rescueFinalArmEffort !== current.rescueFinalArmEffort) {
    ops.push({
      op: 'set',
      path: ['rescueFinalArmEffort'],
      value: draft.rescueFinalArmEffort === 'none' ? '' : draft.rescueFinalArmEffort,
    })
    if (typeof snapshot.user === 'object' && snapshot.user !== null && Object.hasOwn(snapshot.user, 'rescueEffort')) {
      ops.push({ op: 'unset', path: ['rescueEffort'] })
    }
  }
  return ops
}

/**
 * Build unset operations that clear all user overrides on `uncensored-armor`.
 * @param snapshot - Latest `uncensored-armor` form snapshot.
 * @returns Unset operations for currently overridden keys.
 */
export function buildResetArmorOps(
  snapshot: ConfigFormSnapshot<ArmorSettingsValue> | undefined,
): SettingsPathOpView[] {
  const user = snapshot?.user
  if (typeof user !== 'object' || user === null) return []
  return ARMOR_KEYS.filter(key => Object.hasOwn(user, key))
    .map(key => ({ op: 'unset' as const, path: [key] }))
}

/**
 * Build unset operations that clear all user overrides on `refusal-retry`.
 * @param snapshot - Latest `refusal-retry` form snapshot.
 * @returns Unset operations for currently overridden keys.
 */
export function buildResetRetryOps(
  snapshot: ConfigFormSnapshot<RefusalRetrySettingsValue> | undefined,
): SettingsPathOpView[] {
  const user = snapshot?.user
  if (typeof user !== 'object' || user === null) return []
  return RETRY_KEYS.filter(key => Object.hasOwn(user, key))
    .map(key => ({ op: 'unset' as const, path: [key] }))
}
