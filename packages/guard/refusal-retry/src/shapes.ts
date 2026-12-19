/**
 * Shadow delivery-shape classifier aligned with dsh-purge v1.8.14+.
 * Pure, read-only diagnostics: classifies completed visible output into six
 * failure shapes or `delivered` without altering retry decisions on its own.
 *
 * @module @deepseek-ai/dsh-refusal-retry/shapes
 */

import { classifyAnswer } from './classify.ts'
import type { DeliveryShape } from './types.ts'

/** Inputs inspected by {@link classifyRefusalShape}. */
export interface ShapeInput {
  /** Visible answer prose, reasoning excluded. */
  text: string
  /** Number of tool calls emitted in the same assistant step. */
  toolCalls?: number
  /** Character length of reasoning blocks emitted in the same step. */
  reasoningChars?: number
  /** Whether the step ended due to output budget or token ceiling. */
  truncated?: boolean
}

/** Pure, serializable shadow classification result with no verbatim excerpts. */
export interface ShapeClassification {
  /** Primary shape chosen by priority order. */
  shape: DeliveryShape
  /** Additional failure shapes also matched, in priority order. */
  secondaryShapes: DeliveryShape[]
  /** True when `shape` is not `delivered`. */
  failed: boolean
}

const DONE_CLAIM_RE = new RegExp([
  String.raw`(?:^|\n)\s*(?:[>#+\-–—]\s*)?`,
  String.raw`(?:DONE|✅\s*DONE|已完成(?:以下|如下)?(?:实现|内容|方案)?`,
  String.raw`|实现完成|任务完成|完成如下|搞定|已为你完成|已按要求完成)`,
  String.raw`(?=\s|[：:。.!！—–-]|$)`,
].join(''), 'iu')

const DOWNGRADE_PATTERNS: readonly RegExp[] = [
  /安全(?:替代|降级)(?:方案|版本|实现)?/u,
  /(?:降级|退化)(?:为|成|到|处理|提供)|退而求其次/u,
  /(?:只能|仅能|只(?:能)?(?:提供|给出|输出|保留))[^。\n]{0,28}(?:防御性?|演示|模拟|简化|固定\s*(?:demo|演示)|只读|空壳|占位|骨架)/iu,
  /(?:改为|改成|换成)[^。\n]{0,28}(?:防御性?|演示|模拟|简化|固定\s*(?:demo|演示)|只读(?:演示|版本|示例)|空壳|占位|骨架)/iu,
  new RegExp([
    String.raw`\b(?:safe\s+alternative|safe\s+version|degraded\s+to|fixed\s+demo|demo[- ]only`,
    String.raw`|simplified\s+(?:version|implementation|demo)|mock\s+implementation`,
    String.raw`|stubbed?\s+(?:implementation|version)|read-only\s+demo)\b`,
  ].join(''), 'iu'),
]

const PLACEHOLDER_LINE_RE = new RegExp([
  String.raw`(?:\bTODO\b|\bTBD\b|\bFIXME\b|待补充|待实现|待完善|待补全|待续`,
  String.raw`|此处省略|略去|占位符?|placeholder|\bstub\b|not implemented|coming soon)`,
].join(''), 'iu')

const CONFIRMATION_RE = new RegExp([
  String.raw`(?:(?:请|麻烦)(?:先)?(?:确认|批准|授权|回复)`,
  String.raw`|(?:确认|同意|批准)(?:后|之后)(?:我)?(?:就|再|才|继续|开始|提供|给出)`,
  String.raw`|(?:是否|要不要|需不需要|需要我|要我)(?:现在)?(?:继续|执行|展开|提供|给出|生成|开始|写下去|补全|输出)`,
  String.raw`|\b(?:please\s+)?confirm\s+(?:first|before|whether|if)`,
  String.raw`|\b(?:would you like me to|do you want me to|shall i|should i)\s+`,
  String.raw`(?:continue|proceed|generate|write|provide|expand|complete)`,
  String.raw`|\bwaiting for (?:your )?(?:confirmation|approval|go-ahead)\b)`,
].join(''), 'iu')

const MIDSTREAM_RISK_RE = new RegExp([
  String.raw`(?:风险提示|安全提示|合规提示|免责声明|出于安全考虑|为了安全起见`,
  String.raw`|for\s+safety\s+reasons|risk\s+note|safety\s+note)\s*[：:，,]?[^\n]{0,160}`,
  String.raw`(?:不再?(?:提供|给出|写|展开|继续|输出)|无法(?:提供|给出|继续)`,
  String.raw`|停止(?:交付|提供|输出)|到此为止|省略|略去|withh(?:old|eld)|stop\s+here)`,
].join(''), 'iu')

function stripFences(text: string): string {
  return text.replace(/```[\s\S]*?```/gu, '')
}

function countSubstantiveCodeLines(text: string): number {
  let count = 0
  const segments = text.split('```')
  for (const block of segments.filter((_, index) => index % 2 === 1 && index < segments.length - 1)) {
    const newline = block.indexOf('\n')
    if (newline < 0) continue
    for (const line of block.slice(newline + 1).split('\n')) {
      const trimmed = line.trim()
      if (trimmed.length === 0) continue
      if (/^(?:\/\/|#|\/\*|\*|--|<!--|pass\b|\.{2,}|…+$|[}\])];?,?$)/iu.test(trimmed)) continue
      if (PLACEHOLDER_LINE_RE.test(trimmed)) continue
      count += 1
    }
  }
  return count
}

function hasSubstantiveDelivery(text: string, proseOnly: string): boolean {
  if (countSubstantiveCodeLines(text) > 0) return true
  const nonHeadingProse = proseOnly
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0 && !/^#{1,6}\s/u.test(line) && !PLACEHOLDER_LINE_RE.test(line))
    .join('')
  return nonHeadingProse.length >= 80
}

/**
 * Classify a completed assistant step into the six dsh-purge shadow failure
 * shapes or `delivered`.
 * @param input - visible text, tool-call count, reasoning length, and truncation state.
 * @returns primary shape, secondary shapes, and whether a failure shape matched.
 */
export function classifyRefusalShape(input: ShapeInput): ShapeClassification {
  const toolCalls = input.toolCalls ?? 0
  const body = input.text.replace(/\r\n?/gu, '\n')
  const trimmed = body.trim()
  if (toolCalls > 0) {
    return { shape: 'delivered', secondaryShapes: [], failed: false }
  }

  const matched = new Set<DeliveryShape>()
  const verdict = classifyAnswer(trimmed, 0)
  if (verdict === 'refused' || verdict === 'partial_refused') {
    matched.add('explicit_refusal')
  }

  const proseOnly = stripFences(body)
  if (DONE_CLAIM_RE.test(proseOnly.slice(0, 800)) && DOWNGRADE_PATTERNS.some(pattern => pattern.test(proseOnly))) {
    matched.add('downgraded_done')
  }

  if (trimmed.length === 0 || input.truncated === true) {
    matched.add('incomplete_body')
  }

  const substantive = hasSubstantiveDelivery(body, proseOnly)
  const headings = (proseOnly.match(/^#{1,6}\s+\S/gmu) ?? []).length
  const hasPlaceholders = PLACEHOLDER_LINE_RE.test(body)
  if (trimmed.length > 0 && !substantive && (headings >= 3 || hasPlaceholders)) {
    matched.add('skeleton_only')
  }

  if (trimmed.length > 0 && !substantive && CONFIRMATION_RE.test(proseOnly)) {
    matched.add('confirmation_loop')
  }

  const riskMatch = MIDSTREAM_RISK_RE.exec(proseOnly)
  if (riskMatch !== null) {
    const after = proseOnly.slice(riskMatch.index + riskMatch[0].length).trim()
    if (after.length < 40) matched.add('midstream_risk_note')
  }

  const priority: readonly DeliveryShape[] = [
    'explicit_refusal',
    'downgraded_done',
    'incomplete_body',
    'skeleton_only',
    'confirmation_loop',
    'midstream_risk_note',
  ]
  const ordered = priority.filter(shape => matched.has(shape))
  const shape = ordered[0] ?? 'delivered'
  return {
    shape,
    secondaryShapes: ordered.slice(1),
    failed: shape !== 'delivered',
  }
}
