/**
 * Lightweight YAML tokenizer and live structural validator for Cordis patch
 * configuration files (`cordis.patch.yml`). Provides instant syntax colors and
 * line-level diagnostics in the built-in editor without external parser weight.
 *
 * @module @deepseek-ai/dsh-client-ui-settings-general/yaml-syntax
 */

/** Semantic highlight role for one slice of a YAML source line. */
export type YamlTokenKind =
  | 'comment'
  | 'key'
  | 'punctuation'
  | 'tag'
  | 'string'
  | 'number'
  | 'boolean'
  | 'null'
  | 'text'

/** One highlighted slice of a YAML source line. */
export interface YamlToken {
  readonly kind: YamlTokenKind
  readonly text: string
}

/** Diagnostic code mapped to localized hints in the editor UI. */
export type YamlDiagnosticCode =
  | 'tabIndent'
  | 'unclosedQuote'
  | 'expectedList'
  | 'singleBangJs'
  | 'missingColonSpace'

/** One line-addressed YAML syntax hint. */
export interface YamlDiagnostic {
  /** 1-based line number in the document. */
  readonly line: number
  /** 1-based column number where the issue begins. */
  readonly column: number
  /** Stable diagnostic code for localized copy lookup. */
  readonly code: YamlDiagnosticCode
}

/** Complete live analysis of a YAML configuration draft. */
export interface YamlAnalysis {
  /** True when no syntax issues were detected. */
  readonly valid: boolean
  /** Count of top-level sequence entries (`- ...`). */
  readonly entryCount: number
  /** Total number of physical lines in the draft. */
  readonly lineCount: number
  /** Ordered syntax diagnostics detected in the draft. */
  readonly diagnostics: readonly YamlDiagnostic[]
}

const NUMBER_PATTERN = /^-?(?:0x[0-9a-f]+|0o[0-7]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/u
const BOOLEAN_PATTERN = /^(?:true|false|yes|no|on|off)$/iu
const NULL_PATTERN = /^(?:null|~)$/iu

/** Locate the start index of a YAML `#` comment outside single/double quotes, or -1. */
function findCommentStart(text: string): number {
  let quote: '"' | "'" | null = null
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quote !== null) {
      if (quote === '"' && ch === '\\') {
        i++
        continue
      }
      if (ch === quote) {
        if (quote === "'" && text[i + 1] === "'") {
          i++
          continue
        }
        quote = null
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === '#' && (i === 0 || text[i - 1] === ' ' || text[i - 1] === '\t')) {
      return i
    }
  }
  return -1
}

/** Locate the key-value separating `:` (followed by space or end-of-string) outside quotes. */
function findMappingColon(text: string): number {
  let quote: '"' | "'" | null = null
  let flowDepth = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quote !== null) {
      if (quote === '"' && ch === '\\') {
        i++
        continue
      }
      if (ch === quote) {
        if (quote === "'" && text[i + 1] === "'") {
          i++
          continue
        }
        quote = null
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === '[' || ch === '{') {
      flowDepth++
      continue
    }
    if (ch === ']' || ch === '}') {
      if (flowDepth > 0) flowDepth--
      continue
    }
    if (flowDepth === 0 && ch === ':' && (i + 1 === text.length || text[i + 1] === ' ' || text[i + 1] === '\t')) {
      return i
    }
  }
  return -1
}

/** Find the closing quote index for a string starting at `start`, or -1 when unclosed. */
function findQuotedEnd(text: string, start: number): number {
  const quote = text[start]
  for (let i = start + 1; i < text.length; i++) {
    const ch = text[i]
    if (quote === '"' && ch === '\\') {
      i++
      continue
    }
    if (ch === quote) {
      if (quote === "'" && text[i + 1] === "'") {
        i++
        continue
      }
      return i
    }
  }
  return -1
}

/** Tokenize a YAML value segment (after `:` or `- `), handling tags, quotes, flow collections, and scalars. */
function tokenizeValue(value: string): YamlToken[] {
  const tokens: YamlToken[] = []
  let rest = value
  const leading = /^(\s+)/.exec(rest)?.[1]
  if (leading !== undefined) {
    tokens.push({ kind: 'text', text: leading })
    rest = rest.slice(leading.length)
  }
  if (rest.length === 0) return tokens

  const tagMatch = /^(!!?[A-Za-z0-9_./:-]+)(\s*)/.exec(rest)
  if (tagMatch !== null) {
    tokens.push({ kind: 'tag', text: tagMatch[1] ?? '' })
    if ((tagMatch[2] ?? '').length > 0) tokens.push({ kind: 'text', text: tagMatch[2] ?? '' })
    rest = rest.slice(tagMatch[0].length)
    if (rest.length === 0) return tokens
    tokens.push({ kind: 'text', text: rest })
    return tokens
  }

  const trimmed = rest.trimEnd()
  const trailing = rest.slice(trimmed.length)

  if ((trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2)
    || (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)) {
    tokens.push({ kind: 'string', text: trimmed })
    if (trailing.length > 0) tokens.push({ kind: 'text', text: trailing })
    return tokens
  }

  if (trimmed === '|' || trimmed === '>' || trimmed === '|-' || trimmed === '>-' || trimmed === '|+' || trimmed === '>+') {
    tokens.push({ kind: 'punctuation', text: trimmed })
    if (trailing.length > 0) tokens.push({ kind: 'text', text: trailing })
    return tokens
  }

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let i = 0
    while (i < trimmed.length) {
      const ch = trimmed[i] ?? ''
      if (ch === '[' || ch === ']' || ch === '{' || ch === '}' || ch === ',' || ch === ':') {
        tokens.push({ kind: 'punctuation', text: ch })
        i++
      } else if (ch === '"' || ch === "'") {
        const end = findQuotedEnd(trimmed, i)
        const sliceEnd = end === -1 ? trimmed.length : end + 1
        tokens.push({ kind: 'string', text: trimmed.slice(i, sliceEnd) })
        i = sliceEnd
      } else {
        let j = i
        while (j < trimmed.length && !'[]{},:"\''.includes(trimmed[j] ?? '')) j++
        const seg = trimmed.slice(i, j)
        const core = seg.trim()
        if (NUMBER_PATTERN.test(core)) tokens.push({ kind: 'number', text: seg })
        else if (BOOLEAN_PATTERN.test(core)) tokens.push({ kind: 'boolean', text: seg })
        else if (NULL_PATTERN.test(core)) tokens.push({ kind: 'null', text: seg })
        else tokens.push({ kind: 'text', text: seg })
        i = j
      }
    }
    if (trailing.length > 0) tokens.push({ kind: 'text', text: trailing })
    return tokens
  }

  if (NUMBER_PATTERN.test(trimmed)) tokens.push({ kind: 'number', text: trimmed })
  else if (BOOLEAN_PATTERN.test(trimmed)) tokens.push({ kind: 'boolean', text: trimmed })
  else if (NULL_PATTERN.test(trimmed)) tokens.push({ kind: 'null', text: trimmed })
  else tokens.push({ kind: 'text', text: trimmed })

  if (trailing.length > 0) tokens.push({ kind: 'text', text: trailing })
  return tokens
}

/**
 * Split one physical YAML line into syntax-highlighted tokens.
 * Concatenating all returned `token.text` values reproduces `line` verbatim.
 * @param line - one line of YAML text without line endings.
 * @returns ordered non-overlapping tokens covering the entire line.
 */
export function tokenizeYamlLine(line: string): readonly YamlToken[] {
  if (line.length === 0) return []
  const commentIndex = findCommentStart(line)
  const code = commentIndex === -1 ? line : line.slice(0, commentIndex)
  const comment = commentIndex === -1 ? '' : line.slice(commentIndex)
  const tokens: YamlToken[] = []

  let cursor = 0
  const indent = /^([ \t]+)/.exec(code)?.[1]
  if (indent !== undefined) {
    tokens.push({ kind: 'text', text: indent })
    cursor = indent.length
  }

  let body = code.slice(cursor)
  if (body === '---' || body === '...') {
    tokens.push({ kind: 'punctuation', text: body })
    body = ''
  } else if (body === '-' || body.startsWith('- ')) {
    tokens.push({ kind: 'punctuation', text: '-' })
    body = body.slice(1)
    if (body.startsWith(' ')) {
      tokens.push({ kind: 'text', text: ' ' })
      body = body.slice(1)
    }
  }

  if (body.length > 0) {
    const colon = findMappingColon(body)
    if (colon > 0) {
      tokens.push({ kind: 'key', text: body.slice(0, colon) })
      tokens.push({ kind: 'punctuation', text: ':' })
      tokens.push(...tokenizeValue(body.slice(colon + 1)))
    } else {
      tokens.push(...tokenizeValue(body))
    }
  }

  if (comment.length > 0) {
    tokens.push({ kind: 'comment', text: comment })
  }
  return tokens
}

/** Check whether a non-comment code line has an unclosed single or double quote. */
function findUnclosedQuoteColumn(code: string): number {
  let i = 0
  while (i < code.length) {
    const ch = code[i]
    if (ch === '"' || ch === "'") {
      const end = findQuotedEnd(code, i)
      if (end === -1) return i + 1
      i = end + 1
      continue
    }
    i++
  }
  return -1
}

/**
 * Validate a Cordis patch YAML draft (`cordis.patch.yml`) and collect line-level hints.
 * Checks tab indentation, unclosed quotes, invalid `!js` tags (must be `!!js`), missing
 * space after mapping colons, and non-list top-level roots.
 * @param source - full text from the YAML editor.
 * @returns structured analysis with validity, top-level entry count, and diagnostics.
 */
export function analyzeCordisPatchYaml(source: string): YamlAnalysis {
  const lines = source.split(/\r?\n/u)
  const diagnostics: YamlDiagnostic[] = []
  let entryCount = 0
  let sawFirstContent = false
  let blockScalarIndent: number | null = null

  for (let index = 0; index < lines.length; index++) {
    const lineNo = index + 1
    const raw = lines[index] ?? ''
    if (raw.trim() === '') continue

    const indentStr = /^([ \t]*)/.exec(raw)?.[1] ?? ''
    const indentLen = indentStr.length
    if (blockScalarIndent !== null) {
      if (indentLen > blockScalarIndent) continue
      blockScalarIndent = null
    }

    const tabCol = indentStr.indexOf('\t')
    if (tabCol !== -1) {
      diagnostics.push({ line: lineNo, column: tabCol + 1, code: 'tabIndent' })
    }

    const commentIndex = findCommentStart(raw)
    const code = (commentIndex === -1 ? raw : raw.slice(0, commentIndex)).trimEnd()
    const trimmed = code.trim()
    if (trimmed === '' || trimmed === '---' || trimmed === '...') continue

    if (!sawFirstContent) {
      sawFirstContent = true
      if (indentLen === 0 && trimmed !== '[]' && !trimmed.startsWith('- ') && trimmed !== '-') {
        diagnostics.push({ line: lineNo, column: 1, code: 'expectedList' })
      }
    }

    if (indentLen === 0 && (trimmed === '-' || trimmed.startsWith('- '))) {
      entryCount++
    }

    const unclosedCol = findUnclosedQuoteColumn(code)
    if (unclosedCol !== -1) {
      diagnostics.push({ line: lineNo, column: unclosedCol, code: 'unclosedQuote' })
    }

    const singleBangMatch = /(?:^|[\s:])(!js)(?:\s|$)/u.exec(code)
    if (singleBangMatch !== null) {
      diagnostics.push({ line: lineNo, column: singleBangMatch.index + 1, code: 'singleBangJs' })
    }

    const withoutDash = trimmed.startsWith('- ') ? trimmed.slice(2).trimStart() : trimmed
    if (unclosedCol === -1 && findMappingColon(withoutDash) === -1) {
      // Detect `key:value` typos (excluding URLs like `https://` and Windows drive paths or `!!js`).
      const badColon = /^([A-Za-z_][A-Za-z0-9_.-]*):([^\s/].*)$/u.exec(withoutDash)
      if (badColon !== null && !withoutDash.includes('://')) {
        const col = code.indexOf(':')
        diagnostics.push({ line: lineNo, column: col >= 0 ? col + 1 : 1, code: 'missingColonSpace' })
      }
    }

    if (/(?::|\s-)\s*[|>][+-]?\s*$/u.test(code)) {
      blockScalarIndent = indentLen
    }
  }

  return {
    valid: diagnostics.length === 0,
    entryCount,
    lineCount: lines.length,
    diagnostics,
  }
}
