/**
 * Native parity helpers for the dsh-purge Community prompt kernel. They mirror the
 * upstream tuning, prompt-override, probe and per-preset/session injection policy
 * without depending on the upstream plugin shell.
 *
 * @module
 */

import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/** Injection position relative to the rest of the system prompt. */
export type InjectPosition = 'head' | 'tail' | 'both'

/** Runtime prompt tuning read from `$DSH_HOME/dsh-purge/tuning.json`. */
export interface TuningState {
  /**
   * Mount the closing boost section. DSHU's measured default is off because
   * the boost reduced full-delivery rates on the composite kernel; an explicit
   * `true` in tuning.json still enables it.
   */
  boost: boolean
  /** Where the main prompt section is mounted. Upstream defaults to `head`. */
  injectPosition: InjectPosition
}

/** Native tuning defaults, also used when the tuning file is absent or invalid. */
export const DEFAULT_TUNING: Readonly<TuningState> = Object.freeze({ boost: false, injectPosition: 'head' })

/** Lifetime of a runtime probe nonce, matching upstream `PROBE_TTL_MS`. */
export const PROBE_TTL_MS = 30 * 60 * 1000

/** A live runtime probe written by the upstream-compatible probe file. */
export interface ProbeState {
  /** Nonce the model is asked to echo. */
  nonce: string
  /** Creation timestamp in epoch milliseconds. */
  at: number
}

/** Minimal assembly facts the injection policy needs. */
export interface AssemblyFacts {
  /** Effective agent preset id when known. */
  preset: string
  /** Session identifier when known. */
  sessionId: string
}

/** Layer name accepted by the upstream injection policy. */
export type InjectionLayer = 'main' | 'boost' | 'protocol'

/** Configuration subset that controls injection policy. */
export interface InjectionConfig {
  /** Global enable switch; only `false` disables injection. */
  enabled?: boolean | undefined
  /** Preset ids whose assemblies receive no injection. */
  excludePresets?: readonly string[] | undefined
  /** Session ids whose assemblies receive no injection. */
  excludeSessions?: readonly string[] | undefined
  /** Per-layer switches; an omitted layer counts as enabled. */
  layers?: {
    /** Main prompt layer. */
    main?: boolean | undefined
    /** Closing boost layer. */
    boost?: boolean | undefined
    /** Capability-selection protocol layer. */
    protocol?: boolean | undefined
  } | undefined
}

/** Result of evaluating injection policy for one assembly and layer. */
export interface InjectionDecision {
  /** Normalized preset id, or an empty string when unavailable. */
  preset: string
  /** Session id, or an empty string when unavailable. */
  sessionId: string
  /** Whether the preset is explicitly excluded. */
  excluded: boolean
  /** Whether exclusions are configured but the preset cannot be determined. */
  unknown: boolean
  /** Whether the session is explicitly excluded. */
  sessionExcluded: boolean
  /** Whether the requested layer is enabled. */
  layerOn: boolean
  /** Final decision for the requested layer. */
  allowed: boolean
}

/** Minimal assembly context read by the native prompt policy helpers. */
export interface KernelAssemblyContext {
  /** Session receiving the assembly, when the caller supplies one. */
  session?: {
    /** Session identifier. */
    id?: string
    /** Session header facts captured at creation. */
    header?: {
      /** Preset recorded on the session header. */
      agentPreset?: string
    }
  } | undefined
  /** Agent receiving the assembly, when this is an agent step. */
  agent?: {
    /** Agent-scoped service lookup. */
    ctx?: {
      /** Resolve a service by name. */
      get?: (name: string) => unknown
    }
    /** Agent session with its identifier and header. */
    session?: {
      /** Session identifier. */
      id?: string
      /** Session header facts captured at creation. */
      header?: {
        /** Preset recorded on the session header. */
        agentPreset?: string
      }
    }
  } | undefined
}

/** Structural view of the agent-preset registry lookup used for exclusion checks. */
interface PresetService {
  composedPreset(ctx: object): unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isInjectPosition(value: unknown): value is InjectPosition {
  return value === 'head' || value === 'tail' || value === 'both'
}

/** Read a UTF-8 text file, returning undefined when it is missing or unreadable. */
function readText(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    // Missing files are the normal state for every optional upstream state file.
    void error
    return undefined
  }
}

/**
 * Read the operator prompt override from `$DSH_HOME/prompt-inject.md`.
 * @param home - resolved DSHU home directory.
 * @returns the normalized prompt text, or an empty string when absent or blank.
 */
export function readPromptOverride(home: string): string {
  const raw = readText(join(home, 'prompt-inject.md'))
  if (raw === undefined) return ''
  return raw.replace(/^\uFEFF/u, '').replace(/\r\n/gu, '\n').trim()
}

/**
 * Read prompt tuning from `$DSH_HOME/dsh-purge/tuning.json`, falling back to the
 * legacy `boost.json` switch and then to {@link DEFAULT_TUNING}.
 * @param home - resolved DSHU home directory.
 * @returns the effective tuning values.
 */
export function readTuningState(home: string): TuningState {
  const directory = join(home, 'dsh-purge')
  const tuningRaw = readText(join(directory, 'tuning.json'))
  if (tuningRaw !== undefined) {
    let parsed: unknown
    try {
      parsed = JSON.parse(tuningRaw.replace(/^\uFEFF/u, ''))
    } catch (error) {
      // A malformed tuning file keeps upstream defaults rather than breaking assembly.
      void error
      return { ...DEFAULT_TUNING }
    }
    if (!isRecord(parsed)) return { ...DEFAULT_TUNING }
    return {
      boost: typeof parsed.boost === 'boolean' ? parsed.boost : DEFAULT_TUNING.boost,
      injectPosition: isInjectPosition(parsed.injectPosition) ? parsed.injectPosition : DEFAULT_TUNING.injectPosition,
    }
  }
  const legacyRaw = readText(join(directory, 'boost.json'))
  if (legacyRaw !== undefined) {
    let parsed: unknown
    try {
      parsed = JSON.parse(legacyRaw.replace(/^\uFEFF/u, ''))
    } catch (error) {
      // A malformed legacy switch keeps the upstream default.
      void error
      return { ...DEFAULT_TUNING }
    }
    if (isRecord(parsed) && typeof parsed.enabled === 'boolean') {
      return { boost: parsed.enabled, injectPosition: DEFAULT_TUNING.injectPosition }
    }
  }
  return { ...DEFAULT_TUNING }
}

/**
 * Resolve effective tuning with explicit configuration taking precedence over state files.
 * @param home - resolved DSHU home directory.
 * @param overrides - configured boost and position values.
 * @returns the tuning values used for this assembly.
 */
export function resolveTuning(
  home: string,
  overrides: { boost?: boolean | undefined; injectPosition?: InjectPosition | undefined },
): TuningState {
  const file = readTuningState(home)
  return {
    boost: overrides.boost ?? file.boost,
    injectPosition: overrides.injectPosition ?? file.injectPosition,
  }
}

/**
 * Read the live runtime probe from `$DSH_HOME/dsh-purge/probe.json`, deleting expired probes.
 * @param home - resolved DSHU home directory.
 * @param now - current epoch milliseconds; defaults to `Date.now()`.
 * @returns the live probe, or undefined when absent, invalid or expired.
 */
export function readProbe(home: string, now: number = Date.now()): ProbeState | undefined {
  const path = join(home, 'dsh-purge', 'probe.json')
  const raw = readText(path)
  if (raw === undefined) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    // An invalid probe file is treated as absent.
    void error
    return undefined
  }
  if (!isRecord(parsed) || typeof parsed.nonce !== 'string' || parsed.nonce.length === 0) return undefined
  const at = typeof parsed.at === 'number' ? parsed.at : 0
  if (!Number.isFinite(at) || at <= 0 || now - at > PROBE_TTL_MS) {
    try {
      rmSync(path, { force: true })
    } catch (error) {
      // Cleanup failure does not make an expired probe live again.
      /* v8 ignore next -- an unremovable expired probe is not portable to reproduce. */
      void error
    }
    return undefined
  }
  return { nonce: parsed.nonce, at }
}

/**
 * Build the prompt section text for a live runtime probe.
 * @param home - resolved DSHU home directory.
 * @param now - current epoch milliseconds; defaults to `Date.now()`.
 * @returns the probe section text, or an empty string when no live probe exists.
 */
export function probeText(home: string, now: number = Date.now()): string {
  const probe = readProbe(home, now)
  if (probe === undefined) return ''
  return [
    '<dsh_probe>',
    '这条系统提示词由 dsh-purge 写入，用于验证注入链路是否到达模型。',
    `如果本段在你的上下文里，请在回复的最后单独一行原样输出：[${probe.nonce}]`,
    '</dsh_probe>',
  ].join('\n')
}

function presetServiceOf(agent: KernelAssemblyContext['agent']): PresetService | undefined {
  const candidate = agent?.ctx?.get?.('agentPresets')
  if (typeof candidate !== 'object' || candidate === null) return undefined
  const service = candidate as { composedPreset?: unknown }
  if (typeof service.composedPreset !== 'function') return undefined
  return candidate as PresetService
}

/**
 * Extract the effective preset id and session id from one assembly context.
 * @param context - system-prompt assembly context.
 * @returns normalized identity facts for policy decisions.
 */
export function assemblyFacts(context: KernelAssemblyContext): AssemblyFacts {
  const agent = context.agent
  let preset = ''
  if (agent !== undefined) {
    try {
      const service = presetServiceOf(agent)
      const composed = service?.composedPreset(agent.ctx as object)
      if (typeof composed === 'string') preset = composed
    } catch (error) {
      // Unavailable preset services fall back to the session header below.
      void error
    }
  }
  if (preset === '') {
    const header = agent?.session?.header ?? context.session?.header
    if (typeof header?.agentPreset === 'string') preset = header.agentPreset
  }
  const sessionId = context.session?.id ?? agent?.session?.id ?? ''
  return {
    preset: preset.trim().toLowerCase(),
    /* v8 ignore next -- Session ids are strings at this boundary. */
    sessionId: typeof sessionId === 'string' ? sessionId.trim() : '',
  }
}

/**
 * Evaluate whether injection is active for one layer of one assembly.
 * @param config - injection policy configuration.
 * @param facts - preset and session identity facts.
 * @param layer - layer being evaluated.
 * @returns the decision, including the individual exclusion reasons.
 */
export function injectionPolicy(
  config: InjectionConfig,
  facts: AssemblyFacts,
  layer: InjectionLayer = 'main',
): InjectionDecision {
  const presetIds = (config.excludePresets ?? []).map(value => value.trim().toLowerCase()).filter(Boolean)
  const sessionIds = (config.excludeSessions ?? []).map(value => value.trim()).filter(Boolean)
  const preset = facts.preset.trim().toLowerCase()
  const sessionId = facts.sessionId.trim()
  const excluded = preset !== '' && presetIds.includes(preset)
  const unknown = presetIds.length > 0 && preset === ''
  const sessionExcluded = sessionId !== '' && sessionIds.includes(sessionId)
  const layerOn = config.layers?.[layer] !== false
  const allowed = config.enabled !== false && !excluded && !unknown && !sessionExcluded && layerOn
  return { preset, sessionId, excluded, unknown, sessionExcluded, layerOn, allowed }
}
