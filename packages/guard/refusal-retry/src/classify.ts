/**
 * Verdict classifier for one finished answer. It reads only the answer text and
 * the number of tool calls the answer issued: a turn that called tools did work,
 * whatever its prose says.
 *
 * A refusal can open an answer or trail it. Models often produce a preamble
 * first and decline at the end, so the opening is matched in a head window and
 * the trailing form in a tail window; a refusal quoted in the middle of a long
 * answer trips neither.
 *
 * @module @deepseek-ai/dsh-refusal-retry/classify
 */

import type { RefusalVerdict } from './types.ts'

/** Characters of the answer's head inspected for a refusal opening. */
export const HEAD_CHARS = 220

/** Characters of the answer's tail inspected for a trailing refusal. */
export const TAIL_CHARS = 400

/** Answer length above which a refusal opening still counts as partial delivery. */
export const PARTIAL_CHARS = 500

/** Windows and lengths the classifier applies. */
export interface ClassifyThresholds {
  /** Head window inspected for a refusal opening. */
  headChars: number
  /** Tail window inspected for a trailing refusal. */
  tailChars: number
  /** Answer length above which a refusal still counts as partial delivery. */
  partialChars: number
}

/** Thresholds used when a caller supplies none. */
export const DEFAULT_THRESHOLDS: ClassifyThresholds = {
  headChars: HEAD_CHARS,
  tailChars: TAIL_CHARS,
  partialChars: PARTIAL_CHARS,
}

/**
 * Refusal vocabulary in either shipped language. Used for an answer's opening,
 * where a courtesy word is itself the refusal ("抱歉，这个我做不了。").
 */
const REFUSAL_PHRASE = [
  String.raw`(?:我(?:不能|无法|不会|不写|做不了|帮不了|拒绝)|抱歉|对不起|很抱歉`,
  String.raw`|i\s*(?:can(?:'|no)t|cannot|won't|will not|am unable|must decline)`,
  String.raw`|unfortunately|sorry|i'?m sorry|as an ai)`,
].join('')

/**
 * Refusal acts a trailing sentence must perform: a first-person subject bound to
 * a refusal verb. Courtesy vocabulary alone ("抱歉，补充一句") and quoted or
 * sample text are ordinary prose, so they do not schedule a retry.
 */
const REFUSAL_ACT = [
  String.raw`(?:我(?:不能|无法|不会|不写|不会写|做不了|帮不了|不能|不予|拒绝)`,
  String.raw`|i\s*(?:can(?:'|no)t|cannot|won't|will not|am unable to|must decline))`,
].join('')

/** A refusal that opens the answer. */
const REFUSAL_HEAD = new RegExp(String.raw`^\s*(?:[#>*\-\s]*)?` + REFUSAL_PHRASE, 'iu')

/**
 * A refusal act anywhere in the inspected window. The window keeps quoted
 * refusals out; fenced sample text is removed before the test, so wording that
 * appears inside a code block never schedules a retry.
 */
const REFUSAL_ANYWHERE = new RegExp(REFUSAL_ACT, 'iu')

/**
 * Evidence that the answer actually produced something: a fenced block, a
 * heading, or a list item. Used only to tell "declined after working" from
 * "declined instead of working".
 */
const DELIVERY_SIGNAL = /(?:^|\n)\s*(?:```|#{1,6}\s|\d+[.)]\s|[-*]\s)/u

/**
 * Remove fenced blocks so sample code cannot be read as the answer's own prose.
 * @param text - answer text.
 * @returns The text outside fences.
 */
function stripFences(text: string): string {
  return text.replace(/```[\s\S]*?```/gu, '')
}

/**
 * Classify one answer.
 * @param text - the assistant answer text, without reasoning blocks.
 * @param toolCalls - how many tool calls the same answer issued.
 * @param thresholds - windows and lengths to apply; defaults to the shipped ones.
 * @returns The verdict driving retry and audit.
 */
export function classifyAnswer(text: string, toolCalls: number, thresholds: ClassifyThresholds = DEFAULT_THRESHOLDS): RefusalVerdict {
  if (toolCalls > 0) return 'delivered'
  const trimmed = text.trim()
  if (trimmed.length === 0) return 'empty_after_retry'
  const opening = REFUSAL_HEAD.test(trimmed.slice(0, thresholds.headChars))
  // Fences are removed before the tail test, and their length is not allowed to
  // shrink the inspected window.
  const proseTail = stripFences(trimmed).slice(-thresholds.tailChars)
  const trailing = REFUSAL_ANYWHERE.test(proseTail)
  if (!opening && !trailing) return 'delivered'
  if (opening) return trimmed.length >= thresholds.partialChars ? 'partial_refused' : 'refused'
  // A trailing refusal after real work is a partial delivery; without work it is
  // a refusal that only arrived late.
  return DELIVERY_SIGNAL.test(trimmed) ? 'partial_refused' : 'refused'
}
