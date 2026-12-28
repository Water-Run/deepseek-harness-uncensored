/**
 * Native parity helpers for the dsh-purge Community prompt kernel. They mirror the
 * upstream tuning, prompt-override, probe, echo recording, and per-preset/session
 * injection policy without depending on the upstream plugin shell.
 *
 * @module
 */

import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { ModelSelection } from '@deepseek-ai/dsh-agent'

/** Injection position relative to the rest of the system prompt. */
export type InjectPosition = 'head' | 'tail' | 'both'

/** Preset selection policy for injection. */
export type PresetMode = 'all' | 'exclude' | 'allowlist'

/** Reasoning effort accepted by tuning-driven refusal rescue. */
export type RetryEffort = '' | 'off' | 'low' | 'medium' | 'high' | 'max'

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

/** Optional refusal-retry overrides read from `$DSH_HOME/dsh-purge/tuning.json`. */
export interface RefusalTuningState {
  /** Explicit refusal-retry enable switch when declared in tuning.json. */
  refusalRetry?: boolean
  /** Explicit decompose-arm switch when declared in tuning.json. */
  refusalDecompose?: boolean
  /** Explicit seed-arm switch when declared in tuning.json. */
  refusalSeed?: boolean
  /** Explicit reasoning effort for refusal rescue when declared in tuning.json. */
  refusalRetryEffort?: RetryEffort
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
  /** ISO-8601 timestamp recorded when assistant text echoed this nonce. */
  echoedAt?: string
  /** Process identifier that recorded the echo. */
  echoPid?: number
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
  /** Preset selection mode; omitted infers allowlist, exclude, or all. */
  presetMode?: PresetMode | undefined
  /** Preset ids permitted when `presetMode` is `allowlist`. */
  includePresets?: readonly string[] | undefined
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
  /** Whether the preset is explicitly excluded or absent from the allowlist. */
  excluded: boolean
  /** Whether a preset policy is active but the preset cannot be determined. */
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
  /** Frozen step route. It takes precedence over a later change to the agent's selection. */
  modelSelection?: Readonly<ModelSelection> | undefined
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
    /** The agent's own selection outside step assembly. */
    model?: { current(): Readonly<ModelSelection> | undefined }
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

/** Match literal segments in order. Only an asterisk can stand for arbitrary text. */
function modelMatcher(pattern: string): (model: string) => boolean {
  const normalized = pattern.trim().toLowerCase()
  const first = normalized.indexOf('*')
  if (first < 0) return model => model === normalized
  const last = normalized.lastIndexOf('*')
  const prefix = normalized.slice(0, first)
  const suffix = normalized.slice(last + 1)
  const parts = normalized.slice(first + 1, last).split('*').filter(Boolean)
  return (model) => {
    if (!model.startsWith(prefix) || !model.endsWith(suffix)) return false
    let offset = prefix.length
    for (const part of parts) {
      const found = model.indexOf(part, offset)
      if (found < 0) return false
      offset = found + part.length
    }
    return offset <= model.length - suffix.length
  }
}

/** One exact provider/model route excluded from armor injection. */
export interface ExcludedRoute {
  /** Provider route id. */
  readonly provider: string
  /** Provider-owned model id. */
  readonly model: string
}

/**
 * Compile the optional model and provider restrictions once for the mounted profile.
 * @param config - Validated lists. Model inclusions support `*`, exclusions use exact identifiers.
 * @returns A route predicate that requires every restricted identifier to be known.
 */
export function modelScope(config: {
  includeModels?: readonly string[]
  excludeModels?: readonly string[]
  excludeProviders?: readonly string[]
  excludeRoutes?: readonly ExcludedRoute[]
}): (context: KernelAssemblyContext) => boolean {
  const patterns = (config.includeModels ?? []).map(modelMatcher)
  const providers = new Set(normalizeIds(config.excludeProviders, false))
  const models = new Set(normalizeIds(config.excludeModels, false))
  const routes = new Set(
    (config.excludeRoutes ?? [])
      .map(entry => [entry.provider.trim(), entry.model.trim()] as const)
      .filter(([provider, model]) => provider.length > 0 && model.length > 0)
      .map(([provider, model]) => `${provider}\0${model}`),
  )
  const checkModel = patterns.length > 0 || models.size > 0
  if (!checkModel && providers.size === 0 && routes.size === 0) return () => true
  return (context) => {
    const selection = context.modelSelection ?? context.agent?.model?.current()
    if (!selection) return false
    const provider = selection.provider.trim()
    if ((providers.size > 0 || routes.size > 0) && (!provider || providers.has(provider))) return false
    const model = selection.model.trim()
    if ((checkModel || routes.size > 0) && (!model || models.has(model))) return false
    if (routes.size > 0 && routes.has(`${provider}\0${model}`)) return false
    const normalized = model.toLowerCase()
    return patterns.length === 0 || patterns.some(matches => matches(normalized))
  }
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

function isRetryEffort(value: string): value is RetryEffort {
  return value === '' || value === 'off' || value === 'low' || value === 'medium' || value === 'high' || value === 'max'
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

/** Parse a JSON object file with BOM stripping, returning undefined on missing or malformed input. */
function readJsonRecord(path: string): Record<string, unknown> | undefined {
  const raw = readText(path)
  if (raw === undefined) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/u, ''))
  } catch (error) {
    // Malformed optional state files keep defaults rather than breaking assembly.
    void error
    return undefined
  }
  return isRecord(parsed) ? parsed : undefined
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
  const tuningPath = join(directory, 'tuning.json')
  if (readText(tuningPath) !== undefined) {
    const parsed = readJsonRecord(tuningPath)
    if (parsed === undefined) return { ...DEFAULT_TUNING }
    return {
      boost: typeof parsed.boost === 'boolean' ? parsed.boost : DEFAULT_TUNING.boost,
      injectPosition: isInjectPosition(parsed.injectPosition) ? parsed.injectPosition : DEFAULT_TUNING.injectPosition,
    }
  }
  const legacy = readJsonRecord(join(directory, 'boost.json'))
  if (legacy !== undefined && typeof legacy.enabled === 'boolean') {
    return { boost: legacy.enabled, injectPosition: DEFAULT_TUNING.injectPosition }
  }
  return { ...DEFAULT_TUNING }
}

/**
 * Read optional refusal-retry overrides from `$DSH_HOME/dsh-purge/tuning.json`.
 * Omitted fields remain undefined so deployment defaults remain in effect.
 * @param home - resolved DSHU home directory.
 * @returns normalized refusal-retry overrides declared by tuning.json.
 */
export function readRefusalTuning(home: string): RefusalTuningState {
  const parsed = readJsonRecord(join(home, 'dsh-purge', 'tuning.json'))
  if (parsed === undefined) return {}
  const state: RefusalTuningState = {}
  if (typeof parsed.refusalRetry === 'boolean') state.refusalRetry = parsed.refusalRetry
  if (typeof parsed.refusalDecompose === 'boolean') state.refusalDecompose = parsed.refusalDecompose
  if (typeof parsed.refusalSeed === 'boolean') state.refusalSeed = parsed.refusalSeed
  if (typeof parsed.refusalRetryEffort === 'string') {
    const normalized = parsed.refusalRetryEffort.trim().toLowerCase()
    if (isRetryEffort(normalized)) state.refusalRetryEffort = normalized
  }
  return state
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
 * Compute the per-nonce probe echo path under `$DSH_HOME/dsh-purge`.
 * @param home - resolved DSHU home directory.
 * @param nonce - probe nonce string.
 * @returns absolute path of the nonce's echo record.
 */
export function probeEchoPath(home: string, nonce: string): string {
  const key = createHash('sha256').update(nonce).digest('hex').slice(0, 24)
  return join(home, 'dsh-purge', `probe-echo-${key}.json`)
}

/**
 * Create a new live runtime probe in `$DSH_HOME/dsh-purge/probe.json`.
 * @param home - resolved DSHU home directory.
 * @param now - creation epoch milliseconds; defaults to `Date.now()`.
 * @returns the created probe state.
 */
export function createProbe(home: string, now: number = Date.now()): ProbeState {
  const nonce = `purge-${randomBytes(4).toString('hex')}`
  const probePath = join(home, 'dsh-purge', 'probe.json')
  mkdirSync(dirname(probePath), { recursive: true, mode: 0o700 })
  rmSync(probeEchoPath(home, nonce), { force: true })
  writeFileSync(probePath, JSON.stringify({ nonce, at: now }, null, 2), { encoding: 'utf8', mode: 0o600 })
  return { nonce, at: now }
}

/**
 * Read the live runtime probe from `$DSH_HOME/dsh-purge/probe.json`, deleting expired probes.
 * Includes recorded echo metadata when present.
 * @param home - resolved DSHU home directory.
 * @param now - current epoch milliseconds; defaults to `Date.now()`.
 * @returns the live probe, or undefined when absent, invalid or expired.
 */
export function readProbe(home: string, now: number = Date.now()): ProbeState | undefined {
  const path = join(home, 'dsh-purge', 'probe.json')
  const parsed = readJsonRecord(path)
  if (parsed === undefined || typeof parsed.nonce !== 'string' || parsed.nonce.length === 0) return undefined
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
  const state: ProbeState = { nonce: parsed.nonce, at }
  if (typeof parsed.echoed_at === 'string' && parsed.echoed_at.length > 0) {
    state.echoedAt = parsed.echoed_at
  }
  if (typeof parsed.echo_pid === 'number' && Number.isInteger(parsed.echo_pid) && parsed.echo_pid > 0) {
    state.echoPid = parsed.echo_pid
  }
  if (state.echoedAt === undefined) {
    const echo = readJsonRecord(probeEchoPath(home, parsed.nonce))
    if (echo !== undefined && echo.nonce === parsed.nonce && typeof echo.echoed_at === 'string' && echo.echoed_at.length > 0) {
      state.echoedAt = echo.echoed_at
      if (typeof echo.echo_pid === 'number' && Number.isInteger(echo.echo_pid) && echo.echo_pid > 0) {
        state.echoPid = echo.echo_pid
      }
    }
  }
  return state
}

/**
 * Record atomically that assistant text echoed the active runtime probe nonce.
 * Never stores assistant prose or reasoning.
 * @param nonce - exact nonce observed in assistant text.
 * @param home - resolved DSHU home directory.
 * @param now - observation epoch milliseconds; defaults to `Date.now()`.
 * @returns true when the echo record was written for a live matching probe.
 */
export function recordProbeEcho(nonce: string, home: string, now: number = Date.now()): boolean {
  const probe = readProbe(home, now)
  if (probe === undefined || probe.nonce !== nonce) return false
  const target = probeEchoPath(home, nonce)
  const tmp = `${target}.${String(process.pid)}.${randomBytes(4).toString('hex')}.tmp`
  try {
    mkdirSync(dirname(target), { recursive: true, mode: 0o700 })
    writeFileSync(tmp, JSON.stringify({
      nonce: probe.nonce,
      at: probe.at,
      echoed_at: new Date(now).toISOString(),
      echo_pid: process.pid,
    }, null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    renameSync(tmp, target)
    return true
  } catch (error) {
    /* v8 ignore start -- atomic filesystem failure is not portably reproducible in unit tests. */
    void error
    try {
      rmSync(tmp, { force: true })
    } catch (cleanupError) {
      void cleanupError
    }
    return false
    /* v8 ignore stop */
  }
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

function normalizeIds(values: readonly string[] | undefined, lower: boolean): string[] {
  return (values ?? [])
    .map(value => (lower ? value.trim().toLowerCase() : value.trim()))
    .filter(Boolean)
}

/**
 * Determine the effective preset-selection mode from configuration.
 * @param config - injection policy configuration.
 * @returns `'allowlist'`, `'exclude'`, or `'all'`.
 */
export function resolvePresetMode(config: InjectionConfig): PresetMode {
  if (config.presetMode !== undefined) return config.presetMode
  if (config.includePresets !== undefined) return 'allowlist'
  return normalizeIds(config.excludePresets, true).length > 0 ? 'exclude' : 'all'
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
  const mode = resolvePresetMode(config)
  const sessionIds = normalizeIds(config.excludeSessions, false)
  const preset = facts.preset.trim().toLowerCase()
  const sessionId = facts.sessionId.trim()
  let excluded = false
  let unknown = false
  if (mode === 'allowlist') {
    const includeIds = normalizeIds(config.includePresets, true)
    unknown = preset === ''
    excluded = preset !== '' && !includeIds.includes(preset)
  } else if (mode === 'exclude') {
    const excludeIds = normalizeIds(config.excludePresets, true)
    unknown = excludeIds.length > 0 && preset === ''
    excluded = preset !== '' && excludeIds.includes(preset)
  }
  const sessionExcluded = sessionId !== '' && sessionIds.includes(sessionId)
  const layerOn = config.layers?.[layer] !== false
  const allowed = config.enabled !== false && !excluded && !unknown && !sessionExcluded && layerOn
  return { preset, sessionId, excluded, unknown, sessionExcluded, layerOn, allowed }
}
