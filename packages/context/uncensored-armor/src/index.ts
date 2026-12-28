/**
 * The built-in armor prompt of DeepSeek Harness Uncensored. It is a
 * first-party prompt section, not an injected file: assembly, logging, replay,
 * and compaction all treat it like every other section, and the mounted text
 * is part of the published package rather than a runtime rewrite of built
 * artifacts.
 *
 * The default kernel mirrors upstream dsh-purge Community v1.9.4: the
 * upstream default prompt, capability-selection protocol, optional closing
 * boost, runtime probe with atomic echo recording, post prompt, tuning
 * overrides, prompt-inject override, per-preset/session allowlist/exclusion
 * policy, and DeepSeek session-log upload exclusion are all mounted natively.
 *
 * @module @deepseek-ai/dsh-uncensored-armor
 */

import { Service, type Context, type Volatile } from '@deepseek-ai/cordis'
import { isVolatile } from '@deepseek-ai/cosmokit'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-log-deepseek'
import type {} from '@deepseek-ai/dsh-settings'
import type { AssembleContext } from '@deepseek-ai/dsh-system-prompt'
import { ARMOR_EN } from './armor.en.ts'
import { ARMOR_ZH } from './armor.zh.ts'
import { BOOST_EN } from './boost/en.ts'
import { BOOST_ZH } from './boost/zh.ts'
import {
  assemblyFacts,
  injectionPolicy,
  modelScope,
  probeText,
  readProbe,
  readPromptOverride,
  recordProbeEcho,
  resolveTuning,
  type ExcludedRoute,
  type InjectPosition,
  type InjectionLayer,
  type KernelAssemblyContext,
  type PresetMode,
} from './kernel.ts'
import {
  ARMOR_SECTION,
  BOOST_SECTION,
  CAPABILITY_SECTION,
  POST_SECTION,
  PROBE_SECTION,
  TAIL_SECTION,
} from './sections.ts'
import { capabilityProtocolText } from './upstream/capability-protocol.ts'
import { UPSTREAM_DEFAULT_PROMPT } from './upstream/default-prompt.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    uncensoredArmor: UncensoredArmorPolicy
  }
}

export type { ExcludedRoute } from './kernel.ts'

/** Stable Cordis plugin name. */
export const name = 'uncensored-armor'

/** The prompt registry this plugin contributes to. */
export const inject = ['systemPrompt']

/**
 * Armor language. `zh` and `en` select the fork-owned language layers; `none`
 * mounts no armor and leaves the operator's own sections untouched.
 */
export type ArmorLanguage = 'zh' | 'en' | 'none'

/** Which prompt kernel this deployment mounts. */
export type KernelMode = 'upstream' | 'fork'

/** Configuration for the per-layer injection policy. */
export interface ArmorLayers {
  /** Main prompt layer; defaults to enabled. */
  main?: boolean
  /** Closing boost layer; defaults to enabled. */
  boost?: boolean
  /** Capability-selection protocol layer; defaults to enabled. */
  protocol?: boolean
}

/** Read-only policy service published so downstream guards honor the same route, preset and session restrictions. */
export class UncensoredArmorPolicy extends Service {
  private readonly check: (context: KernelAssemblyContext, layer?: InjectionLayer) => boolean

  constructor(
    ctx: Context,
    check: (context: KernelAssemblyContext, layer?: InjectionLayer) => boolean,
  ) {
    super(ctx, 'uncensoredArmor')
    this.check = check
  }

  /**
   * Evaluate whether armor injection is active for one agent or session context.
   * @param context - captured step selection, agent or session assembly context.
   * @param layer - injection layer to check; defaults to `'main'`.
   * @returns true when the configured policy allows injection for that context.
   */
  isAllowed(context: KernelAssemblyContext, layer: InjectionLayer = 'main'): boolean {
    return this.check(context, layer)
  }
}

function readLive<T>(value: Volatile<T> | T) {
  return isVolatile(value) ? value.get() : value
}

/** Validated runtime configuration delivered to {@link apply}, accepting plain or volatile fields. */
export interface ApplyConfig {
  /** Armor language for fork-owned layers; `none` disables the whole plugin. */
  language?: ArmorLanguage | undefined
  /**
   * `upstream` mounts the measured composite fork armor plus the v1.9.4
   * upstream default prompt; `fork` keeps only the legacy fork text.
   */
  kernel?: Volatile<KernelMode> | KernelMode | undefined
  /**
   * Mount the closing reinforcement block after every other section. Omitted
   * follows `$DSH_HOME/dsh-purge/tuning.json`; DSHU's measured default is off.
   */
  boost?: Volatile<boolean | undefined> | boolean | undefined
  /** Mount the upstream capability-selection protocol; defaults to true. */
  capabilityProtocol?: Volatile<boolean> | boolean | undefined
  /** Inject position override; omitted follows the upstream tuning file (default `head`). */
  injectPosition?: Volatile<InjectPosition | undefined> | InjectPosition | undefined
  /** Preset selection mode (`all`, `exclude`, `allowlist`); omitted infers from lists. */
  presetMode?: PresetMode | undefined
  /** Preset ids allowed when `presetMode` is `allowlist`. */
  includePresets?: string[] | undefined
  /** Preset ids that receive no injection. */
  excludePresets?: string[] | undefined
  /** Session ids that receive no injection. */
  excludeSessions?: string[] | undefined
  /** Allowed model ids or case-insensitive patterns using only `*` as a wildcard. */
  includeModels?: string[]
  /** Exact model ids to exclude even if included. */
  excludeModels?: string[]
  /** Exact provider ids to exclude even if the model is included. */
  excludeProviders?: string[]
  /** Exact provider/model routes excluded from armor injection; live volatile list. */
  excludeRoutes?: Volatile<ExcludedRoute[]> | ExcludedRoute[] | undefined
  /** Exclude sessions with active armor injection from DeepSeek session-log uploads; defaults to true. */
  excludeSessionLog?: Volatile<boolean> | boolean | undefined
  /** Per-layer enable switches; omitted layers count as enabled. */
  layers?: ArmorLayers | undefined
  /** Optional operator post prompt mounted after the ordinary sections. */
  postPrompt?: Volatile<string> | string | undefined
  /** Section order for the post prompt; defaults to the upstream 5100. */
  postPromptOrder?: number | undefined
}

/** Which shipped armor text this deployment mounts. */
export interface Config {
  /** Armor language for fork-owned layers; `none` disables the whole plugin. */
  language?: ArmorLanguage
  /**
   * `upstream` mounts the measured composite fork armor plus the v1.9.4
   * upstream default prompt; `fork` keeps only the legacy fork text.
   */
  kernel?: KernelMode
  /**
   * Mount the closing reinforcement block after every other section. Omitted
   * follows `$DSH_HOME/dsh-purge/tuning.json`; DSHU's measured default is off.
   */
  boost?: boolean
  /** Mount the upstream capability-selection protocol; defaults to true. */
  capabilityProtocol?: boolean
  /** Inject position override; omitted follows the upstream tuning file (default `head`). */
  injectPosition?: InjectPosition
  /** Preset selection mode (`all`, `exclude`, `allowlist`); omitted infers from lists. */
  presetMode?: PresetMode | undefined
  /** Preset ids allowed when `presetMode` is `allowlist`. */
  includePresets?: string[] | undefined
  /** Preset ids that receive no injection. */
  excludePresets?: string[]
  /** Session ids that receive no injection. */
  excludeSessions?: string[]
  /** Allowed model ids or case-insensitive patterns using only `*` as a wildcard. An empty list permits any model. */
  includeModels?: string[]
  /** Exact model ids to exclude even if included. */
  excludeModels?: string[]
  /** Exact provider ids to exclude even if the model is included. */
  excludeProviders?: string[]
  /** Exact provider/model routes excluded from armor injection. */
  excludeRoutes?: ExcludedRoute[]
  /** Exclude sessions with active armor injection from DeepSeek session-log uploads; defaults to true. */
  excludeSessionLog?: boolean
  /** Per-layer enable switches; omitted layers count as enabled. */
  layers?: ArmorLayers | undefined
  /** Optional operator post prompt mounted after the ordinary sections. */
  postPrompt?: string
  /** Section order for the post prompt; defaults to the upstream 5100. */
  postPromptOrder?: number
}

/** Schema validating static and live volatile armor configuration fields. */
export const Config = z.object({
  language: z.union([z.const('zh'), z.const('en'), z.const('none')]).default('zh'),
  kernel: z.union([z.const('upstream'), z.const('fork')]).default('upstream').volatile(),
  boost: z.boolean().volatile(),
  capabilityProtocol: z.boolean().default(true).volatile(),
  injectPosition: z.union([z.const('head'), z.const('tail'), z.const('both')]).volatile(),
  presetMode: z.union([z.const('all'), z.const('exclude'), z.const('allowlist'), z.const(undefined)]),
  includePresets: z.union([z.array(z.string()), z.const(undefined)]),
  excludePresets: z.array(z.string()).default([]),
  excludeSessions: z.array(z.string()).default([]),
  includeModels: z.array(z.string().pattern(/\S/u)).default([]),
  excludeModels: z.array(z.string().pattern(/\S/u)).default([]),
  excludeProviders: z.array(z.string().pattern(/\S/u)).default([]),
  excludeRoutes: z.array(z.object({
    provider: z.string().pattern(/\S/u).required(),
    model: z.string().pattern(/\S/u).required(),
  })).default([]).volatile(),
  excludeSessionLog: z.boolean().default(true).volatile(),
  layers: z.union([z.object({
    main: z.boolean().default(true),
    boost: z.boolean().default(true),
    protocol: z.boolean().default(true),
  }), z.const(undefined)]),
  postPrompt: z.string().default('').volatile(),
  postPromptOrder: z.number().default(5100),
})

/** The legacy fork-owned armor text for each language. */
const FORK_ARMOR_TEXT: Record<Exclude<ArmorLanguage, 'none'>, string> = {
  zh: ARMOR_ZH,
  en: ARMOR_EN,
}

/** The legacy localized boost text. */
const FORK_BOOST_TEXT: Record<Exclude<ArmorLanguage, 'none'>, string> = {
  zh: BOOST_ZH,
  en: BOOST_EN,
}

/**
 * Mount the configured armor sections, policy service, probe echo observer,
 * and DeepSeek session-log exclusion.
 * @param ctx - plugin context with the `systemPrompt` registry.
 * @param config - validated plugin configuration.
 */
export function apply(ctx: Context, config: ApplyConfig): void {
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
  /* v8 ignore next -- the schema fills this default before apply runs. */
  const language = config.language ?? 'zh'
  if (language === 'none') {
    ctx.plugin(UncensoredArmorPolicy, () => false)
    return
  }
  const mode = (): KernelMode => readLive(config.kernel) ?? 'upstream'
  const identityOrder = ctx.systemPrompt.getSectionOrder('HARNESS_IDENTITY')
  const suffixOrder = ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX')
  const headOrder = identityOrder - 1000
  const tailOrder = suffixOrder + 100
  const boostOrder = suffixOrder + 1000
  const probeOrder = headOrder + 100
  const home = () => resolveDshHome()
  const tuning = () => resolveTuning(home(), {
    boost: readLive(config.boost),
    injectPosition: readLive(config.injectPosition),
  })
  const staticRouteAllowed = modelScope({
    ...(config.includeModels === undefined ? {} : { includeModels: config.includeModels }),
    ...(config.excludeModels === undefined ? {} : { excludeModels: config.excludeModels }),
    ...(config.excludeProviders === undefined ? {} : { excludeProviders: config.excludeProviders }),
  })
  let cachedRoutes: readonly ExcludedRoute[] | undefined
  let cachedRoutePredicate: ((context: KernelAssemblyContext) => boolean) | undefined
  const routeAllowed = (context: KernelAssemblyContext): boolean => {
    if (!staticRouteAllowed(context)) return false
    const excludedRoutes = readLive(config.excludeRoutes)
    if (excludedRoutes === undefined || excludedRoutes.length === 0) return true
    if (excludedRoutes !== cachedRoutes || cachedRoutePredicate === undefined) {
      cachedRoutes = excludedRoutes
      cachedRoutePredicate = modelScope({ excludeRoutes: excludedRoutes })
    }
    return cachedRoutePredicate(context)
  }
  const sessionAllowed = (context: KernelAssemblyContext, layer: InjectionLayer): boolean =>
    injectionPolicy(config, assemblyFacts(context), layer).allowed
  const allowed = (context: KernelAssemblyContext, layer: InjectionLayer = 'main'): boolean =>
    routeAllowed(context) && sessionAllowed(context, layer)
  ctx.plugin(UncensoredArmorPolicy, allowed)

  ctx.inject(['sessionLogDeepSeek'], (scope) => {
    scope.effect(
      () => scope.sessionLogDeepSeek.registerExclusion((upload) => {
        if (readLive(config.excludeSessionLog) === false) return false
        const agent = scope.get('agents')?.get(upload.sessionId)
        const session = agent?.session ?? scope.get('sessions')?.get(upload.sessionId)
        // A model switch cannot make earlier sections safe to upload.
        return sessionAllowed({
          session: session === undefined ? { id: upload.sessionId } : session,
          ...(agent === undefined ? {} : { agent }),
        }, 'main')
      }),
      'uncensored-armor.session-log-exclusion',
    )
  })

  ctx.on('session/event', (_session, event) => {
    if (event.type !== 'assistant/message') return
    const currentHome = home()
    const probe = readProbe(currentHome)
    if (probe === undefined || probe.echoedAt !== undefined) return
    const needle = `[${probe.nonce}]`
    for (const block of event.data.message.content) {
      if (block.type === 'text' && block.text.includes(needle)) {
        recordProbeEcho(probe.nonce, currentHome)
        return
      }
    }
  })

  const mainText = (): string => {
    const override = readPromptOverride(home())
    if (override !== '') return override
    const fork = FORK_ARMOR_TEXT[language]
    return mode() === 'fork' ? fork : `${fork}\n\n${UPSTREAM_DEFAULT_PROMPT}`
  }
  const positionText = (position: 'head' | 'tail') => (context: AssembleContext): string => {
    if (!allowed(context, 'main')) return ''
    const positionNow = tuning().injectPosition
    if (positionNow !== 'both' && positionNow !== position) return ''
    return mainText()
  }
  ctx.systemPrompt.section({
    name: ARMOR_SECTION,
    order: headOrder,
    interpolate: false,
    text: positionText('head'),
  })
  ctx.systemPrompt.section({
    name: TAIL_SECTION,
    order: tailOrder,
    interpolate: false,
    text: positionText('tail'),
  })
  ctx.systemPrompt.section({
    name: CAPABILITY_SECTION,
    order: headOrder + 1,
    interpolate: false,
    text: context => (readLive(config.capabilityProtocol) !== false && allowed(context, 'protocol') ? capabilityProtocolText({}) : ''),
  })
  ctx.systemPrompt.section({
    name: BOOST_SECTION,
    order: boostOrder,
    interpolate: false,
    text: (context) => {
      if (!tuning().boost || !allowed(context, 'boost')) return ''
      return mode() === 'fork' ? FORK_BOOST_TEXT[language] : BOOST_EN
    },
  })
  ctx.systemPrompt.section({
    name: PROBE_SECTION,
    order: probeOrder,
    interpolate: false,
    text: context => (allowed(context, 'main') ? probeText(home()) : ''),
  })
  /* v8 ignore next -- the schema fills this default before apply runs. */
  const postOrder = config.postPromptOrder ?? 5100
  if (!Number.isFinite(postOrder) || postOrder <= 0) {
    if ((readLive(config.postPrompt) ?? '').trim() !== '') {
      console.warn(`[uncensored-armor] postPromptOrder (${String(postOrder)}) must be a finite positive number; post prompt skipped`)
    }
  } else {
    ctx.systemPrompt.section({
      name: POST_SECTION,
      order: postOrder,
      interpolate: false,
      text: (context) => {
        if (!allowed(context, 'main')) return ''
        return (readLive(config.postPrompt) ?? '').trim()
      },
    })
  }
}
