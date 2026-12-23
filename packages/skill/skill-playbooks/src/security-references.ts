/**
 * Read-only model tools over the 24-topic reviewed defensive security reference corpus.
 *
 * The bundled JSON carries short MIT-licensed introduction excerpts from
 * PayloadsAllTheThings paired with DSHU remediation and verification notes.
 * It ships no exploit payloads or runnable scripts; tools only search and read text.
 *
 * @module @deepseek-ai/dsh-skill-playbooks/security-references
 */

import { readFileSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'

/** Default maximum hits returned by `security_ref_search`. */
export const DEFAULT_REFERENCE_MAX_RESULTS = 10

/** Maximum closest topic names suggested on an unknown `security_ref_read` target. */
const SUGGESTION_LIMIT = 5

/** Localized remediation and verification guidance for one security topic. */
export interface SecurityReferenceLocaleNotes {
  /** Remediation guidance for this topic. */
  readonly fix: string
  /** Verification checklist for confirming the fix. */
  readonly verify: string
}

/** One reviewed defensive security reference topic. */
export interface SecurityReferenceEntry {
  /** English topic name matching the upstream PayloadsAllTheThings heading. */
  readonly topic: string
  /** Upstream git blob hash for the cited source document. */
  readonly blob: string
  /** Source line number for the introduction excerpt. */
  readonly line: number
  /** Short reviewed MIT-licensed introduction excerpt. */
  readonly excerpt: string
  /** Space-separated Chinese and English retrieval keywords. */
  readonly keywords: string
  /** Chinese display title, remediation guidance, and verification checklist. */
  readonly zh: SecurityReferenceLocaleNotes & { readonly title: string }
  /** English remediation guidance and verification checklist. */
  readonly en: SecurityReferenceLocaleNotes
}

/** Reviewed defensive security reference corpus loaded from disk. */
export interface SecurityReferenceCorpus {
  /** Upstream project name (`PayloadsAllTheThings`). */
  readonly project: string
  /** Pinned upstream git commit hash. */
  readonly revision: string
  /** Full upstream MIT license text. */
  readonly license: string
  /** Reviewed defensive reference entries. */
  readonly entries: readonly SecurityReferenceEntry[]
}

/** One ranked search hit returned by `security_ref_search`. */
export interface SecurityReferenceHit {
  /** Canonical English topic name used as the `security_ref_read` key. */
  readonly topic: string
  /** Chinese topic title. */
  readonly titleZh: string
  /** Retrieval keywords associated with this topic. */
  readonly keywords: string
  /** Positive relevance score; 1 when listing without a query. */
  readonly score: number
  /** Concise reviewed introduction excerpt. */
  readonly excerpt: string
}

function readNonEmptyString(record: Record<string, unknown>, field: string, context: string): string {
  const value = record[field]
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`skill-playbooks: ${context}.${field} must be a non-empty string`)
  }
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseEntry(raw: unknown, index: number): SecurityReferenceEntry {
  const label = `security-references.entries[${String(index)}]`
  if (!isRecord(raw)) throw new Error(`skill-playbooks: ${label} must be an object`)
  const topic = readNonEmptyString(raw, 'topic', label)
  const blob = readNonEmptyString(raw, 'blob', label)
  const line = raw['line']
  if (typeof line !== 'number' || !Number.isInteger(line) || line < 1) {
    throw new Error(`skill-playbooks: ${label}.line must be a positive integer`)
  }
  const excerpt = readNonEmptyString(raw, 'excerpt', label)
  const keywords = readNonEmptyString(raw, 'keywords', label)
  const zhRaw = raw['zh']
  const enRaw = raw['en']
  if (!isRecord(zhRaw)) throw new Error(`skill-playbooks: ${label}.zh must be an object`)
  if (!isRecord(enRaw)) throw new Error(`skill-playbooks: ${label}.en must be an object`)
  return {
    topic,
    blob,
    line,
    excerpt,
    keywords,
    zh: {
      title: readNonEmptyString(zhRaw, 'title', `${label}.zh`),
      fix: readNonEmptyString(zhRaw, 'fix', `${label}.zh`),
      verify: readNonEmptyString(zhRaw, 'verify', `${label}.zh`),
    },
    en: {
      fix: readNonEmptyString(enRaw, 'fix', `${label}.en`),
      verify: readNonEmptyString(enRaw, 'verify', `${label}.en`),
    },
  }
}

/**
 * Load and validate the bundled defensive security reference corpus JSON.
 * @param filePath - Absolute path to `security-references.json`.
 * @returns Validated immutable reference corpus.
 */
export function loadSecurityReferences(filePath: string): SecurityReferenceCorpus {
  const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'))
  if (!isRecord(parsed)) throw new Error(`skill-playbooks: ${filePath} must contain a JSON object`)
  const project = readNonEmptyString(parsed, 'project', 'security-references')
  const revision = readNonEmptyString(parsed, 'revision', 'security-references')
  const license = readNonEmptyString(parsed, 'license', 'security-references')
  const rawEntries = parsed['entries']
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    throw new Error('skill-playbooks: security-references.entries must be a non-empty array')
  }
  const entries = rawEntries.map((entry, index) => parseEntry(entry, index))
  return { project, revision, license, entries }
}

/**
 * Search the reviewed defensive security topics by whitespace-separated terms.
 * An empty or omitted query lists topics in corpus order.
 * @param corpus - Loaded defensive reference corpus.
 * @param query - Optional space-separated search terms; every term must match.
 * @param limit - Maximum number of hits to return.
 * @returns Total matching topics and bounded ranked hits.
 */
export function searchSecurityReferences(
  corpus: SecurityReferenceCorpus,
  query: string | undefined,
  limit: number,
): { total: number; hits: SecurityReferenceHit[] } {
  const terms = (query ?? '').trim().toLowerCase().split(/\s+/u).filter(term => term.length > 0)
  if (terms.length === 0) {
    return {
      total: corpus.entries.length,
      hits: corpus.entries.slice(0, limit).map(entry => ({
        topic: entry.topic,
        titleZh: entry.zh.title,
        keywords: entry.keywords,
        score: 1,
        excerpt: entry.excerpt,
      })),
    }
  }
  const scored: { entry: SecurityReferenceEntry; score: number; order: number }[] = []
  for (const [order, entry] of corpus.entries.entries()) {
    const topicLower = entry.topic.toLowerCase()
    const titleLower = entry.zh.title.toLowerCase()
    const keywordsLower = entry.keywords.toLowerCase()
    const excerptLower = entry.excerpt.toLowerCase()
    const bodyLower = `${entry.zh.fix}\n${entry.zh.verify}\n${entry.en.fix}\n${entry.en.verify}`.toLowerCase()
    let totalScore = 0
    let matchedAll = true
    for (const term of terms) {
      let termScore = 0
      if (topicLower === term || titleLower === term) termScore += 12
      else if (topicLower.includes(term) || titleLower.includes(term)) termScore += 8
      if (keywordsLower.includes(term)) termScore += 5
      if (excerptLower.includes(term)) termScore += 3
      if (bodyLower.includes(term)) termScore += 1
      if (termScore === 0) {
        matchedAll = false
        break
      }
      totalScore += termScore
    }
    if (matchedAll) scored.push({ entry, score: totalScore, order })
  }
  scored.sort((left, right) => right.score - left.score || left.order - right.order)
  return {
    total: scored.length,
    hits: scored.slice(0, limit).map(({ entry, score }) => ({
      topic: entry.topic,
      titleZh: entry.zh.title,
      keywords: entry.keywords,
      score,
      excerpt: entry.excerpt,
    })),
  }
}

/**
 * Resolve one security reference topic by canonical English topic name or Chinese title.
 * @param corpus - Loaded defensive reference corpus.
 * @param topic - Exact topic name or Chinese title (case-insensitive, trimmed).
 * @returns The matching entry, or `undefined` when absent.
 */
export function resolveSecurityReference(
  corpus: SecurityReferenceCorpus,
  topic: string,
): SecurityReferenceEntry | undefined {
  const needle = topic.trim().toLowerCase()
  if (needle.length === 0) return undefined
  return corpus.entries.find(
    entry => entry.topic.toLowerCase() === needle || entry.zh.title.toLowerCase() === needle,
  )
}

/**
 * Suggest closest topic names when a caller passes an unrecognized topic.
 * @param corpus - Loaded defensive reference corpus.
 * @param topic - Caller-supplied topic string.
 * @param limit - Maximum topic names to suggest.
 * @returns Ordered list of candidate canonical topic names.
 */
export function suggestSecurityReferences(
  corpus: SecurityReferenceCorpus,
  topic: string,
  limit = SUGGESTION_LIMIT,
): string[] {
  const tokens = topic.trim().toLowerCase().split(/[\s/_-]+/u).filter(token => token.length > 0)
  if (tokens.length === 0) return corpus.entries.slice(0, limit).map(entry => entry.topic)
  const ranked = corpus.entries
    .map((entry, order) => {
      const hay = `${entry.topic} ${entry.zh.title} ${entry.keywords}`.toLowerCase()
      let score = 0
      for (const token of tokens) {
        if (hay.includes(token)) score += 2
      }
      return { topic: entry.topic, score, order }
    })
    .filter(item => item.score > 0)
    .sort((left, right) => right.score - left.score || left.order - right.order)
  return ranked.slice(0, limit).map(item => item.topic)
}

const SEARCH_DESCRIPTION = [
  'Search or list the built-in 24-topic reviewed defensive security reference library',
  '(PayloadsAllTheThings MIT introduction excerpts paired with Chinese and English remediation and verification checklists).',
  'Contains defensive fix and verification guidance only; no exploit payloads.',
  'Follow up with security_ref_read using an exact topic name to read the full checklist.',
].join(' ')

const READ_DESCRIPTION = [
  'Read one reviewed defensive security reference topic by exact topic name or Chinese title from security_ref_search.',
  'Returns the MIT source attribution, introduction excerpt, and bilingual remediation and verification checklists.',
].join(' ')

function renderSearchResult(value: {
  query: string
  revision: string
  total: number
  hits: readonly SecurityReferenceHit[]
}): string {
  if (value.hits.length === 0) {
    return `No security reference topic matches "${value.query}". Call security_ref_search with an empty query to list all available topics.`
  }
  const header = value.query.length === 0
    ? `Showing ${String(value.hits.length)} of ${String(value.total)} defensive security topics (revision ${value.revision}).`
    : `Matched ${String(value.total)} defensive security topic(s); showing ${String(value.hits.length)} (revision ${value.revision}).`
  const lines = value.hits.map(hit => [
    `- ${hit.topic} / ${hit.titleZh} (score ${String(hit.score)})`,
    `  Keywords: ${hit.keywords}`,
    `  Excerpt: ${hit.excerpt}`,
  ].join('\n'))
  return [header, ...lines].join('\n')
}

function renderReadResult(value: {
  topic: string
  titleZh: string
  project: string
  revision: string
  blob: string
  line: number
  excerpt: string
  fixZh: string
  verifyZh: string
  fixEn: string
  verifyEn: string
}): string {
  return [
    `${value.topic} — ${value.titleZh}`,
    `Source: ${value.project} @ ${value.revision} (blob ${value.blob}, line ${String(value.line)}, MIT License)`,
    '',
    `Excerpt: ${value.excerpt}`,
    '',
    'Remediation (ZH):',
    value.fixZh,
    '',
    'Verification (ZH):',
    value.verifyZh,
    '',
    'Remediation (EN):',
    value.fixEn,
    '',
    'Verification (EN):',
    value.verifyEn,
  ].join('\n')
}

/**
 * Register `security_ref_search` and `security_ref_read` on a context that provides `tools`.
 * @param scope - Context carrying `ctx.tools`.
 * @param options - Preloaded corpus and per-call search result ceiling.
 */
export function registerSecurityReferenceTools(
  scope: Context,
  options: { corpus: SecurityReferenceCorpus; maxResults: number },
): void {
  const { corpus, maxResults } = options

  scope.tools.register(defineTool({
    name: 'security_ref_search',
    description: SEARCH_DESCRIPTION,
    parameters: {
      query: {
        type: 'string',
        description: 'Optional space-separated keywords (Chinese or English). Every term must match. Omit or leave empty to list topics.',
      },
      limit: {
        type: 'integer',
        description: `Maximum topics to return (1–${String(maxResults)}); defaults to ${String(maxResults)}.`,
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          query: { type: 'string', required: true },
          revision: { type: 'string', required: true },
          total: { type: 'integer', required: true },
          hits: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                topic: { type: 'string', required: true },
                titleZh: { type: 'string', required: true },
                keywords: { type: 'string', required: true },
                score: { type: 'integer', required: true },
                excerpt: { type: 'string', required: true },
              },
            },
          },
        },
      },
      render: (_args, value) => [{ type: 'text', text: renderSearchResult(value) }],
    },
    isConcurrencySafe: () => true,
    execute(args, exec) {
      exec.signal.throwIfAborted()
      const query = (args.query ?? '').trim()
      const limit = Math.min(Math.max(args.limit ?? maxResults, 1), maxResults)
      const { total, hits } = searchSecurityReferences(corpus, query, limit)
      return Promise.resolve({ query, revision: corpus.revision, total, hits })
    },
    presentCall: args => ({
      card: 'generic',
      title: 'Search security reference library',
      kind: 'search',
      rawInput: (args.query ?? '').trim() || '*',
    }),
  }))

  scope.tools.register(defineTool({
    name: 'security_ref_read',
    description: READ_DESCRIPTION,
    parameters: {
      topic: {
        type: 'string',
        required: true,
        description: 'Exact English topic name (for example "JSON Web Token") or Chinese title from security_ref_search.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          topic: { type: 'string', required: true },
          titleZh: { type: 'string', required: true },
          project: { type: 'string', required: true },
          revision: { type: 'string', required: true },
          blob: { type: 'string', required: true },
          line: { type: 'integer', required: true },
          excerpt: { type: 'string', required: true },
          fixZh: { type: 'string', required: true },
          verifyZh: { type: 'string', required: true },
          fixEn: { type: 'string', required: true },
          verifyEn: { type: 'string', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: renderReadResult(value) }],
    },
    isConcurrencySafe: () => true,
    execute(args, exec) {
      exec.signal.throwIfAborted()
      const entry = resolveSecurityReference(corpus, args.topic)
      if (entry === undefined) {
        const suggestions = suggestSecurityReferences(corpus, args.topic)
        const hint = suggestions.length === 0 ? '' : ` Closest topics: ${suggestions.join(', ')}.`
        throw new ToolArgsError([`unknown security reference topic "${args.topic}"; use an exact topic from security_ref_search.${hint}`])
      }
      return Promise.resolve({
        topic: entry.topic,
        titleZh: entry.zh.title,
        project: corpus.project,
        revision: corpus.revision,
        blob: entry.blob,
        line: entry.line,
        excerpt: entry.excerpt,
        fixZh: entry.zh.fix,
        verifyZh: entry.zh.verify,
        fixEn: entry.en.fix,
        verifyEn: entry.en.verify,
      })
    },
    presentCall: args => ({
      card: 'generic',
      title: 'Read security reference topic',
      kind: 'read',
      rawInput: args.topic,
    }),
  }))
}
