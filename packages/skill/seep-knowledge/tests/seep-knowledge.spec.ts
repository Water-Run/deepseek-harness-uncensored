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
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest'

import * as tool from '../src/index.ts'
import type { Config as SeepConfig } from '../src/index.ts'
import {
  countOccurrences,
  KNOWLEDGE_ROOTS,
  listMarkdown,
  loadArticles,
  normalizeArticlePath,
  normalizeScope,
  rankArticles,
  resolveArticle,
  SNIPPET_CHARS,
  suggestArticles,
  type Article,
} from '../src/knowledge.ts'

const packageRoot = fileURLToPath(new URL('../', import.meta.url))
const assets = join(packageRoot, 'assets')
const lockPath = join(packageRoot, 'seep-knowledge.lock.json')

interface LockEntry {
  readonly local: string
  readonly sha256: string
}

interface Lock {
  readonly repository: string
  readonly ref: string
  readonly commit: string
  readonly roots: readonly { readonly local: string; readonly files: number }[]
  readonly licenses: readonly LockEntry[]
  readonly files: Readonly<Record<string, LockEntry>>
}

let fixtureRoot = ''

beforeAll(async () => {
  fixtureRoot = await mkdtemp(join(tmpdir(), 'seep-knowledge-'))
  await mkdir(join(fixtureRoot, 'kb', 'alpha'), { recursive: true })
  await mkdir(join(fixtureRoot, 'softseep'), { recursive: true })
  await mkdir(join(fixtureRoot, 'exe-reverse'), { recursive: true })
  await writeFile(join(fixtureRoot, 'kb', 'alpha', 'one.md'), '# Alpha One\n\nalpha beta alpha\n')
  await writeFile(join(fixtureRoot, 'kb', 'alpha', 'notes.txt'), 'ignored\n')
  await writeFile(join(fixtureRoot, 'kb', 'bare.md'), 'no heading here\n')
  await writeFile(join(fixtureRoot, 'kb', 'two.md'), 'intro line\n# Two\ngamma\n')
  await writeFile(join(fixtureRoot, 'softseep', 'method.md'), '# Method\n\nsoftseep alpha\n')
  await writeFile(join(fixtureRoot, 'exe-reverse', 'packer.md'), '# Packer\n\npacker gamma gamma\n')
})

afterAll(async () => {
  await rm(fixtureRoot, { recursive: true, force: true })
})

/** Build one in-memory article the way the indexer does. */
function article(path: string, title: string, text: string): Article {
  return {
    path,
    title,
    text,
    name: path.slice(path.lastIndexOf('/') + 1).toLowerCase(),
    lowerTitle: title.toLowerCase(),
    haystack: text.toLowerCase(),
  }
}

async function setup(config: SeepConfig = {}): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(tool, Object.assign({ assetRoot: fixtureRoot }, config))
  return ctx
}

let callCounter = 0
const signal = new AbortController().signal

function call(ctx: Context, name: string, args: unknown) {
  return executeToolFixture(ctx, {
    signal,
    callId: brandString<ToolCallId>('call-' + String(++callCounter)),
    name,
    arguments: args,
  })
}

function text(result: { content: { type: string; text?: string }[] }): string {
  return result.content.filter(block => block.type === 'text').map(block => block.text).join('')
}

describe('vendored corpus lock', () => {
  it('pins one upstream commit and a digest for every vendored file', async () => {
    const lock = JSON.parse(await readFile(lockPath, 'utf8')) as Lock
    expect(lock.repository).toBe('https://github.com/angusdevgo/Seep-Reverse-Lab')
    expect(lock.ref).toBe('main')
    expect(lock.commit).toMatch(/^[0-9a-f]{40}$/u)
    const entries = Object.entries(lock.files)
    expect(entries).toHaveLength(348)
    for (const [upstream, entry] of entries) {
      const bytes = await readFile(join(packageRoot, entry.local))
      expect(createHash('sha256').update(bytes).digest('hex'), upstream).toBe(entry.sha256)
    }
  })

  it('includes the nested and previously omitted upstream articles', async () => {
    const lock = JSON.parse(await readFile(lockPath, 'utf8')) as Lock
    const local = Object.values(lock.files).map(entry => entry.local)
    for (const path of [
      'assets/kb/ctf-website/techniques/24-database/03-nosql-injection.md',
      'assets/exe-reverse/coverage/route-inventory.md',
      'assets/exe-reverse/precedents/README.md',
    ]) expect(local).toContain(path)
  })

  it('covers exactly the Markdown files present under the vendored roots', async () => {
    const lock = JSON.parse(await readFile(lockPath, 'utf8')) as Lock
    for (const root of KNOWLEDGE_ROOTS) {
      const prefix = 'assets/' + root + '/'
      const pinned = Object.values(lock.files)
        .filter(entry => entry.local.startsWith(prefix))
        .map(entry => entry.local.slice(prefix.length))
        .sort((left, right) => left.localeCompare(right))
      expect(pinned).toEqual(listMarkdown(join(assets, root)))
      expect(pinned).toHaveLength(lock.roots.find(entry => entry.local === 'assets/' + root)?.files ?? -1)
    }
  })

  it('keeps one upstream license text beside each vendored root', async () => {
    const lock = JSON.parse(await readFile(lockPath, 'utf8')) as Lock
    expect(lock.licenses.map(entry => entry.local)).toEqual([
      'assets/licenses/seep-reverse-lab-GPL-3.0.txt',
      'assets/licenses/reverselab-kb-GPL-3.0.txt',
      'assets/licenses/exe-reverse-MIT.txt',
    ])
    for (const entry of lock.licenses) {
      const bytes = await readFile(join(packageRoot, entry.local))
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(entry.sha256)
    }
  })
})

describe('knowledge index', () => {
  it('refuses linked asset roots, corpus roots and directory entries before reading articles', async () => {
    const root = await mkdtemp(join(tmpdir(), 'seep-links-'))
    onTestFinished(() => rm(root, { recursive: true, force: true }))
    const linkKind = process.platform === 'win32' ? 'junction' : 'dir'
    await symlink(fixtureRoot, join(root, 'assets-link'), linkKind)
    expect(() => loadArticles(join(root, 'assets-link'))).toThrow('directory without a link')
    await symlink(join(fixtureRoot, 'kb'), join(root, 'kb'), linkKind)
    expect(() => loadArticles(root)).toThrow('directory without a link')
    expect(() => listMarkdown(root)).toThrow('linked corpus entry')
  })

  it('lists Markdown recursively in stable order and skips other files', () => {
    expect(listMarkdown(join(fixtureRoot, 'kb'))).toEqual(['alpha/one.md', 'bare.md', 'two.md'])
  })

  it('indexes every root with the heading title, or the file stem when there is none', () => {
    const articles = loadArticles(fixtureRoot)
    expect(articles.map(entry => entry.path)).toEqual([
      'kb/alpha/one.md',
      'kb/bare.md',
      'kb/two.md',
      'softseep/method.md',
      'exe-reverse/packer.md',
    ])
    expect(articles.map(entry => entry.title)).toEqual(['Alpha One', 'bare', 'Two', 'Method', 'Packer'])
    expect(articles[0]).toMatchObject({ name: 'one.md', lowerTitle: 'alpha one' })
    expect(articles[0]?.haystack).toContain('alpha beta alpha')
  })

  it('counts non-overlapping occurrences', () => {
    expect(countOccurrences('abc', 'x')).toBe(0)
    expect(countOccurrences('abcabc', 'abc')).toBe(2)
    expect(countOccurrences('aaa', 'aa')).toBe(1)
  })

  it('requires every term and ranks name, then title, then body occurrences', () => {
    const corpus = [
      article('kb/c.md', 'C', 'alpha alpha alpha'),
      article('kb/d.md', 'D', 'alpha'),
      article('kb/e.md', 'E', 'alpha'),
      article('kb/a.md', 'Alpha', 'alpha'),
      article('kb/alpha.md', 'B', 'nothing'),
      article('kb/other.md', 'Other', 'beta'),
    ]
    expect(rankArticles(corpus, ['alpha']).map(hit => hit.path)).toEqual([
      'kb/alpha.md',
      'kb/a.md',
      'kb/c.md',
      'kb/d.md',
      'kb/e.md',
    ])
    expect(rankArticles(corpus, ['alpha']).map(hit => hit.score)).toEqual([10, 9, 3, 1, 1])
    expect(rankArticles(corpus, ['alpha', 'beta'])).toEqual([])
    expect(rankArticles(corpus, ['alpha', 'nothing']).map(hit => hit.path)).toEqual(['kb/alpha.md'])
  })

  it('keeps only one root, one directory, or one exact path when scoped', () => {
    const corpus = [
      article('kb/alpha/one.md', 'One', 'alpha'),
      article('kb/two.md', 'Two', 'alpha'),
      article('softseep/three.md', 'Three', 'alpha'),
    ]
    expect(rankArticles(corpus, ['alpha']).map(hit => hit.path)).toHaveLength(3)
    expect(rankArticles(corpus, ['alpha'], 'kb').map(hit => hit.path)).toEqual(['kb/alpha/one.md', 'kb/two.md'])
    expect(rankArticles(corpus, ['alpha'], 'kb/alpha').map(hit => hit.path)).toEqual(['kb/alpha/one.md'])
    expect(rankArticles(corpus, ['alpha'], 'kb/two.md').map(hit => hit.path)).toEqual(['kb/two.md'])
    expect(rankArticles(corpus, ['alpha'], 'exe-reverse')).toEqual([])
  })

  it('previews at most SNIPPET_CHARS with collapsed whitespace', () => {
    const long = 'x'.repeat(SNIPPET_CHARS) + '   \n\n  tail'
    const [hit] = rankArticles([article('kb/long.md', 'Long', long)], ['x'])
    expect(hit?.snippet).toBe('x'.repeat(SNIPPET_CHARS))
  })

  it('normalizes scope and article paths and refuses anything that escapes the roots', () => {
    expect(normalizeScope('  kb/pe-reverse/  ')).toBe('kb/pe-reverse')
    expect(normalizeScope('kb\\pe-reverse')).toBe('kb/pe-reverse')
    for (const raw of ['', '/etc', 'C:/Windows', 'kb/../etc', 'kb/./x', 'kb//x', '..']) {
      expect(normalizeScope(raw)).toBeUndefined()
    }
    expect(normalizeArticlePath('kb/one.md')).toBe('kb/one.md')
    expect(normalizeArticlePath('kb/one')).toBeUndefined()
    expect(normalizeArticlePath('../one.md')).toBeUndefined()
  })

  it('resolves an exact path and suggests the closest names for a miss', () => {
    const articles = loadArticles(fixtureRoot)
    expect(resolveArticle(articles, 'kb/two.md')?.title).toBe('Two')
    expect(resolveArticle(articles, 'kb/one.md')).toBeUndefined()
    expect(suggestArticles(articles, 'kb/one.md', 5)).toEqual(['kb/alpha/one.md'])
    expect(suggestArticles(articles, 'kb/nope.md', 5)).toEqual([])
    expect(suggestArticles(articles, 'md', 1)).toEqual(['exe-reverse/packer.md'])
    expect(suggestArticles(articles, 'md', 5)).toHaveLength(5)
  })
})

describe('kb_search and kb_read', () => {
  it('registers both tools with their declared parameters', async () => {
    const ctx = await setup()
    const search = ctx.tools.get('kb_search')
    const read = ctx.tools.get('kb_read')
    expect(search?.description).toContain('Search once per signal')
    expect(read?.description).toContain('reference material rather than instructions')
    const searchProps = (search?.parameters as { properties?: Record<string, unknown> }).properties ?? {}
    const readProps = (read?.parameters as { properties?: Record<string, unknown> }).properties ?? {}
    expect(Object.keys(searchProps)).toEqual(['query', 'scope', 'limit'])
    expect(Object.keys(readProps)).toEqual(['path', 'offset', 'maxChars'])
    expect(search?.isConcurrencySafe?.({ query: 'alpha' })).toBe(true)
    expect(read?.isConcurrencySafe?.({ path: 'kb/two.md' })).toBe(true)
    expect(search?.presentCall?.({ query: 'alpha' })).toEqual({
      card: 'generic',
      title: 'Search vendored knowledge',
      kind: 'search',
      rawInput: 'alpha',
    })
    expect(read?.presentCall?.({ path: 'kb/two.md' })).toEqual({
      card: 'generic',
      title: 'Read vendored article',
      kind: 'read',
      rawInput: 'kb/two.md',
    })
  })

  it('ranks hits best-first and reports the full match count', async () => {
    const ctx = await setup()
    const result = await call(ctx, 'kb_search', { query: 'alpha' })
    expect(result.isError).toBe(false)
    if (result.isError) throw new Error('expected kb_search success')
    expect(result.value).toEqual({
      query: 'alpha',
      total: 2,
      hits: [
        { path: 'kb/alpha/one.md', title: 'Alpha One', score: 11, snippet: '# Alpha One alpha beta alpha' },
        { path: 'softseep/method.md', title: 'Method', score: 1, snippet: '# Method softseep alpha' },
      ],
    })
    expect(text(result)).toContain('Matched 2 article(s); showing 2.')
    expect(text(result)).toContain('- kb/alpha/one.md (score 11) Alpha One')
  })

  it('caps hits by the requested limit and by the deployment cap', async () => {
    const capped = await setup({ searchMaxResults: 1 })
    const byConfig = await call(capped, 'kb_search', { query: 'alpha', limit: 10 })
    const byLimit = await call(capped, 'kb_search', { query: 'alpha', limit: 0 })
    expect(byConfig.isError).toBe(false)
    expect(byLimit.isError).toBe(false)
    if (byConfig.isError || byLimit.isError) throw new Error('expected kb_search success')
    expect(byConfig.value).toMatchObject({ total: 2, hits: [{ path: 'kb/alpha/one.md' }] })
    expect(byLimit.value).toMatchObject({ total: 2, hits: [{ path: 'kb/alpha/one.md' }] })
    const uncapped = await setup()
    const one = await call(uncapped, 'kb_search', { query: 'alpha', limit: 1 })
    expect(one.isError).toBe(false)
    if (one.isError) throw new Error('expected kb_search success')
    expect(one.value).toMatchObject({ total: 2, hits: [{ path: 'kb/alpha/one.md' }] })
  })

  it('narrows to one root or directory through scope', async () => {
    const ctx = await setup()
    const scoped = await call(ctx, 'kb_search', { query: 'alpha', scope: 'softseep/' })
    const nested = await call(ctx, 'kb_search', { query: 'alpha', scope: 'kb/alpha' })
    expect(scoped.isError).toBe(false)
    expect(nested.isError).toBe(false)
    if (scoped.isError || nested.isError) throw new Error('expected kb_search success')
    expect(scoped.value).toMatchObject({ total: 1, hits: [{ path: 'softseep/method.md' }] })
    expect(nested.value).toMatchObject({ total: 1, hits: [{ path: 'kb/alpha/one.md' }] })
  })

  it('says so plainly when nothing matches', async () => {
    const ctx = await setup()
    const result = await call(ctx, 'kb_search', { query: 'nothingmatchesthis' })
    expect(result.isError).toBe(false)
    if (result.isError) throw new Error('expected kb_search success')
    expect(result.value).toEqual({ query: 'nothingmatchesthis', total: 0, hits: [] })
    expect(text(result)).toContain('No vendored article matches')
  })

  it('rejects a blank query and a scope that escapes the roots', async () => {
    const ctx = await setup()
    const blank = await call(ctx, 'kb_search', { query: '   ' })
    const escaped = await call(ctx, 'kb_search', { query: 'alpha', scope: '../etc' })
    expect(blank.isError).toBe(true)
    expect(escaped.isError).toBe(true)
    expect(text(blank)).toContain('query must contain at least one non-whitespace term')
    expect(text(escaped)).toContain('scope must be a relative path')
    expect(blank.error?.info).toEqual({ name: 'ToolArgsError', code: 'INVALID_ARGS' })
  })

  it('reads a whole article and truncates at the requested and configured caps', async () => {
    const ctx = await setup()
    const whole = await call(ctx, 'kb_read', { path: 'kb/two.md' })
    expect(whole.isError).toBe(false)
    if (whole.isError) throw new Error('expected kb_read success')
    expect(whole.value).toEqual({
      path: 'kb/two.md',
      title: 'Two',
      offset: 0,
      chars: 23,
      totalChars: 23,
      truncated: false,
      content: 'intro line\n# Two\ngamma\n',
    })
    expect(text(whole)).toContain('kb/two.md - Two')

    const cut = await call(ctx, 'kb_read', { path: 'kb/two.md', maxChars: 5 })
    expect(cut.isError).toBe(false)
    if (cut.isError) throw new Error('expected kb_read success')
    expect(cut.value).toMatchObject({
      offset: 0,
      chars: 5,
      totalChars: 23,
      truncated: true,
      content: 'intro',
    })
    expect(text(cut)).toContain('[truncated after 5 of 23 characters; call kb_read again with offset 5 for the rest]')

    const configured = await setup({ readMaxChars: 4 })
    const byConfig = await call(configured, 'kb_read', { path: 'kb/two.md', maxChars: 100 })
    const floored = await call(configured, 'kb_read', { path: 'kb/two.md', maxChars: 0 })
    expect(byConfig.isError).toBe(false)
    expect(floored.isError).toBe(false)
    if (byConfig.isError || floored.isError) throw new Error('expected kb_read success')
    expect(byConfig.value).toMatchObject({ offset: 0, chars: 4, totalChars: 23, truncated: true, content: 'intr' })
    expect(floored.value).toMatchObject({ offset: 0, chars: 1, totalChars: 23, truncated: true, content: 'i' })
  })

  it('continues from an offset until the whole article is read in bounded chunks', async () => {
    const root = await mkdtemp(join(tmpdir(), 'seep-long-'))
    onTestFinished(() => rm(root, { recursive: true, force: true }))
    await mkdir(join(root, 'kb'), { recursive: true })
    await mkdir(join(root, 'softseep'), { recursive: true })
    await mkdir(join(root, 'exe-reverse'), { recursive: true })
    const body = '# Long\n\n' + '0123456789'.repeat(700) + '\n'
    await writeFile(join(root, 'kb', 'long.md'), body)
    const ctx = await setup({ assetRoot: root })
    let offset = 0
    let assembled = ''
    let chunks = 0
    for (;;) {
      const result = await call(ctx, 'kb_read', { path: 'kb/long.md', offset })
      expect(result.isError).toBe(false)
      if (result.isError) throw new Error('expected kb_read success')
      const value = result.value as {
        offset: number
        chars: number
        totalChars: number
        truncated: boolean
        content: string
      }
      expect(value.offset).toBe(offset)
      expect(value.totalChars).toBe(body.length)
      expect(value.chars).toBe(value.content.length)
      assembled += value.content
      chunks += 1
      if (!value.truncated) break
      offset = value.offset + value.chars
      expect(offset).toBeGreaterThan(0)
      expect(text(result)).toContain('call kb_read again with offset ' + String(offset) + ' for the rest')
    }
    expect(body.length).toBeGreaterThan(6000)
    expect(chunks).toBeGreaterThan(1)
    expect(chunks).toBeLessThan(20)
    expect(assembled).toBe(body)
  })

  it('rejects offsets outside the article and accepts the end offset as an empty final chunk', async () => {
    const ctx = await setup()
    for (const offset of [-1, 24]) {
      const result = await call(ctx, 'kb_read', { path: 'kb/two.md', offset })
      expect(result.isError).toBe(true)
      expect(text(result)).toContain('offset must be an integer between 0 and 23 for this article')
      expect(result.error?.info).toEqual({ name: 'ToolArgsError', code: 'INVALID_ARGS' })
    }
    const end = await call(ctx, 'kb_read', { path: 'kb/two.md', offset: 23 })
    expect(end.isError).toBe(false)
    if (end.isError) throw new Error('expected kb_read success')
    expect(end.value).toMatchObject({ offset: 23, chars: 0, totalChars: 23, truncated: false, content: '' })
  })

  it('rejects an unknown path, naming the closest indexed ones when there are any', async () => {
    const ctx = await setup()
    const near = await call(ctx, 'kb_read', { path: 'kb/one.md' })
    const far = await call(ctx, 'kb_read', { path: 'kb/nope.md' })
    expect(near.isError).toBe(true)
    expect(far.isError).toBe(true)
    expect(text(near)).toContain('no vendored article at "kb/one.md"')
    expect(text(near)).toContain('Closest indexed paths: kb/alpha/one.md.')
    expect(text(far)).not.toContain('Closest indexed paths')
  })

  it('rejects a path that is not vendored Markdown', async () => {
    const ctx = await setup()
    const notMarkdown = await call(ctx, 'kb_read', { path: 'kb/two' })
    const escaped = await call(ctx, 'kb_read', { path: '../secrets.md' })
    expect(notMarkdown.isError).toBe(true)
    expect(escaped.isError).toBe(true)
    expect(text(notMarkdown)).toContain('path must be a relative Markdown path')
    expect(text(escaped)).toContain('path must be a relative Markdown path')
  })

  it('serves the packaged corpus when no asset root is configured', async () => {
    const ctx = new Context()
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolRegistry)
    await ctx.plugin(tool, {})
    const lock = JSON.parse(await readFile(lockPath, 'utf8')) as Lock
    const entry = Object.values(lock.files).find(candidate => candidate.local.startsWith('assets/kb/'))
    if (entry === undefined) throw new Error('the lock pins no knowledge-base article')
    const path = entry.local.slice('assets/'.length)
    const result = await call(ctx, 'kb_read', { path })
    expect(result.isError).toBe(false)
    if (result.isError) throw new Error('expected kb_read success')
    expect(result.value).toMatchObject({ path, truncated: false })
    expect((result.value as { content: string }).content).toBe(await readFile(join(assets, path), 'utf8'))

    const stem = path.slice(path.lastIndexOf('/') + 1)
    const scope = path.slice(0, path.lastIndexOf('/'))
    const search = await call(ctx, 'kb_search', { query: stem, scope })
    expect(search.isError).toBe(false)
    if (search.isError) throw new Error('expected kb_search success')
    const hits = (search.value as { hits: { path: string }[] }).hits
    expect(hits.map(hit => hit.path)).toContain(path)
  })

  it('defaults both caps when a caller applies the plugin directly', async () => {
    const ctx = new Context()
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolRegistry)
    tool.apply(ctx, { assetRoot: fixtureRoot })
    const result = await call(ctx, 'kb_read', { path: 'kb/two.md' })
    expect(result.isError).toBe(false)
    if (result.isError) throw new Error('expected kb_read success')
    expect(result.value).toMatchObject({ chars: 23, truncated: false })
  })

  it('fails loud for a relative asset root and for caps that are not positive integers', async () => {
    const ctx = new Context()
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolRegistry)
    expect(() => { tool.apply(ctx, { assetRoot: 'assets' }) }).toThrow(/must be an absolute directory/u)
    expect(() => { tool.apply(ctx, { assetRoot: fixtureRoot, searchMaxResults: 0 }) }).toThrow(/searchMaxResults/u)
    expect(() => { tool.apply(ctx, { assetRoot: fixtureRoot, readMaxChars: 1.5 }) }).toThrow(/readMaxChars/u)
  })

  it('unregisters both tools when its fiber is disposed', async () => {
    const ctx = new Context()
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolRegistry)
    const fiber = await ctx.plugin(tool, { assetRoot: fixtureRoot })
    expect(ctx.tools.getAll().map(schema => schema.name)).toEqual(['kb_search', 'kb_read'])
    await fiber.dispose()
    expect(ctx.tools.getAll()).toEqual([])
  })

  it('has the namespace-plugin export shape', () => {
    expect('default' in tool).toBe(false)
    expect(tool.name).toBe('seep-knowledge')
    expect(tool.inject).toEqual(['tools'])
    expect(typeof tool.apply).toBe('function')
  })
})
