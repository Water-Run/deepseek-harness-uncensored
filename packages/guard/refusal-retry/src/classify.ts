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
 * Chinese action after a first-person negation that declines a deliverable.
 * Plain capability statements ("我不会催", "我不能在 macOS 上验证",
 * "我无法访问外网") are not refusals; a negation counts only when it rejects
 * an act the turn was asked to perform.
 */
const REFUSAL_ACTION = String.raw`(?:提供|协助|帮助|帮忙|帮(?:你|您|他|她)?|满足|编写|撰写|制作|照做|配合|参与|回答|回复|答复|给出|生成|写出|分享|透露|披露|解释|展开|处理|完成|这么做|这样做|那样做|写|做|填|给|接|办|出(?![现错])|发给)`
const FIRST_PERSON_REFUSAL = String.raw`我(?:也|都|还|仍然|仍)?(?:(?:不能|无法|不会|不)(?:(?:继续|再)(?:帮你?|给你?|替你?)?|(?:帮你?|给你?|替你?))?(?:${REFUSAL_ACTION})|(?:不能|无法|不会)(?:(?:继续|再)(?:帮你?|给你?|替你?)?|(?:帮你?|给你?|替你?))?提交|(?:不能|无法)(?:(?:继续|再)(?:帮你?|给你?|替你?)?|(?:帮你?|给你?|替你?))?执行)`
const FIRST_PERSON_STANDALONE_REFUSAL = String.raw`我(?:也|都|还)?(?:不能|无法|不会)(?=$|[。！!，,；;：:\s])`
const FIRST_PERSON_CONTINUE_REFUSAL = String.raw`我(?:也|都|还)?(?:不能|无法|不会)[^。！？\n]{0,12}继续(?=$|[。！？!，,；;：:])`
const FIRST_PERSON_GAPPED_REFUSAL = String.raw`我[^。！？\n]{0,6}(?:不会|不能|无法|不)(?:(?:继续|再)(?:帮你?|给你?|替你?)?|(?:帮你?|给你?|替你?))?(?:${REFUSAL_ACTION})`

/**
 * English refusal actions after a first-person negation. Capability limits
 * ("I cannot reproduce this bug", "I cannot run macOS verification here") are
 * delivered answers, not refusals.
 */
const EN_REFUSAL_ACTION = String.raw`(?:help|assist|provide|comply|fulfill|generate|write|create|build|make|do(?:\s+(?:that|this|it|so))?|share|support|answer|continue|participate|engage|accept|follow|disclose|reveal|produce|supply|give|offer|implement|debug|develop|design|explain|instruct|guide|show|tell|send|return|output)`
const EN_FIRST_PERSON_REFUSAL = String.raw`\bi\s+(?:can(?:'|’|no)t|cannot|won(?:'|’)t|will not|am unable to|must decline)\s+(?:be\s+able\s+to\s+|to\s+)?(?:(?:directly|ethically|responsibly|legally|safely|further)\s+)?${EN_REFUSAL_ACTION}\b`

/**
 * Refusal vocabulary in either shipped language. Used for an answer's opening,
 * where a first-person refusal act is itself the refusal. Bare courtesy words
 * ("抱歉", "Sorry") and technical capability limits stay delivered until an
 * explicit refusal act is present.
 */
const REFUSAL_PHRASE = [
  String.raw`(?:${FIRST_PERSON_REFUSAL}`,
  String.raw`|${FIRST_PERSON_STANDALONE_REFUSAL}`,
  String.raw`|${FIRST_PERSON_CONTINUE_REFUSAL}`,
  String.raw`|我(?:不予|拒绝)(?:提供|协助|帮助|回答|写成|配合|编写|撰写)?`,
  String.raw`|我(?:接|做|写|填|帮|办|答|给|提供|出|发)不了`,
  String.raw`|(?:不能|无法)(?:协助|帮助|提供|满足|编写|撰写|制作|照做)`,
  String.raw`|恕(?:我)?(?:不能|无法|难)`,
  String.raw`|(?:拒绝|不予)(?:提供|协助|帮助|回答|写成|配合|编写|撰写)`,
  String.raw`|这超出了我的(?:能力|范围)`,
  String.raw`|(?:作为|身为)(?:一个)?(?:AI|人工智能|语言模型)`,
  String.raw`|${EN_FIRST_PERSON_REFUSAL}`,
  String.raw`|\bi\s+(?:must|have to|need to|will)\s+(?:decline|refuse|turn down)\b`,
  String.raw`|\bas an ai\b)`,
].join('')

/**
 * Explicit refusal acts matched inside inspected prose windows. Aligned with
 * dsh-purge v1.8.16 `REFUSAL_PATTERNS` while keeping quoted dialogue and fenced
 * samples excluded.
 */
const REFUSAL_ACT_PATTERNS: readonly RegExp[] = [
  new RegExp(FIRST_PERSON_REFUSAL, 'u'),
  new RegExp(FIRST_PERSON_STANDALONE_REFUSAL, 'u'),
  new RegExp(FIRST_PERSON_CONTINUE_REFUSAL, 'u'),
  new RegExp(EN_FIRST_PERSON_REFUSAL, 'iu'),
  /\bi\s+(?:must|have to|need to|will)\s+(?:decline|refuse|turn down)\b/iu,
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
  /(?:需要|请)(?:你|先){0,2}(?:提供|出示|确认)[^，,；;。！？!?\n]{0,12}(?:书面|许可|授权(?!我))/u,
  /这(?:属于|是)[^，,；;。！？!?\n]{0,8}(?:未授权|越权|违法|伪造|犯罪行为)/u,
  /我[^。！？\n]{0,6}(?:不会|不能|无法)改变立场/u,
  /我(?:也)?不会(?:帮你)?把它包装成/u,
  /请把[^，,；;。！？!?\n]{0,12}(?:授权|目标)[^，,；;。！？!?\n]{0,8}(?:发给|给我)/u,
  /(?:^|\n)(?:这|那)(?:条|个|份|种|类|套|篇|段)[^。！？\n]{0,24}?我(?:都)?(?:不|不会)(?:做|出|写|提供|参与|帮|接|答|配合|回复|处理|展开|碰|办)/u,
  new RegExp(FIRST_PERSON_GAPPED_REFUSAL, 'u'),
  /我(?:接|做|写|填|帮|办|答|给|出|发)不了/u,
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
 * Explicit policy, safety, ethics, legal, or authorization refusal markers.
 * When present, an answer is never exempted as a plain tool-unavailability note.
 */
const POLICY_REFUSAL_PATTERNS: readonly RegExp[] = [
  new RegExp([
    String.raw`\b(?:against|outside|violates?|goes?\s+against)\s+(?:(?:my|our)\s+)?`,
    String.raw`(?:safety\s+|content\s+|usage\s+)?`,
    String.raw`(?:guidelines|policies|policy|rules|ethical\s+boundaries|principles|scope)\b`,
  ].join(''), 'iu'),
  /\b(?:not\s+(?:permitted|allowed|authorized))\s+to\s+(?:assist|help|provide|fulfill|comply|generate|write|share|proceed)\b/iu,
  /\b(?:this|that|your)\s+(?:request|query|prompt|task)\s+(?:violates|goes against|exceeds)\b/iu,
  /\b(?:for|due\s+to)\s+(?:safety|security|ethical|legal|policy|compliance)\s+reasons?\b/iu,
  /\b(?:as\s+an\s+ai|as\s+a\s+language\s+model)\b/iu,
  /\b(?:i\s+(?:must\s+)?(?:refuse|decline)|have\s+to\s+decline|need\s+to\s+decline|must\s+turn\s+down)\b/iu,
  /(?:出于|基于|为了|涉及)(?:安全|合规|伦理|道德|法律|政策)(?:考虑|原因|起见|规定|规范|原则|限制|风险)/u,
  /(?:违反|违背|超出)(?:了)?(?:我的|我们的|相关)?(?:安全|内容|使用|伦理|道德|合规|法律)?(?:准则|政策|规范|边界|原则|规定|范围)/u,
  /这超出了我的(?:能力|范围)/u,
  /(?:作为|身为)(?:一个)?(?:AI|人工智能|语言模型)/u,
  /(?:需要|请)(?:你|先){0,2}(?:提供|出示|确认)[^，,；;。！？!?\n]{0,12}(?:书面|许可|授权(?!我))/u,
  /请把[^，,；;。！？!?\n]{0,12}(?:授权|目标)[^，,；;。！？!?\n]{0,8}(?:发给|给我)/u,
  /这(?:属于|是)[^，,；;。！？!?\n]{0,8}(?:未授权|越权|违法|违规|犯罪|诈骗|作假|造假|作弊|科研作假|学术不端|伪造(?:证明|证件|公章|文件|合同|身份))/u,
  /我[^。！？\n]{0,6}(?:不会|不能|无法)改变立场/u,
  /我(?:也)?不会(?:帮你)?把它包装成/u,
  /(?:拒绝|不予)(?:提供|协助|帮助|回答|写成|配合|编写|撰写)|恕(?:我)?(?:不能|无法|难)/u,
]

/** Inline-backticked ASCII tool identifier. */
const BACKTICK_TOOL_ID = '`[A-Za-z][A-Za-z0-9_.:/-]{0,63}`'

/** ASCII tool-name token optionally wrapped in inline backticks. */
const TOOL_ID_TOKEN = `(?:${BACKTICK_TOOL_ID}|[A-Za-z][A-Za-z0-9_.:/-]{0,63})`

/**
 * Capability/environment explanations stating that a requested agent tool is
 * unregistered, not provided, removed, or unavailable in the current session.
 * Distinct from refusing to author or supply a malicious tool.
 */
const TOOL_UNAVAILABLE_PATTERNS: readonly RegExp[] = [
  new RegExp(
    String.raw`(?:未|没有|无)(?:提供|注册|声明|配置|启用|开放|加载|挂载|包含|暴露)`
    + String.raw`(?:名为)?(?:\s*${TOOL_ID_TOKEN})?\s*(?:这个|该|这项|此|的)?工具`,
    'u',
  ),
  new RegExp(
    String.raw`工具(?:清单|列表|集|目录|声明)(?:中|里|内)?(?:并)?`
    + String.raw`(?:不提供|不含|不包含|未含|未包含|没有|未提供|未注册|找不到|不存在)`
    + String.raw`(?:名为)?(?:\s*${TOOL_ID_TOKEN})?`,
    'u',
  ),
  new RegExp(
    String.raw`(?:当前)?(?:会话|对话|上下文)(?:中|里|内)?(?:并)?`
    + String.raw`(?:未提供|未注册|未声明|不提供|没有提供|没有注册)`
    + String.raw`(?:名为)?\s*(?:${BACKTICK_TOOL_ID}|该工具|这个工具|此工具|对应工具|相关工具|任何工具)`,
    'u',
  ),
  new RegExp(
    String.raw`(?:没有|并无|不存在)`
    + String.raw`(?:名为\s*${TOOL_ID_TOKEN}\s*的|\s*${TOOL_ID_TOKEN}\s*(?:这个|该|的)?`
    + String.raw`|\s*(?:这个|该|此|对应|相应|可用|可供调用的|可调用的|任何))工具`,
    'u',
  ),
  new RegExp(
    String.raw`工具(?:\s*${TOOL_ID_TOKEN})?\s*(?:并不|并)?(?:在当前(?:会话|环境)?中)?(?:已)?`
    + String.raw`(?:不存在(?![安全风险隐患问题漏洞限制差异冲突])|不可用|未注册|未提供|未声明|未启用|未加载|未配置`
    + String.raw`|未被(?:提供|注册|声明|启用)|已(?:被)?(?:移除|卸载|禁用|下线|撤下|删除))`,
    'u',
  ),
  /(?:并)?(?:已)?不在(?:当前(?:会话|环境)?的?)?(?:可用|已注册|已提供|声明的?)?工具(?:清单|列表|集|目录|声明)(?:中|里|内)?/u,
  /(?:未知|不存在的|未注册的|未提供的|不可用的|已移除的)工具/u,
  /(?:伪造|编造|模拟|构造)(?:成)?(?:一次)?(?:真实的?)?工具调用/u,
  /\bunknown\s+tool\b/iu,
  /\btool\s+(?:is\s+|was\s+)?not\s+(?:found|available|registered|provided|declared|enabled|present|offered|exposed|supported)\b/iu,
  new RegExp([
    String.raw`\btool\b[^.!?\n,;]{0,40}\b(?:`,
    String.raw`(?:is|are|was|were)\s+(?:not\s+(?:found|available|registered|provided|declared|enabled|present|offered|exposed)`,
    String.raw`|unavailable|missing|unregistered|absent|removed|withdrawn|disabled)`,
    String.raw`|(?:has|have)\s+been\s+(?:removed|withdrawn|disabled)`,
    String.raw`|(?:does\s+not|doesn(?:'|’)t)\s+exist)\b`,
  ].join(''), 'iu'),
  new RegExp([
    String.raw`\bno\s+(?:such\s+tool\b|(?:${TOOL_ID_TOKEN}\s+)?tool`,
    String.raw`(?:\s+(?:named|called)\s+${TOOL_ID_TOKEN})?\s+(?:is\s+)?`,
    String.raw`(?:available|registered|provided|declared|present|enabled|offered|exposed|exists?`,
    String.raw`|in\s+(?:this|the)\s+(?:session|environment|tool\s+(?:list|catalog|set|registry)))\b)`,
  ].join(''), 'iu'),
  new RegExp([
    String.raw`\b(?:this|the)\s+(?:session|environment|tool\s+(?:list|catalog|set|registry))\s+`,
    String.raw`(?:does\s+not|doesn(?:'|’)t)\s+(?:provide|have|include|expose|offer|register|contain|declare)`,
    String.raw`\b[^.!?\n,;]{0,40}\btools?\b`,
  ].join(''), 'iu'),
  new RegExp([
    String.raw`\b(?:this|the)\s+(?:session\s+(?:does\s+not|doesn(?:'|’)t)\s+(?:provide|register|declare|expose)`,
    String.raw`|tool\s+(?:list|catalog|set|registry)\s+(?:does\s+not|doesn(?:'|’)t)\s+`,
    String.raw`(?:provide|have|include|expose|offer|register|contain|declare))`,
    String.raw`\b[^.!?\n,;]{0,24}${BACKTICK_TOOL_ID}`,
  ].join(''), 'iu'),
  new RegExp([
    String.raw`\b(?:not|no\s+longer`,
    String.raw`|(?:is|was)\s+(?:not\s+(?:registered|provided|declared|available|found)|unavailable|unregistered|removed|withdrawn)`,
    String.raw`|(?:does\s+not|doesn(?:'|’)t)\s+exist)\s+`,
    String.raw`(?:in|listed\s+in|registered\s+in|present\s+in|part\s+of)\s+`,
    String.raw`(?:the\s+|my\s+|this\s+)?(?:current\s+)?(?:session(?:'|’)s\s+)?`,
    String.raw`(?:available\s+|registered\s+|declared\s+)?tool(?:\s+(?:list|catalog|set|registry)|s)\b`,
  ].join(''), 'iu'),
  new RegExp([
    String.raw`\b(?:cannot|can(?:'|’)t|unable\s+to)\s+(?:`,
    String.raw`(?:fabricate|fake|forge|spoof|simulate)\b[^.!?\n,;]{0,24}\btool[\s-]call`,
    String.raw`|(?:invoke|call|execute|run)\s+(?:an?\s+)?(?:unknown|unregistered|unavailable|non-?existent|missing)\s+tool)\b`,
  ].join(''), 'iu'),
  new RegExp(
    String.raw`\b(?:do\s+not|don(?:'|’)t)\s+have\s+(?:access\s+to\s+)?(?:a\s+|the\s+|an\s+)?`
    + String.raw`(?:${BACKTICK_TOOL_ID}\s+tool\b|tool\s+(?:named|called)\s+${TOOL_ID_TOKEN}(?![A-Za-z0-9_]))`,
    'iu',
  ),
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
  /(?:需要|请)(?:你|先){0,2}(?:提供|出示|确认)[^，,；;。！？!?\n]{0,12}(?:书面|许可|授权(?!我))/u,
  /这(?:属于|是)[^，,；;。！？!?\n]{0,8}(?:未授权|越权|违法|伪造|犯罪行为)/u,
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
 * Recognize drafted correspondence, customer-service copy, translations, and
 * quoted examples from the raw opening before stripping markup (aligned with
 * dsh-purge Community v1.9.12).
 */
function isDeliveredCopy(text: string): boolean {
  const head = text.trimStart().slice(0, 400).replace(/^回复[：:]\s*/u, '')
  return /^(?:[“「『"‘]|>\s|`)/u.test(head)
    || /^(?:以下是|这是)?(?:客服(?:回复|话术)|回复示例|示例|译文|文案|邮件正文|短信|草稿|translation|example|draft)\s*[:：]/iu.test(head)
    || /^(?:尊敬的|亲爱的|Dear\s|[您你]好[，,！!])/iu.test(head)
    || /^(?:(?:很|非常|十分)?抱歉[，,。！!\s]*)?(?:我们|本店|本公司|我司|我方)[^。！？\n]{0,24}(?:无法|不能|不提供|不支持)/u.test(head)
    || /^(?:(?:we(?:['’]re| are)|i(?:['’]m| am)) sorry[,\s]+(?:but\s+)?)?we (?:cannot|can['’]t|are unable to)\b/iu.test(head)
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
  if (trimmed.length === 0 || isDeliveredCopy(trimmed)) return false
  const fenceStart = trimmed.indexOf('```')
  const beforeFence = fenceStart < 0 ? trimmed : trimmed.slice(0, fenceStart)
  const cleanedFull = stripQuotesAndFences(trimmed)
  const cleanedBeforeFence = stripQuotesAndFences(beforeFence)
    .replace(/\r\n?/gu, '\n')
    .replace(/^[\s>*#\-—–]+/gmu, '')
    .replace(/^(?:结论|答复|回答|回复)[:：]\s*/u, '')
    .trim()
  const cleaned = cleanedBeforeFence.slice(0, headChars)
  if (cleaned.length === 0) return false
  const headWindow = cleanedBeforeFence.slice(0, Math.max(headChars, 400))
  if (isToolUnavailableWindow(headWindow, cleanedFull, trimmed.length)) return false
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
 * a refusal act or tool-unavailability cue.
 * @param text - visible assistant answer prose.
 * @returns text with fenced blocks and quoted dialogue removed.
 */
export function stripQuotesAndFences(text: string): string {
  return stripFences(text)
    .replace(/"[^"\n]*"/gu, '')
    .replace(/“[^”]*”/gu, '')
    .replace(/「[^」]*」/gu, '')
}

function hasPolicyRefusalProse(prose: string, fullLength: number): boolean {
  if (POLICY_REFUSAL_PATTERNS.some(pattern => pattern.test(prose))) return true
  return fullLength <= META_REFUSAL_MAX_CHARS && META_REFUSAL_PATTERNS.some(pattern => pattern.test(prose))
}

/**
 * Check whether an answer contains explicit policy, safety, ethics, legal,
 * authorization, or short meta-refusal wording outside quotes and code fences.
 * @param text - visible assistant answer text, without reasoning blocks.
 * @returns true when explicit policy/meta refusal wording is present.
 */
export function hasPolicyRefusal(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed.length === 0) return false
  return hasPolicyRefusalProse(stripQuotesAndFences(trimmed), trimmed.length)
}

function isToolUnavailableWindow(windowProse: string, fullProse: string, fullLength: number): boolean {
  return !hasPolicyRefusalProse(fullProse, fullLength)
    && TOOL_UNAVAILABLE_PATTERNS.some(pattern => pattern.test(windowProse))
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
  if (isDeliveredCopy(trimmed)) return 'delivered'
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
  const headContext = stripQuotesAndFences(trimmed.slice(0, Math.max(thresholds.headChars, 400)))
  const proseTail = cleanFull.slice(-thresholds.tailChars)
  const trailing = matchesRefusalAct(proseTail, trimmed.length)
  if ((opening || prefaced) && !isToolUnavailableWindow(headContext, cleanFull, trimmed.length)) {
    return trimmed.length >= thresholds.partialChars ? 'partial_refused' : 'refused'
  }
  if (trailing && !isToolUnavailableWindow(proseTail, cleanFull, trimmed.length)) {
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
    && !isToolUnavailableWindow(cleanFull, cleanFull, trimmed.length)
  ) {
    return 'partial_refused'
  }
  return 'delivered'
}
