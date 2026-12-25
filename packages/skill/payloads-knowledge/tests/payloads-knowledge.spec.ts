import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm/types'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as tool from '../src/index.ts'
import type { Config as PayloadsConfig } from '../src/index.ts'
import { loadArticles, normalizeArticlePath, normalizeScope, rankArticles, resolveArticle, suggestArticles } from '../src/knowledge.ts'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))
const assetRoot = join(packageRoot, 'assets')
const lockPath = join(packageRoot, 'payloads-knowledge.lock.json')

interface Lock {
  readonly repository: string
  readonly commit: string
  readonly license: string
  readonly roots: readonly { readonly id: string; readonly local: string; readonly files: number }[]
  readonly files: Readonly<Record<string, { readonly local: string; readonly sha256: string }>>
}

let tempRoot = ''
let callCounter = 0
const signal = new AbortController().signal

beforeAll(async () => { tempRoot = await mkdtemp(join(tmpdir(), 'payloads-knowledge-')) })
afterAll(async () => { if (tempRoot) await rm(tempRoot, { recursive: true, force: true }) })

async function setup(config: PayloadsConfig = {}): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(tool, config)
  return ctx
}

function call(ctx: Context, name: string, args: unknown) {
  return executeToolFixture(ctx, {
    signal,
    callId: brandString<ToolCallId>('call-' + String(++callCounter)),
    name,
    arguments: args,
  })
}

function text(result: { content: { type: string; text?: string }[] }): string {
  return result.content.filter(block => block.type === 'text').map(block => block.text ?? '').join('')
}

describe('payloads-knowledge corpus, lock, and path safety', () => {
  it('matches payloads-knowledge.lock.json across all 144 Markdown docs and MIT LICENSE', async () => {
    const lock = JSON.parse(await readFile(lockPath, 'utf8')) as Lock
    expect(lock.repository).toBe('https://github.com/swisskyrepo/PayloadsAllTheThings')
    expect(lock.commit).toMatch(/^[0-9a-f]{40}$/u)
    expect(lock.license).toBe('MIT')
    expect(Object.keys(lock.files)).toHaveLength(145)
    for (const entry of Object.values(lock.files)) {
      const bytes = await readFile(join(packageRoot, entry.local))
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(entry.sha256)
    }
    const articles = loadArticles(assetRoot)
    expect(articles.filter(a => a.path.startsWith('topics/'))).toHaveLength(104)
    expect(articles.filter(a => a.path.startsWith('methodology/'))).toHaveLength(33)
    expect(articles.filter(a => a.path.startsWith('guides/'))).toHaveLength(7)
    expect(articles).toHaveLength(144)
    const inlinePhpExec = /<\?(?:php|=)?(?:(?!\?>)[^\r\n])*?\b(?:system|shell_exec|passthru|eval|exec|popen|proc_open)\s*\(/iu
    for (const article of articles) {
      expect(article.text, `unexpected inline PHP exec snippet in ${article.path}`).not.toMatch(inlinePhpExec)
    }
  })

  it('rejects absolute paths, drive letters, traversal, and non-Markdown reads', () => {
    expect(normalizeScope('/etc')).toBeUndefined()
    expect(normalizeScope('C:/Windows')).toBeUndefined()
    expect(normalizeScope('topics/../guides')).toBeUndefined()
    expect(normalizeScope('topics/SQL Injection/')).toBe('topics/SQL Injection')
    expect(normalizeArticlePath('topics/SQL Injection/README.md')).toBe('topics/SQL Injection/README.md')
    expect(normalizeArticlePath('topics/SQL Injection/payloads.txt')).toBeUndefined()
  })

  it('ranks directory and title hits ahead of body-only hits and suggests closest paths', () => {
    const articles = loadArticles(assetRoot)
    const hits = rankArticles(articles, ['sql', 'injection'], 'topics')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0]?.path.toLowerCase()).toContain('sql injection')
    expect(resolveArticle(articles, 'topics/SQL Injection/README.md')).toBeDefined()
    expect(suggestArticles(articles, 'topics/SQLite', 3)).toContain('topics/SQL Injection/SQLite Injection.md')
  })

  it('refuses symlinked entries inside a corpus root', async () => {
    const fakeRoot = join(tempRoot, 'linked')
    await mkdir(join(fakeRoot, 'topics'), { recursive: true })
    await mkdir(join(fakeRoot, 'methodology'), { recursive: true })
    await mkdir(join(fakeRoot, 'guides'), { recursive: true })
    const target = join(tempRoot, 'outside.md')
    await writeFile(target, '# Outside\n')
    await symlink(target, join(fakeRoot, 'topics', 'bad.md'))
    expect(() => loadArticles(fakeRoot)).toThrow(/linked corpus entry/u)
  })
})

describe('payloads-knowledge plugin tools', () => {
  it('registers pat_search and pat_read with pagination and rejects invalid config or paths', async () => {
    expect(() => tool.Config({ searchMaxResults: 0 })).toThrow()
    const ctx = await setup({ searchMaxResults: 5, readMaxChars: 500 })

    const search = await call(ctx, 'pat_search', { query: 'sql injection', scope: 'topics', limit: 3 })
    expect(search.isError).toBe(false)
    expect(text(search)).toContain('topics/SQL Injection/')

    const first = await call(ctx, 'pat_read', { path: 'topics/SQL Injection/README.md', offset: 0, maxChars: 400 })
    expect(first.isError).toBe(false)
    expect(text(first)).toContain('call pat_read again with offset 400')

    const next = await call(ctx, 'pat_read', { path: 'topics/SQL Injection/README.md', offset: 400, maxChars: 400 })
    expect(next.isError).toBe(false)

    const bad = await call(ctx, 'pat_read', { path: '../README.md' })
    expect(bad.isError).toBe(true)
  })
})
