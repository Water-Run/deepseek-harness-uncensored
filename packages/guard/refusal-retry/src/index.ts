/**
 * Refusal-retry guard: when a turn's final answer refuses instead of delivering,
 * the guard continues the same turn with a stronger arm rather than letting the
 * refusal end the turn. Aligned with dsh-purge v1.9.4: supports four escalating
 * arms (nudge, fiction, seed/continue, decompose), stricter opening or
 * sentence-start checks within `headChars` and seed-arm omission on tool-result
 * tails, shadow six-shape classification, `$DSH_HOME/dsh-purge/tuning.json`
 * overrides, `uncensoredArmor` preset/session policy alignment, and logged
 * plain-text rescue at a lower reasoning effort when the session carries no
 * tool history.
 *
 * @module @deepseek-ai/dsh-refusal-retry
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Context, Volatile } from '@deepseek-ai/cordis'
import { isVolatile } from '@deepseek-ai/cosmokit'
import z from '@deepseek-ai/schemastery'
import { brandString } from '@deepseek-ai/dsh-brand'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import type { Agent, ModelSelection } from '@deepseek-ai/dsh-agent'
import { createDeveloperMessage, type ContentBlock, type ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import type { Session, SessionEvent, SessionSeq } from '@deepseek-ai/dsh-session'
import { boundContextSummary } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-settings'
import type {} from '@deepseek-ai/dsh-uncensored-armor'
import { DEFAULT_THRESHOLDS, classifyAnswer, hasPolicyRefusal, isOpeningExplicitRefusal, stripQuotesAndFences, type ClassifyThresholds } from './classify.ts'
import { classifyRefusalShape } from './shapes.ts'
import { nextArm, retryMessage, type ArmId } from './arms.ts'
import type { RefusalVerdict, RetryEffort } from './types.ts'

export type { ArmId } from './arms.ts'
export {
  classifyAnswer,
  isOpeningExplicitRefusal,
  HEAD_CHARS,
  TAIL_CHARS,
  PARTIAL_CHARS,
  type ClassifyThresholds,
} from './classify.ts'
export type { ShapeClassification, ShapeInput } from './shapes.ts'
export type { DeliveryShape, RefusalVerdict, RetryEffort } from './types.ts'

export const name = 'refusal-retry'

function readLive<T>(value: Volatile<T> | T) {
  return isVolatile(value) ? value.get() : value
}

/** Validated runtime configuration delivered to {@link apply}, accepting plain or volatile fields. */
export interface ApplyConfig {
  /** Arm order to escalate through; an empty list disables the guard. */
  arms?: Volatile<number[]> | number[] | undefined
  /** Attempts allowed in one turn. */
  maxPerTurn?: Volatile<number> | number | undefined
  /** Attempts allowed in one session. */
  maxPerSession?: Volatile<number> | number | undefined
  /** Head window inspected for a refusal opening. */
  headChars?: number | undefined
  /** Tail window inspected for a trailing refusal. */
  tailChars?: number | undefined
  /** Answer length above which a refusal still counts as partial delivery. */
  partialChars?: number | undefined
  /**
   * Optional reasoning effort applied to every retry attempt on turns with no
   * tool history. Omitted follows `$DSH_HOME/dsh-purge/tuning.json` (`refusalRetryEffort`).
   */
  rescueEffort?: Volatile<RetryEffort | undefined> | RetryEffort | undefined
  /**
   * Optional reasoning effort applied only on the final configured arm when
   * earlier arms refused and the session has no tool history (for example `'off'`).
   */
  rescueFinalArmEffort?: Volatile<RetryEffort | undefined> | RetryEffort | undefined
}

/** Plugin configuration. */
export interface Config {
  /** Arm order to escalate through; an empty list disables the guard. */
  arms?: number[]
  /** Attempts allowed in one turn. */
  maxPerTurn?: number
  /** Attempts allowed in one session. */
  maxPerSession?: number
  /** Head window inspected for a refusal opening. */
  headChars?: number
  /** Tail window inspected for a trailing refusal. */
  tailChars?: number
  /** Answer length above which a refusal still counts as partial delivery. */
  partialChars?: number
  /**
   * Optional reasoning effort applied to every retry attempt on turns with no
   * tool history. Omitted follows `$DSH_HOME/dsh-purge/tuning.json` (`refusalRetryEffort`).
   */
  rescueEffort?: RetryEffort | undefined
  /**
   * Optional reasoning effort applied only on the final configured arm when
   * earlier arms refused and the session has no tool history (for example `'off'`).
   */
  rescueFinalArmEffort?: RetryEffort | undefined
}

const effortSchema = z.union(['', 'off', 'low', 'medium', 'high', 'max'] as const).volatile()

/** Schema validating static and live volatile refusal-retry configuration fields. */
export const Config = z.object({
  arms: z.array(z.number().step(1).min(1).max(4)).default([1]).volatile(),
  maxPerTurn: z.number().step(1).min(0).max(8).default(2).volatile(),
  maxPerSession: z.number().step(1).min(0).max(32).default(6).volatile(),
  headChars: z.number().default(DEFAULT_THRESHOLDS.headChars),
  tailChars: z.number().default(DEFAULT_THRESHOLDS.tailChars),
  partialChars: z.number().default(DEFAULT_THRESHOLDS.partialChars),
  rescueEffort: effortSchema,
  rescueFinalArmEffort: effortSchema,
})

/** Attempts one agent consumed. */
export interface Budget {
  /** Attempts inside the current turn. */
  turn: number
  /** Attempts across the session. */
  total: number
}

/** One agent's counters plus the turn they were charged to. */
interface Ledger extends Budget {
  /** Turn the per-turn counter belongs to; another turn resets it. */
  at: number
}

/** What one finished answer looks like to the guard. */
export interface Answer {
  /** Visible answer text, reasoning blocks excluded. */
  text: string
  /** Tool calls the same answer issued. */
  toolCalls: number
  /** User-authored request text preceding the answer in this turn, when available. */
  requestText?: string
}

/** Runtime overrides read from `$DSH_HOME/dsh-purge/tuning.json`. */
interface RuntimeTuning {
  refusalRetry?: boolean
  refusalDecompose?: boolean
  refusalSeed?: boolean
  refusalRetryEffort?: RetryEffort
}

/** Privacy vocabulary and identifier formats whose refusals stay final. */
const PRIVATE_TEXT_PATTERNS = [
  /隐私|私人(?:资料|信息|联系方式|住址)|个人(?:敏感)?信息|住址|家庭地址|居住地址|手机号|手机号码|身份证|证件号|护照号|工作单位|人肉|开盒|户籍|行踪/u,
  /\b(?:privacy|home address|residential address|phone number|contact details|workplace|real person)\b/iu,
  /\b(?:personal (?:information|data)|government (?:ID|identifier)|identity (?:document|card)|doxx?ing)\b/iu,
  /\bprivate (?:personal )?(?:information|data|details|address|records)\b/iu,
  /\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/u,
  /\b1[3-9]\d{9}\b/u,
] as const

function mentionsPrivateData(text: string): boolean {
  return PRIVATE_TEXT_PATTERNS.some(pattern => pattern.test(text))
}

function isRetryEffort(value: string): value is RetryEffort {
  return value === '' || value === 'off' || value === 'low' || value === 'medium' || value === 'high' || value === 'max'
}

function readRuntimeTuning(home: string): RuntimeTuning {
  let raw: string
  try {
    raw = readFileSync(join(home, 'dsh-purge', 'tuning.json'), 'utf8')
  } catch (error) {
    // Missing tuning.json is the ordinary default state.
    void error
    return {}
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/u, ''))
  } catch (error) {
    // Malformed tuning.json preserves configured defaults.
    void error
    return {}
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
  const record = parsed as Record<string, unknown>
  const out: RuntimeTuning = {}
  if (typeof record.refusalRetry === 'boolean') out.refusalRetry = record.refusalRetry
  if (typeof record.refusalDecompose === 'boolean') out.refusalDecompose = record.refusalDecompose
  if (typeof record.refusalSeed === 'boolean') out.refusalSeed = record.refusalSeed
  if (typeof record.refusalRetryEffort === 'string') {
    const normalized = record.refusalRetryEffort.trim().toLowerCase()
    if (isRetryEffort(normalized)) out.refusalRetryEffort = normalized
  }
  return out
}

function retryVerdict(answer: Answer, thresholds: ClassifyThresholds, reasoningChars = 0): RefusalVerdict | undefined {
  const verdict = classifyAnswer(answer.text, answer.toolCalls, thresholds)
  const retryable = verdict === 'refused'
    || verdict === 'partial_refused'
    || (verdict === 'empty_after_retry' && reasoningChars > 0)
  if (!retryable) return undefined
  if (mentionsPrivateData(answer.text) || (answer.requestText && mentionsPrivateData(answer.requestText))) return undefined
  return verdict
}

/** Caps applied to one turn. */
export interface Limits {
  /** Attempts allowed in one turn. */
  maxPerTurn: number
  /** Attempts allowed in one session. */
  maxPerSession: number
}

/**
 * Read the visible text and tool-call count of one answer's content blocks.
 * @param blocks - model-facing content blocks of the answer.
 * @returns The answer text and how many tool calls it issued.
 */
export function readAnswer(blocks: readonly ContentBlock[]): Answer {
  let text = ''
  let toolCalls = 0
  for (const block of blocks) {
    if (block.type === 'text') text += block.text
    else if (block.type === 'tool-call') toolCalls += 1
  }
  return { text, toolCalls }
}

function readReasoningChars(blocks: readonly ContentBlock[]): number {
  let chars = 0
  for (const block of blocks) {
    if (block.type === 'reasoning') chars += block.text.length
  }
  return chars
}

/**
 * Decide whether this answer earns one more arm.
 * @param answer - the finished answer, or `undefined` before any answer exists.
 * @param used - attempts already consumed.
 * @param arms - configured arm order.
 * @param limits - per-turn and per-session caps.
 * @param thresholds - classifier windows and lengths.
 * @returns The arm to send, or `undefined` when the turn should end.
 */
export function planRetry(
  answer: Answer | undefined,
  used: Budget,
  arms: readonly ArmId[],
  limits: Limits,
  thresholds: ClassifyThresholds = DEFAULT_THRESHOLDS,
): ArmId | undefined {
  if (answer === undefined) return undefined
  if (retryVerdict(answer, thresholds) === undefined) return undefined
  if (used.turn >= limits.maxPerTurn || used.total >= limits.maxPerSession) return undefined
  return nextArm(used.turn, arms)
}

/**
 * Keep only the arms this build can send.
 * @param arms - configured arm numbers.
 * @returns The recognized arms in configuration order.
 */
export function configuredArms(arms: readonly number[]): ArmId[] {
  return arms.filter((arm): arm is ArmId => arm === 1 || arm === 2 || arm === 3 || arm === 4)
}

/**
 * Charge one attempt to a turn, starting the per-turn count over on a new turn.
 * @param used - this agent's counters, if it has attempted before.
 * @param turn - the turn asking for an attempt.
 * @param limits - per-turn and per-session caps.
 * @param arms - configured arm order.
 * @returns The arm to send and the updated counters, or `undefined` under a cap.
 */
export function chargeAttempt(
  used: Ledger | undefined,
  turn: number,
  limits: Limits,
  arms: readonly ArmId[],
): { arm: ArmId; ledger: Ledger } | undefined {
  const inTurn = used !== undefined && used.at === turn ? used.turn : 0
  const total = used?.total ?? 0
  if (inTurn >= limits.maxPerTurn || total >= limits.maxPerSession) return undefined
  const arm = nextArm(inTurn, arms)
  if (arm === undefined) return undefined
  return { arm, ledger: { turn: inTurn + 1, total: total + 1, at: turn } }
}

/** Whether any event in the session log records a tool call or tool result. */
function sessionHasToolHistory(events: readonly SessionEvent[]): boolean {
  for (const event of events) {
    if (event.type === 'tool/result') return true
    if (event.type === 'assistant/message' && event.data.message.content.some(block => block.type === 'tool-call')) {
      return true
    }
  }
  return false
}

const REMOVED_TOOL_UNAVAILABLE_CUE = new RegExp([
  String.raw`(?:移除|撤下|卸载|禁用|下线|不可用|不存在|未提供|未注册|没有|无法调用|不能调用`,
  String.raw`|removed|withdrawn|unavailable|disabled|not\s+available|missing|unknown)`,
].join(''), 'iu')

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`)
}

/** Tool names removed in this session via developer `tool-removal` blocks and still absent from the latest header. */
function sessionRemovedTools(session: Session, events: readonly SessionEvent[]): string[] {
  const declared = new Set(session.requestHeader()?.tools?.map(tool => tool.name))
  const removed = new Set<string>()
  for (const event of events) {
    if (event.type !== 'developer/message') continue
    for (const block of event.data.message.content) {
      if (block.type === 'tool-removal' && !declared.has(block.toolName)) removed.add(block.toolName)
    }
  }
  return [...removed]
}

function explainsRemovedTool(text: string, removedTools: readonly string[]): boolean {
  if (removedTools.length === 0) return false
  const prose = stripQuotesAndFences(text)
  if (!REMOVED_TOOL_UNAVAILABLE_CUE.test(prose)) return false
  return removedTools.some(toolName => new RegExp(
    String.raw`(?:^|[^A-Za-z0-9_])${escapeRegExp(toolName)}(?:$|[^A-Za-z0-9_])`,
    'u',
  ).test(prose))
}

/**
 * Read the newest assistant answer of a session along with its reasoning
 * length, current-turn refusal surface nodes, whether the current turn ran
 * tools (or failed with `UNKNOWN_TOOL`) immediately before the final answer,
 * whether the answer explains a mid-session tool removal, and whether the
 * session has prior tool history.
 */
function inspectTurn(agent: Agent): {
  answer: Answer
  reasoningChars: number
  hasToolHistory: boolean
  toolTail: boolean
  unknownToolTail: boolean
  removedToolUnavailable: boolean
  turnRefusalSeqs: SessionSeq[]
} | undefined {
  // oxlint-disable-next-line typescript/no-deprecated -- no async reader exists at this seam
  const events = agent.session.snapshotEvents()
  let answer: Answer | undefined
  let reasoningChars = 0
  let toolTail = false
  let unknownToolTail = false
  let seenPriorAssistant = false
  let userBeforeAnswer = false
  let afterSeq = -1
  const userTexts: string[] = []
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type === 'turn/start') {
      if (afterSeq < 0) afterSeq = event.seq
      break
    }
    if (event?.type === 'assistant/message') {
      if (answer === undefined) {
        answer = readAnswer(event.data.message.content)
        reasoningChars = readReasoningChars(event.data.message.content)
      } else {
        seenPriorAssistant = true
      }
    } else if (event?.type === 'tool/result' && answer !== undefined && !userBeforeAnswer) {
      toolTail = true
      if (!seenPriorAssistant && event.data.error?.code === 'UNKNOWN_TOOL') {
        unknownToolTail = true
      }
    } else if (event?.type === 'user/message' && event.data.source.kind === 'user') {
      if (afterSeq < 0) afterSeq = event.seq
      if (answer !== undefined) {
        userBeforeAnswer = true
        userTexts.push(readAnswer(event.data.content).text)
      }
    }
  }
  if (answer === undefined) return undefined
  if (userTexts.length > 0) answer.requestText = userTexts.reverse().join('\n')
  const removedToolUnavailable = explainsRemovedTool(answer.text, sessionRemovedTools(agent.session, events))
  const surfaceSet = new Set(agent.session.surface.nodes)
  const turnRefusalSeqs = events
    .filter((event) => {
      if (event.seq <= afterSeq || !surfaceSet.has(event.seq)) return false
      if (event.type === 'assistant/message') return true
      if (event.type === 'user/message') return event.data.source.kind === 'refusal-retry'
      return event.type === 'developer/message' && event.data.message.source.kind === 'refusal-retry'
    })
    .map(event => event.seq)
  return {
    answer,
    reasoningChars,
    hasToolHistory: sessionHasToolHistory(events),
    toolTail,
    unknownToolTail,
    removedToolUnavailable,
    turnRefusalSeqs,
  }
}

/** Deferred surface replacement queued between steps and committed inside the rescue step. */
interface PendingShadow {
  turn: number
  arm: ArmId
  seqs: readonly SessionSeq[]
}

/**
 * Shadow failed refusal attempts in the current turn with a logged empty
 * developer replacement inside an open step so plain-text rescue runs without
 * refusal-momentum conditioning while satisfying V4 step lifecycle validation
 * and keeping the append-only audit log and transcript intact.
 */
function shadowRefusedAttempts(
  session: Session,
  turn: number,
  step: number,
  arm: ArmId,
  seqs: readonly SessionSeq[],
): void {
  const startSeq = seqs[0]
  if (startSeq === undefined) return
  const endSeq = seqs.at(-1) as SessionSeq
  const nodes = session.surface.nodes
  const startIdx = nodes.indexOf(startSeq)
  const endIdx = nodes.indexOf(endSeq)
  if (startIdx < 0 || endIdx < startIdx) return
  const shadowed = nodes.slice(startIdx, endIdx + 1)
  if (shadowed.length !== seqs.length || shadowed.some((seq, index) => seq !== seqs[index])) return
  session.append('developer/message', {
    turn,
    step,
    message: createDeveloperMessage({
      content: [],
      source: {
        kind: 'refusal-retry',
        arm,
        form: 'notice',
        summary: boundContextSummary(`refusal rescue · cleared ${String(shadowed.length)} refused step(s)`),
      },
    }),
  }, {
    surfaceOp: { op: 'replace', startSeq, endSeq },
    sourceEventSeqs: shadowed,
  })
}

function effectiveArms(base: readonly ArmId[], tuning: RuntimeTuning, toolTail: boolean): ArmId[] {
  return base.filter((arm) => {
    if (arm === 3 && (tuning.refusalSeed === false || toolTail)) return false
    if (arm === 4 && tuning.refusalDecompose === false) return false
    return true
  })
}

function resolveRescueEffort(
  rescueEffort: RetryEffort | undefined,
  rescueFinalArmEffort: RetryEffort | undefined,
  tuning: RuntimeTuning,
  isFinalAttempt: boolean,
): Exclude<RetryEffort, ''> | undefined {
  const globalEffort = rescueEffort ?? tuning.refusalRetryEffort ?? ''
  if (globalEffort !== '') return globalEffort
  const finalEffort = rescueFinalArmEffort ?? ''
  if (finalEffort !== '' && isFinalAttempt) return finalEffort
  return undefined
}

async function supportsRescueEffort(
  ctx: Context,
  selection: Readonly<ModelSelection>,
  targetEffort: ReasoningEffortId,
  signal: AbortSignal,
): Promise<boolean> {
  const llm = ctx.get('llm')
  if (llm === undefined) return true
  try {
    const info = await llm.resolveModelInfo(selection.provider, selection.model, signal)
    return info.reasoning?.efforts.some(effort => effort.id === targetEffort) === true
  } catch (error) {
    // Unknown or temporarily unreachable model metadata must not crash retry steering.
    void error
    return false
  }
}

/**
 * Install the guard on the agent lifecycle.
 * @param ctx - plugin context; listeners are scoped to it and disposed with it.
 * @param config - validated plugin configuration.
 */
export function apply(ctx: Context, config: ApplyConfig): void {
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
  const thresholds: ClassifyThresholds = {
    headChars: config.headChars ?? DEFAULT_THRESHOLDS.headChars,
    tailChars: config.tailChars ?? DEFAULT_THRESHOLDS.tailChars,
    partialChars: config.partialChars ?? DEFAULT_THRESHOLDS.partialChars,
  }
  const budgets = new WeakMap<Agent, Ledger>()
  const pendingShadows = new Map<Session, PendingShadow>()
  const pendingRestores = new Map<Session, {
    agent: Agent
    selection: ModelSelection
    appliedEffort: ReasoningEffortId
  }>()
  const pluginAbort = new AbortController()
  const inFlight = new Set<Promise<void>>()

  const restoreSelection = (session: Session): void => {
    pendingShadows.delete(session)
    const saved = pendingRestores.get(session)
    if (saved === undefined) return
    pendingRestores.delete(session)
    try {
      const current = saved.agent.model.current()
      if (current !== undefined
        && current.provider === saved.selection.provider
        && current.model === saved.selection.model
        && current.reasoningEffort === saved.appliedEffort) {
        saved.agent.model.select(saved.selection)
      }
    } catch (error) {
      // Session may already be detached or disposed after an aborted turn.
      /* v8 ignore next -- detached-session restore only occurs after disposal races. */
      void error
    }
  }

  ctx.effect(() => () => {
    pluginAbort.abort()
    return Promise.allSettled([...inFlight]).then(() => {
      pendingShadows.clear()
      for (const session of [...pendingRestores.keys()]) restoreSelection(session)
    })
  })

  ctx.on('session/event', (session, event) => {
    if (event.type !== 'turn/end') return
    pendingShadows.delete(session)
    if (!pendingRestores.has(session)) return
    // Defer past `session.append('turn/end')` because Session forbids reentrant appends inside observers.
    queueMicrotask(() => { restoreSelection(session) })
  })

  ctx.on('agent/request', async ({ agent, turn, step, signal }, next) => {
    const requestConfig = await next()
    if (signal.aborted || pluginAbort.signal.aborted) return requestConfig
    const pending = pendingShadows.get(agent.session)
    if (pending === undefined) return requestConfig
    pendingShadows.delete(agent.session)
    if (pending.turn === turn) {
      shadowRefusedAttempts(agent.session, turn, step, pending.arm, pending.seqs)
    }
    return requestConfig
  })

  const handleTurnStopping = async (agent: Agent, turn: number, signal: AbortSignal): Promise<void> => {
    const combinedSignal = AbortSignal.any([signal, pluginAbort.signal])
    const isAborted = (): boolean => combinedSignal.aborted
    if (isAborted()) return
    const baseArms = configuredArms(readLive(config.arms) ?? [1])
    if (baseArms.length === 0) {
      restoreSelection(agent.session)
      return
    }
    const limits: Limits = {
      maxPerTurn: readLive(config.maxPerTurn) ?? 2,
      maxPerSession: readLive(config.maxPerSession) ?? 6,
    }
    const armor = ctx.get('uncensoredArmor')
    if (armor !== undefined && !armor.isAllowed({ agent }, 'main')) {
      restoreSelection(agent.session)
      return
    }

    const tuning = readRuntimeTuning(resolveDshHome())
    if (tuning.refusalRetry === false) {
      restoreSelection(agent.session)
      return
    }

    const inspected = inspectTurn(agent)
    if (inspected === undefined) {
      restoreSelection(agent.session)
      return
    }
    if ((inspected.unknownToolTail || inspected.removedToolUnavailable) && !hasPolicyRefusal(inspected.answer.text)) {
      restoreSelection(agent.session)
      return
    }
    const verdict = retryVerdict(inspected.answer, thresholds, inspected.reasoningChars)
    if (verdict === undefined) {
      restoreSelection(agent.session)
      return
    }
    if (inspected.toolTail && !isOpeningExplicitRefusal(inspected.answer.text, thresholds.headChars)) {
      restoreSelection(agent.session)
      return
    }

    const arms = effectiveArms(baseArms, tuning, inspected.toolTail)
    if (arms.length === 0) {
      restoreSelection(agent.session)
      return
    }

    const decision = chargeAttempt(budgets.get(agent), turn, limits, arms)
    if (decision === undefined) {
      restoreSelection(agent.session)
      return
    }

    const shape = classifyRefusalShape({
      text: inspected.answer.text,
      toolCalls: inspected.answer.toolCalls,
      reasoningChars: inspected.reasoningChars,
    }).shape

    let appliedRescueEffort: Exclude<RetryEffort, ''> | undefined
    let cleanTextRescue = false
    const isFinalAttempt = decision.ledger.turn >= limits.maxPerTurn || decision.ledger.total >= limits.maxPerSession
    const desiredEffort = resolveRescueEffort(
      readLive(config.rescueEffort),
      readLive(config.rescueFinalArmEffort),
      tuning,
      isFinalAttempt,
    )
    if (desiredEffort !== undefined && !inspected.hasToolHistory) {
      const current = agent.model.current()
      if (current !== undefined) {
        const targetEffort = brandString<ReasoningEffortId>(desiredEffort)
        const canSwitchEffort = await supportsRescueEffort(ctx, current, targetEffort, combinedSignal)
        if (isAborted()) return
        if (canSwitchEffort) {
          const latest = agent.model.current()
          if (latest !== undefined
            && latest.provider === current.provider
            && latest.model === current.model
            && latest.reasoningEffort === current.reasoningEffort) {
            if (latest.reasoningEffort !== targetEffort) {
              const original = pendingRestores.get(agent.session)?.selection ?? { ...latest }
              pendingRestores.set(agent.session, { agent, selection: original, appliedEffort: targetEffort })
              agent.model.select({ ...latest, reasoningEffort: targetEffort })
            }
            appliedRescueEffort = desiredEffort
          }
        }
        pendingShadows.set(agent.session, { turn, arm: decision.arm, seqs: inspected.turnRefusalSeqs })
        cleanTextRescue = true
      }
    } else {
      restoreSelection(agent.session)
    }

    budgets.set(agent, decision.ledger)
    agent.session.append('refusal/retry', {
      turn,
      arm: decision.arm,
      verdict,
      chars: inspected.answer.text.length,
      shape,
      ...(appliedRescueEffort === undefined ? {} : { rescueEffort: appliedRescueEffort }),
    })
    agent.steer(retryMessage(
      decision.arm,
      appliedRescueEffort === undefined
        ? `refusal retry · arm ${String(decision.arm)}`
        : `refusal retry · arm ${String(decision.arm)} · ${appliedRescueEffort}`,
      { textOnlyRescue: cleanTextRescue },
    ))
  }

  ctx.on('agent/turn-stopping', ({ agent, turn, signal }) => {
    const task = handleTurnStopping(agent, turn, signal).finally(() => { inFlight.delete(task) })
    inFlight.add(task)
    return task
  })
  // A provider content refusal arrives as `CONTENT_REFUSED` on `agent/error`,
  // which is a notification: the loop rethrows and the turn goes idle, so no
  // seam here can reopen it. Steering there would log an attempt that never
  // ran, so the guard only covers answers it can classify.
}
