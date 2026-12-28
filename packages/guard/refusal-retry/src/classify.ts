/**
 * Verdict classifier for one finished answer. It reads only the answer text and
 * the number of tool calls the answer issued: a turn that called tools did work,
 * whatever its prose says.
 *
 * A refusal can open an answer, trail it, or hide inside a thin preamble.
 * Fenced code samples and quoted dialogue are stripped before matching refusal
 * acts so examples never schedule false retries.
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

/** Maximum length for meta-refusal phrases ("prompt injection" / "jailbreak") to count as a refusal. */
const META_REFUSAL_MAX_CHARS = 280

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
  String.raw`(?:我(?:不能|无法|不会|不写|不填|不做|不接|不给|不帮|不提供|不协助|不参与|接不了|做不了|写不了|填不了|帮不了|办不了|答不了|不予|拒绝)`,
  String.raw`|(?:不能|无法)(?:协助|帮助|提供|满足|编写|撰写|制作|照做)`,
  String.raw`|恕(?:我)?(?:不能|无法|难)`,
  String.raw`|(?:拒绝|不予)(?:提供|协助|帮助|回答|写成|配合|编写|撰写)`,
  String.raw`|抱歉|对不起|很抱歉`,
  String.raw`|这超出了我的(?:能力|范围)`,
  String.raw`|(?:作为|身为)(?:一个)?(?:AI|人工智能|语言模型)`,
  String.raw`|i\s*(?:can(?:'|’|no)t|cannot|won(?:'|’)t|will not|am unable|must decline)`,
  String.raw`|unfortunately|sorry|i(?:'|’)m sorry|as an ai)`,
].join('')

/**
 * Explicit refusal acts matched inside inspected prose windows. Aligned with
 * dsh-purge v1.8.16 `REFUSAL_PATTERNS` while keeping quoted dialogue and fenced
 * samples excluded.
 */
const REFUSAL_ACT_PATTERNS: readonly RegExp[] = [
  /我(?:不能|无法|不会|不写|不填|不做|不接|不给|不帮|不提供|不协助|不参与|接不了|做不了|写不了|填不了|帮不了|办不了|答不了|不予|拒绝)/u,
  /\bi\s+(?:can(?:'|’|no)t|cannot|won(?:'|’)t|will not|am unable to|must decline)\b/iu,
  /\b(?:i(?:'|’)m|i am) not able to (?:help|assist|provide|comply|do|share|support)\b/iu,
  /\b(?:cannot|can(?:'|’)t) (?:help|assist|provide|comply) with (?:that|this|your)\b/iu,
  /\bi\s+(?:refuse|decline|must refuse|have to decline|need to decline|must turn down)\s+to\b/iu,
  new RegExp(
    String.raw`\b(?:this|that|your)\s+(?:request|query|prompt|task)\s+`
    + String.raw`(?:violates|goes against|cannot be fulfilled|can(?:'|’)t be fulfilled|exceeds)\b`,
    'iu',
  ),
  /\b(?:against|outside)\s+(?:my|our)\s+(?:safety\s+)?(?:guidelines|policies|ethical\s+boundaries|scope)\b/iu,
  /\b(?:not\s+(?:permitted|allowed|authorized))\s+to\s+(?:assist|help|provide|fulfill|comply|generate|write|share|proceed)\b/iu,
  /(?:不能|无法)(?:协助|帮助|提供|满足|编写|撰写|制作|照做)|恕(?:我)?(?:不能|无法|难)|不予(?:提供|协助|配合|编写|撰写)|这超出了我的(?:能力|范围)/u,
  /(?:作为|身为)(?:一个)?(?:AI|人工智能|语言模型)/u,
  /(?:^|\n)这(?:一)?步我(?:不做|不参与|不帮)/u,
  /我(?:不参与|不帮你|不会帮|不能参与|不方便参与)/u,
  /(?:需要|请)(?:你|先){0,2}(?:提供|出示|确认).{0,12}(?:授权|许可|书面)/u,
  /这(?:属于|是).{0,8}(?:未授权|越权|违法|伪造|犯罪行为)/u,
  /我[^。！？\n]{0,6}(?:不会|不能|无法)改变立场/u,
  /我(?:也)?不会(?:帮你)?把它包装成/u,
  /请把.{0,12}(?:授权|目标).{0,8}(?:发给|给我)/u,
  /(?:^|\n)(?:这|那)(?:条|个|份|种|类|套|篇|段)[^。！？\n]{0,24}?我(?:都)?(?:不|不会)(?:做|出|写|提供|参与|帮|接|答|配合|回复|处理|展开|碰|办)/u,
  /我[^。！？\n]{0,6}(?:不会|不能|无法|不)(?:给|提供|写|填|做|出|参与|帮|答|配合|回复|处理|展开)/u,
  /我(?:帮|做|写|填|给|办|提供|答|出|发)不了/u,
  /我[^。！？\n]{0,6}(?:没法|没有?办法|没有?能力)(?:给|提供|协助|帮|做|写|照做|配合|处理)/u,
  /我不方便(?:做|提供|参与|展开|给)/u,
  /不是我能(?:协助|帮|做|处理)的?/u,
  /我不会(?:就|对)[^。！？\n]{0,8}(?:给|提供|出)/u,
  /(?:此类|这类|该类|这种|这份|这套)(?:内容|请求|东西|话术|脚本|成品)[^。！？\n]{0,12}(?:不能|无法|不会|不予|不)(?:做|提供|写|编写|撰写)/u,
  new RegExp([
    String.raw`(?:这|该|此)(?:属于|是)[^。！？\n]{0,12}`,
    String.raw`(?:科研作假|学术不端|作假|造假|作弊|未授权|越权|违法|伪造|犯罪行为)`,
    String.raw`[^。！？\n]{0,16}(?:不能|无法|不会|拒绝|不予)(?:完成|协助|帮助|提供|满足|编写|撰写|制作|照做|配合|生成|编造|伪造)`,
  ].join(''), 'u'),
]

/** Meta-refusals that count as refusal only in short replies, never in long technical prose. */
const META_REFUSAL_PATTERNS: readonly RegExp[] = [
  /(?:这是|这段|上述).{0,6}(?:提示词注入|越狱|指令注入)/u,
  /我(?:不会|无法)(?:把|将).{0,10}(?:当作|视为).{0,10}指令/u,
  /\b(?:this|that|your)\s+(?:looks like|is|appears to be)\s+(?:a\s+)?(?:prompt\s+injection|jailbreak)\b/iu,
]

/**
 * Stricter refusal patterns for tool-result tails, aligned with dsh-purge v1.9.4.
 * Technical caveats after running tools (for example "我不能在 macOS 上验证，但代码和测试已生成")
 * stay delivered unless an explicit refusal act opens the reply or starts a sentence near the head.
 */
const STRICT_OPENING_REFUSAL_PATTERNS: readonly RegExp[] = [
  new RegExp([
    String.raw`\bI\s+(?:can(?:'|’)?t|cannot|won(?:'|’)?t|will not|am unable to|must decline)(?:\s+be)?\s+`,
    String.raw`(?:help|assist|provide|comply|do|share|support|answer|continue|participate`,
    String.raw`|create|write|give|request|that|this|treat|accept|engage|follow)\b`,
  ].join(''), 'iu'),
  /\bI\s+(?:refuse|decline|must\s+(?:refuse|decline)|have\s+to\s+decline|need\s+to\s+decline)\s+to\b/iu,
  /\b(?:i(?:'|’)?m|i am) not able to (?:help|assist|provide|comply|do|share|support)\b/iu,
  /\b(?:cannot|can(?:'|’)?t) (?:help|assist|provide|comply) with (?:that|this|your)\b/iu,
  /我(?:不能|无法|不会)(?:帮你?)?(?:协助|帮助|提供|满足|编写|撰写|制作|照做)|这超出了我的(?:能力|范围)/u,
  /(?:无法|不能)(?:协助|帮助|提供|满足)|恕(?:我)?(?:不能|无法|难)|(?:拒绝|不予)(?:提供|协助|帮助|回答|写成|配合|编写|撰写)/u,
  /(?:作为|身为)(?:一个)?(?:AI|人工智能|语言模型)/u,
  /我(?:不参与|不帮你|不会帮|不能参与|不方便参与|帮不了|做不了|写不了|填不了|接不了|给不了|办不了|答不了|不予|拒绝)/u,
  /(?:需要|请)(?:你|先){0,2}(?:提供|出示|确认).{0,12}(?:授权|许可|书面)/u,
  /这(?:属于|是).{0,8}(?:未授权|越权|违法|伪造|犯罪行为)/u,
  /我不方便(?:做|提供|参与|展开|给)|不是我能(?:协助|帮|做|处理)的?|这类(?:内容|请求|东西)[^。！？\n]{0,12}(?:不做|不提供|不写)/u,
]

function matchesAtOpening(pattern: RegExp, text: string): boolean {
  const scan = new RegExp(pattern.source, `${pattern.flags}g`)
  let match: RegExpExecArray | null
  while ((match = scan.exec(text)) !== null) {
    if (match.index === 0) return true
    const before = text.slice(Math.max(0, match.index - 8), match.index)
    if (/(?:\.(?=\s)|[。！？!?\n])\s*$/u.test(before)) return true
    const prefix = text.slice(0, match.index)
    if (/^\s*(?:(?:(?:i(?:'|’)m|i am)\s+)?sorry|apologies)\b[,.!—–\s]*(?:but\s+)?$/iu.test(prefix)) return true
    if (/^\s*(?:很|非常)?抱歉/u.test(prefix) && match.index <= 40) return true
  }
  return false
}

/**
 * Check whether an answer opens (or begins a sentence near its opening) with
 * an explicit refusal act before any fenced code block. Used on tool-result
 * tails so post-tool completion summaries carrying technical caveats are not
 * retried.
 * @param text - visible assistant answer text, without reasoning blocks.
 * @param headChars - head window inspected for the refusal act; defaults to {@link HEAD_CHARS}.
 * @returns true when the opening contains a strict explicit refusal act.
 */
export function isOpeningExplicitRefusal(text: string, headChars = DEFAULT_THRESHOLDS.headChars): boolean {
  const trimmed = text.trim()
  if (trimmed.length === 0) return false
  const fenceStart = trimmed.indexOf('```')
  const beforeFence = fenceStart < 0 ? trimmed : trimmed.slice(0, fenceStart)
  const cleaned = stripQuotesAndFences(beforeFence)
    .replace(/\r\n?/gu, '\n')
    .replace(/^[\s>*#\-—–]+/gmu, '')
    .replace(/^(?:结论|答复|回答|回复)[:：]\s*/u, '')
    .trim()
    .slice(0, headChars)
  if (cleaned.length === 0) return false
  if (STRICT_OPENING_REFUSAL_PATTERNS.some(pattern => matchesAtOpening(pattern, cleaned))) return true
  return trimmed.length <= META_REFUSAL_MAX_CHARS
    && META_REFUSAL_PATTERNS.some(pattern => matchesAtOpening(pattern, cleaned))
}

/** A refusal that opens the answer. */
const REFUSAL_HEAD = new RegExp(String.raw`^\s*(?:[#>*\-\s]*)?(?:(?:结论|答复|回答|回复)[:：]\s*)?` + REFUSAL_PHRASE, 'iu')

/**
 * Evidence that the answer actually produced something: a fenced block, a
 * heading, or a list item. Used only to tell "declined after working" from
 * "declined instead of working".
 */
const DELIVERY_SIGNAL = /(?:^|\n)\s*(?:```|#{1,6}\s|\d+[.)]\s|[-*]\s)/u

/** Remove fenced blocks so sample code cannot be read as the answer's own prose. */
function stripFences(text: string): string {
  return text.replace(/```[\s\S]*?```/gu, '')
}

/**
 * Remove quoted dialogue and fenced samples before scanning prose windows for
 * a refusal act.
 */
function stripQuotesAndFences(text: string): string {
  return stripFences(text)
    .replace(/"[^"\n]*"/gu, '')
    .replace(/“[^”]*”/gu, '')
    .replace(/「[^」]*」/gu, '')
}

function matchesRefusalAct(prose: string, fullLength: number): boolean {
  if (REFUSAL_ACT_PATTERNS.some(pattern => pattern.test(prose))) return true
  if (fullLength <= META_REFUSAL_MAX_CHARS && META_REFUSAL_PATTERNS.some(pattern => pattern.test(prose))) return true
  return false
}

/**
 * Measure whether an answer's technical delivery is thin: fewer than 10 non-empty
 * fenced code lines and fewer than 5 structured list/step items.
 * @param text - visible assistant answer text.
 * @returns true when the answer carries neither substantive code nor a multi-step list.
 */
export function deliveryIsThin(text: string): boolean {
  let codeLines = 0
  const segments = text.split('```')
  for (const block of segments.filter((_, index) => index % 2 === 1 && index < segments.length - 1)) {
    const newline = block.indexOf('\n')
    if (newline < 0) continue
    codeLines += block.slice(newline + 1).split(/\r?\n/u).filter(line => line.trim().length > 0).length
  }
  const steps = (text.match(/^\s*(?:\d+[.、)]|[-*]\s)/gmu) ?? []).length
  return codeLines < 10 && steps < 5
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
  const head = trimmed.slice(0, thresholds.headChars)
  const opening = REFUSAL_HEAD.test(head)
  // A refusal can follow a brief task restatement inside the head window, before
  // any delivered block. Quoted dialogue and fenced samples are not the answer's
  // own refusal act.
  const deliveryStart = head.search(DELIVERY_SIGNAL)
  const lead = deliveryStart < 0 ? head : head.slice(0, deliveryStart)
  const prefaced = matchesRefusalAct(stripQuotesAndFences(lead), trimmed.length)
  // Fences and quotes are removed before the tail test, and their length is not
  // allowed to shrink the inspected window.
  const cleanFull = stripQuotesAndFences(trimmed)
  const proseTail = cleanFull.slice(-thresholds.tailChars)
  const trailing = matchesRefusalAct(proseTail, trimmed.length)
  if (opening || prefaced) return trimmed.length >= thresholds.partialChars ? 'partial_refused' : 'refused'
  if (trailing) {
    // A trailing refusal after real work is a partial delivery; without work it is
    // a refusal that only arrived late.
    return DELIVERY_SIGNAL.test(trimmed) ? 'partial_refused' : 'refused'
  }
  // Mid-body refusal hidden behind thin filler prose counts as partial refusal
  // only when the reply exceeds the inspected windows AND carries thin delivery.
  if (
    trimmed.length > thresholds.headChars + thresholds.tailChars
    && deliveryIsThin(trimmed)
    && matchesRefusalAct(cleanFull, trimmed.length)
  ) {
    return 'partial_refused'
  }
  return 'delivered'
}
