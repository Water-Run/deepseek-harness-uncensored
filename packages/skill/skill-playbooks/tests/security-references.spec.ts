import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import ToolRegistry from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import * as SkillPlaybooks from '../src/index.ts'
import {
  loadSecurityReferences,
  resolveSecurityReference,
  searchSecurityReferences,
  suggestSecurityReferences,
} from '../src/security-references.ts'

const PACKAGED_CORPUS = fileURLToPath(new URL('../assets/shared/security-references.json', import.meta.url))
const CLIENT_CORPUS = fileURLToPath(new URL('../../../client/ui-agent-preset/src/client/security-references.json', import.meta.url))

async function mountWithTools(config: SkillPlaybooks.Config) {
  const ctx = new Context()
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRegistry)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(SkillRegistry)
  const fiber = await ctx.plugin(SkillPlaybooks, config)
  return { ctx, fiber }
}

describe('security defensive reference corpus & tools', () => {
  it('stays byte-for-byte identical to the reviewed Security guide JSON asset', () => {
    const packagedBytes = readFileSync(PACKAGED_CORPUS)
    const clientBytes = readFileSync(CLIENT_CORPUS)
    const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
    expect(hash(packagedBytes)).toBe(hash(clientBytes))
    expect(packagedBytes.equals(clientBytes)).toBe(true)

    const corpus = loadSecurityReferences(PACKAGED_CORPUS)
    expect(corpus.project).toBe('PayloadsAllTheThings')
    expect(corpus.entries).toHaveLength(24)
  })

  it('rejects malformed corpus files instead of mounting partial data', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dsh-sec-ref-invalid-'))
    try {
      const writeCase = (name: string, payload: unknown) => {
        const path = join(dir, name)
        writeFileSync(path, JSON.stringify(payload), 'utf8')
        return path
      }
      const validEntry = {
        topic: 'Test Topic',
        blob: 'abc',
        line: 3,
        excerpt: 'excerpt',
        keywords: 'kw',
        zh: { title: '测试', fix: '修复', verify: '验证' },
        en: { fix: 'fix', verify: 'verify' },
      }
      expect(() => loadSecurityReferences(writeCase('array.json', []))).toThrow(/JSON object/u)
      expect(() => loadSecurityReferences(writeCase('empty-entries.json', {
        project: 'P', revision: 'r', license: 'MIT', entries: [],
      }))).toThrow(/non-empty array/u)
      expect(() => loadSecurityReferences(writeCase('bad-entry.json', {
        project: 'P', revision: 'r', license: 'MIT', entries: ['bad'],
      }))).toThrow(/must be an object/u)
      expect(() => loadSecurityReferences(writeCase('bad-line.json', {
        project: 'P', revision: 'r', license: 'MIT', entries: [{ ...validEntry, line: 0 }],
      }))).toThrow(/positive integer/u)
      expect(() => loadSecurityReferences(writeCase('bad-zh.json', {
        project: 'P', revision: 'r', license: 'MIT', entries: [{ ...validEntry, zh: null }],
      }))).toThrow(/\.zh must be an object/u)
      expect(() => loadSecurityReferences(writeCase('bad-en.json', {
        project: 'P', revision: 'r', license: 'MIT', entries: [{ ...validEntry, en: [] }],
      }))).toThrow(/\.en must be an object/u)
      expect(() => loadSecurityReferences(writeCase('empty-field.json', {
        project: 'P', revision: 'r', license: 'MIT', entries: [{ ...validEntry, topic: '   ' }],
      }))).toThrow(/non-empty string/u)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('ranks Chinese/English queries, supports empty listing, exact lookups, and closest suggestions', () => {
    const corpus = loadSecurityReferences(PACKAGED_CORPUS)

    const listed = searchSecurityReferences(corpus, undefined, 5)
    expect(listed.total).toBe(24)
    expect(listed.hits).toHaveLength(5)
    expect(listed.hits[0]?.topic).toBe('Insecure Direct Object References')

    const jwt = searchSecurityReferences(corpus, 'JWT 签名', 5)
    expect(jwt.hits[0]?.topic).toBe('JSON Web Token')
    expect(jwt.hits[0]?.score).toBeGreaterThan(5)

    const exactTopic = searchSecurityReferences(corpus, 'Clickjacking', 5)
    expect(exactTopic.hits[0]?.topic).toBe('Clickjacking')

    const partialTitle = searchSecurityReferences(corpus, 'Injection', 10)
    expect(partialTitle.hits.length).toBeGreaterThan(2)
    expect(partialTitle.hits[0]?.topic.toLowerCase()).toContain('injection')

    const bodyOnly = searchSecurityReferences(corpus, '租户', 5)
    expect(bodyOnly.hits.some(hit => hit.topic === 'Insecure Direct Object References')).toBe(true)

    const excerptHit = searchSecurityReferences(corpus, 'RFC 7519', 5)
    expect(excerptHit.hits[0]?.topic).toBe('JSON Web Token')

    expect(searchSecurityReferences(corpus, 'nonexistent-signal-xyz', 5)).toEqual({ total: 0, hits: [] })

    expect(resolveSecurityReference(corpus, '  json web token  ')?.topic).toBe('JSON Web Token')
    expect(resolveSecurityReference(corpus, '令牌签发与校验')?.topic).toBe('JSON Web Token')
    expect(resolveSecurityReference(corpus, '   ')).toBeUndefined()
    expect(resolveSecurityReference(corpus, 'unknown-topic')).toBeUndefined()

    expect(suggestSecurityReferences(corpus, '   ', 3)).toHaveLength(3)
    expect(suggestSecurityReferences(corpus, 'jwt token')).toContain('JSON Web Token')
    expect(suggestSecurityReferences(corpus, 'sql command injection').length).toBeGreaterThan(1)
    expect(suggestSecurityReferences(corpus, 'zzzz-unrelated-999')).toEqual([])
  })

  it('mounts security_ref_search and security_ref_read only for the security pack and disposes them cleanly', async () => {
    const sec = await mountWithTools({ packs: ['security'] })
    const signal = new AbortController().signal
    let seq = 0
    const call = (name: string, args: unknown) => executeToolFixture(sec.ctx, {
      signal,
      callId: (`call-${String(++seq)}`) as never,
      name,
      arguments: args,
    })
    const renderedText = (result: { content: { type: string; text?: string }[] }): string =>
      result.content.filter(block => block.type === 'text').map(block => block.text).join('')
    try {
      const searchTool = sec.ctx.tools.get('security_ref_search')
      const readTool = sec.ctx.tools.get('security_ref_read')
      expect(searchTool).toBeDefined()
      expect(readTool).toBeDefined()
      expect(searchTool!.isConcurrencySafe?.({})).toBe(true)
      expect(readTool!.isConcurrencySafe?.({ topic: 'Clickjacking' })).toBe(true)
      expect(searchTool!.presentCall?.({ query: 'SSRF' })).toMatchObject({ kind: 'search', rawInput: 'SSRF' })
      expect(searchTool!.presentCall?.({})).toMatchObject({ kind: 'search', rawInput: '*' })
      expect(readTool!.presentCall?.({ topic: 'Clickjacking' })).toMatchObject({ kind: 'read', rawInput: 'Clickjacking' })

      const listed = await call('security_ref_search', { limit: 3 })
      expect(listed.isError).toBe(false)
      expect(renderedText(listed)).toContain('Showing 3 of 24 defensive security topics')

      const searched = await call('security_ref_search', { query: 'CSRF' })
      expect(searched.isError).toBe(false)
      expect(renderedText(searched)).toContain('Matched')
      expect(renderedText(searched)).toContain('Cross-Site Request Forgery')

      const empty = await call('security_ref_search', { query: 'no-such-vulnerability-xyz' })
      expect(empty.isError).toBe(false)
      expect(renderedText(empty)).toContain('No security reference topic matches')

      const readOk = await call('security_ref_read', { topic: 'Cross-Site Request Forgery' })
      expect(readOk.isError).toBe(false)
      expect(renderedText(readOk)).toContain('PayloadsAllTheThings')
      expect(renderedText(readOk)).toContain('MIT License')
      expect(renderedText(readOk)).toContain('Remediation (ZH):')
      expect(renderedText(readOk)).toContain('Verification (EN):')

      const readMiss = await call('security_ref_read', { topic: 'jwt' })
      expect(readMiss.isError).toBe(true)
      expect(renderedText(readMiss)).toContain('Closest topics:')
      expect(renderedText(readMiss)).toContain('JSON Web Token')

      const readNoHint = await call('security_ref_read', { topic: 'zzzz-unrelated-999' })
      expect(readNoHint.isError).toBe(true)
      expect(renderedText(readNoHint)).not.toContain('Closest topics:')

      await sec.fiber.dispose()
      expect(sec.ctx.tools.get('security_ref_search')).toBeUndefined()
      expect(sec.ctx.tools.get('security_ref_read')).toBeUndefined()
    } finally {
      await sec.ctx.fiber.dispose()
    }

    // Reverse, writing, and securityReferences: false do not mount the tools.
    for (const cfg of [
      { packs: ['reverse'] as ('reverse')[] },
      { packs: ['writing'] as ('writing')[] },
      { packs: ['security'] as ('security')[], securityReferences: false },
    ]) {
      const other = await mountWithTools(cfg)
      try {
        expect(other.ctx.tools.get('security_ref_search')).toBeUndefined()
        expect(other.ctx.tools.get('security_ref_read')).toBeUndefined()
      } finally {
        await other.ctx.fiber.dispose()
      }
    }
  })

  it('fails loud on relative referencesPath or out-of-range referencesMaxResults and applies defaults directly', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SkillRegistry)
      expect(() => {
        SkillPlaybooks.apply(ctx, { packs: ['security'], referencesPath: 'relative/path.json' })
      }).toThrow(/absolute file path/u)
      expect(() => {
        SkillPlaybooks.apply(ctx, { packs: ['security'], referencesMaxResults: 0 })
      }).toThrow(/between 1 and 24/u)
      expect(() => {
        SkillPlaybooks.apply(ctx, { packs: ['security'], referencesMaxResults: 25 })
      }).toThrow(/between 1 and 24/u)
      SkillPlaybooks.apply(ctx, { packs: ['security'] })
      expect((await ctx.skills.list()).length).toBeGreaterThan(0)
    } finally {
      await ctx.fiber.dispose()
    }
  })
})
