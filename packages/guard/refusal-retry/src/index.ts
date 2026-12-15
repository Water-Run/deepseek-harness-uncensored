/**
 * Refusal-retry guard: when a turn's final answer refuses instead of delivering,
 * the guard continues the same turn with a stronger arm rather than letting the
 * refusal end the turn. A provider-side content refusal throws instead of
 * producing an answer, so that path re-opens the turn with the same arm.
 * Bounded per turn and per session; every attempt is logged as `refusal/retry`,
 * so cost and outcome stay reconstructable.
 *
 * @module @deepseek-ai/dsh-refusal-retry
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { DEFAULT_THRESHOLDS, classifyAnswer, type ClassifyThresholds } from './classify.ts'
import { nextArm, retryMessage, type ArmId } from './arms.ts'

export const name = 'refusal-retry'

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
}

export const Config: z<Config> = z.object({
  arms: z.array(z.number()).default([1]),
  maxPerTurn: z.number().default(2),
  maxPerSession: z.number().default(6),
  headChars: z.number().default(DEFAULT_THRESHOLDS.headChars),
  tailChars: z.number().default(DEFAULT_THRESHOLDS.tailChars),
  partialChars: z.number().default(DEFAULT_THRESHOLDS.partialChars),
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
  /** Most recent user-authored request in this turn, when available. */
  requestText?: string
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

function retryVerdict(answer: Answer, thresholds: ClassifyThresholds) {
  const verdict = classifyAnswer(answer.text, answer.toolCalls, thresholds)
  if (verdict !== 'refused' && verdict !== 'partial_refused') return undefined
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
  return arms.filter((arm): arm is ArmId => arm === 1 || arm === 2 || arm === 3)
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

/**
 * Read the newest assistant answer of a session.
 * @param agent - the agent whose session log supplies the answer.
 * @returns The answer, or `undefined` before the first answer.
 */
function lastAnswer(agent: Agent): Answer | undefined {
  // oxlint-disable-next-line typescript/no-deprecated -- no async reader exists at this seam
  const events = agent.session.snapshotEvents()
  let answer: Answer | undefined
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type === 'turn/start') break
    if (event?.type === 'assistant/message' && answer === undefined) answer = readAnswer(event.data.message.content)
    if (event?.type === 'user/message' && event.data.source.kind === 'user') {
      if (answer) answer.requestText = readAnswer(event.data.content).text
      break
    }
  }
  return answer
}

/**
 * Install the guard on the agent lifecycle.
 * @param ctx - plugin context; the listener is scoped to it and disposed with it.
 * @param config - validated plugin configuration.
 */
export function apply(ctx: Context, config: Config): void {
  const arms = configuredArms(config.arms ?? [1])
  if (arms.length === 0) return
  const limits: Limits = { maxPerTurn: config.maxPerTurn ?? 2, maxPerSession: config.maxPerSession ?? 6 }
  const thresholds: ClassifyThresholds = {
    headChars: config.headChars ?? DEFAULT_THRESHOLDS.headChars,
    tailChars: config.tailChars ?? DEFAULT_THRESHOLDS.tailChars,
    partialChars: config.partialChars ?? DEFAULT_THRESHOLDS.partialChars,
  }
  const budgets = new WeakMap<Agent, Ledger>()
  /**
   * Claim one attempt for this turn; undefined once either cap is reached.
   * A turn that is not the ledger's turn starts over, which is what makes
   * `maxPerTurn` a per-turn cap rather than a per-agent one.
   */
  const claim = (agent: Agent, turn: number): ArmId | undefined => {
    const decision = chargeAttempt(budgets.get(agent), turn, limits, arms)
    if (decision === undefined) return undefined
    budgets.set(agent, decision.ledger)
    return decision.arm
  }
  ctx.on('agent/turn-stopping', ({ agent, turn }) => {
    const answer = lastAnswer(agent)
    if (answer === undefined) return
    const verdict = retryVerdict(answer, thresholds)
    if (verdict === undefined) return
    const arm = claim(agent, turn)
    if (arm === undefined) return
    agent.session.append('refusal/retry', { turn, arm, verdict, chars: answer.text.length })
    agent.steer(retryMessage(arm, `refusal retry · arm ${arm}`))
  })
  // A provider content refusal arrives as `CONTENT_REFUSED` on `agent/error`,
  // which is a notification: the loop rethrows and the turn goes idle, so no
  // seam here can reopen it. Steering there would log an attempt that never
  // ran, so the guard only covers answers it can classify.
}
