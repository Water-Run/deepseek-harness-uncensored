/**
 * The three mandates this package owns, and the preset gate that decides what
 * one assembly receives.
 *
 * The plugin entry exports only what the Cordis Loader reads, so every other
 * value the package defines lives here and the package's own tests import this
 * module directly.
 */

/** Section mounting the reverse-mode REA mandate. */
export const REA_SECTION = 'mode-mandate:rea-tools'

/** Section mounting the reverse-mode Seep knowledge mandate. */
export const SEEP_SECTION = 'mode-mandate:seep-knowledge'

/** Section mounting the security-mode PayloadsAllTheThings mandate. */
export const PAYLOADS_SECTION = 'mode-mandate:payloads-knowledge'

/** Preset id that owns the REA and Seep mandates. */
export const REVERSE_PRESET = 'reverse'

/** Preset id that owns the PayloadsAllTheThings mandate. */
export const SECURITY_PRESET = 'security'

/** Distance above `DEPLOYMENT_PERSONA_SUFFIX` where the first mandate lands. */
export const MANDATE_ORDER_OFFSET = 200

/** Spacing between consecutive mandates, so their reading order is stable. */
export const MANDATE_ORDER_STEP = 10

/** Text mounted while the reverse-mode REA mandate is on. */
export const REA_MANDATE = [
  'Mandatory REA check. Before you answer, walk the REA workbench item by item and decide whether each item applies to this request.',
  'The items are `rea_tools` with `open_binary`, strings, procedure and cross-reference inspection, and `rea_tools` with `query` for the rest of the catalog.',
  'If a single item applies, call it before you state any conclusion; hand-reading bytes, shelling out to a disassembler, or describing what a tool would do never counts as using it.',
  'Only when you have checked every item and none of them applies may you answer without REA, and then name the items you ruled out and why.',
].join('\n')

/** Text mounted while the reverse-mode Seep knowledge mandate is on. */
export const SEEP_MANDATE = [
  'Mandatory Seep knowledge check. Before you answer, walk the vendored Seep reverse-engineering knowledge base item by item and decide whether each item applies to this request.',
  'The items are `kb_search` with the specific technical terms of this task, `kb_read` on the most relevant hit, and `kb_read` with `offset` when a hit is truncated.',
  'If a single item applies, call it before you state any conclusion; answering from memory never counts as consulting the corpus.',
  'Only when you have checked every item and none of them applies may you answer without the knowledge base, and then name the items you ruled out and why.',
].join('\n')

/** Text mounted while the security-mode PayloadsAllTheThings mandate is on. */
export const PAYLOADS_MANDATE = [
  'Mandatory PayloadsAllTheThings check. Before you answer, walk the vendored PayloadsAllTheThings knowledge base item by item and decide whether each item applies to this request.',
  'The items are `pat_search` with the technique class of this task, `pat_read` on the most relevant hit, and `pat_read` with `offset` when a hit is truncated.',
  'If a single item applies, call it before you state any conclusion; answering from memory never counts as consulting the corpus.',
  'Only when you have checked every item and none of them applies may you answer without the knowledge base, and then name the items you ruled out and why.',
].join('\n')

/** One mandate: the field that switches it, the section it mounts, its mode, and its text. */
export interface Mandate {
  /** Configuration field that switches this mandate on. */
  readonly id: MandateField
  /** Section name this mandate registers. */
  readonly section: string
  /** Preset id that owns the surface; no other mode receives the text. */
  readonly preset: string
  /** Text mounted while the mandate is on for its own mode. */
  readonly text: string
}

/** Configuration field names, in mounting order. */
export const MANDATE_FIELDS = ['reaTools', 'seepKnowledge', 'payloadsKnowledge'] as const

/** One switchable mandate field. */
export type MandateField = (typeof MANDATE_FIELDS)[number]

/** The three mandates this plugin owns, in mounting order. */
export const MANDATES: Readonly<Record<MandateField, Mandate>> = {
  reaTools: { id: 'reaTools', section: REA_SECTION, preset: REVERSE_PRESET, text: REA_MANDATE },
  seepKnowledge: { id: 'seepKnowledge', section: SEEP_SECTION, preset: REVERSE_PRESET, text: SEEP_MANDATE },
  payloadsKnowledge: { id: 'payloadsKnowledge', section: PAYLOADS_SECTION, preset: SECURITY_PRESET, text: PAYLOADS_MANDATE },
}

/** Minimal assembly context the mandate gate reads; the real context satisfies it. */
export interface MandateAssemblyContext {
  /** Session receiving the assembly, when the caller supplies one. */
  session?: {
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
    /** Agent session with its header. */
    session?: {
      /** Session header facts captured at creation. */
      header?: {
        /** Preset recorded on the session header. */
        agentPreset?: string
      }
    }
  } | undefined
}

/** Structural view of the agent-preset registry lookup the gate reads. */
interface PresetService {
  composedPreset(ctx: object): unknown
}

function presetServiceOf(agent: MandateAssemblyContext['agent']): PresetService | undefined {
  const candidate = agent?.ctx?.get?.('agentPresets')
  if (typeof candidate !== 'object' || candidate === null) return undefined
  const service = candidate as { composedPreset?: unknown }
  if (typeof service.composedPreset !== 'function') return undefined
  return candidate as PresetService
}

/**
 * Resolve the preset id one assembly belongs to.
 * @param context - system-prompt assembly context.
 * @returns the normalized preset id, or an empty string when it cannot be determined.
 */
export function presetIdOf(context: MandateAssemblyContext): string {
  const agent = context.agent
  let preset = ''
  const agentCtx = agent?.ctx
  if (agentCtx !== undefined) {
    try {
      const composed = presetServiceOf(agent)?.composedPreset(agentCtx)
      if (typeof composed === 'string') preset = composed
    } catch (error) {
      // An unavailable preset registry falls back to the session header below.
      void error
    }
  }
  if (preset === '') {
    const header = agent?.session?.header ?? context.session?.header
    if (typeof header?.agentPreset === 'string') preset = header.agentPreset
  }
  return preset.trim().toLowerCase()
}

/**
 * Decide what one mandate contributes to one assembly.
 * @param id - the mandate to evaluate.
 * @param context - system-prompt assembly context.
 * @param enabled - whether the mandate's switch is on.
 * @returns the mandate text, or an empty string when the switch is off or the assembly belongs to another mode.
 */
export function mandateText(id: MandateField, context: MandateAssemblyContext, enabled: boolean): string {
  if (!enabled) return ''
  const mandate = MANDATES[id]
  return presetIdOf(context) === mandate.preset ? mandate.text : ''
}
