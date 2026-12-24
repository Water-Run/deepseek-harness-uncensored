import manifest from '../product.json' with { type: 'json' }
import library from '../packages/client/ui-agent-preset/src/client/security-references.json' with { type: 'json' }
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  assertClientBuildEnvironment,
  clientBuildEnvironmentDefines,
  clientBuildProcessEnvironment,
  clientBuildValueDefines,
  officialClientBuildEnvironment,
  readClientBuildRecord,
  repositoryClientBuildEnvironment,
  repositoryCommitHash,
  repositoryGitDirty,
  repositoryVersion,
  resolveClientBuildEnvironment,
  writeClientBuildRecord,
} from './client-build-environment.ts'
import { clientBundle } from '../packages/client/tsdown.client.ts'

const PROBE_NAME = 'DSH_CLIENT_BUILD_TEST'
const COMMIT_HASH = '0123456789abcdef0123456789abcdef01234567'
const PROBE_KEY = `process.env.${PROBE_NAME}`
const originalProbe = process.env[PROBE_NAME]
const roots: string[] = []

afterEach(() => {
  if (originalProbe === undefined) Reflect.deleteProperty(process.env, PROBE_NAME)
  else process.env[PROBE_NAME] = originalProbe
  vi.resetModules()
  for (const fixtureRoot of roots.splice(0)) rmSync(fixtureRoot, { recursive: true, force: true })
})

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function buildFixture(environment: Record<string, string>): string {
  const fixtureRoot = mkdtempSync(join(tmpdir(), 'dsh-client-build-'))
  roots.push(fixtureRoot)
  write(join(fixtureRoot, 'apps/web/dist/index.html'), '<main></main>')
  write(join(fixtureRoot, 'packages/client/example/lib/client.js'), 'module.exports = {}\n')
  writeClientBuildRecord(fixtureRoot, environment)
  return fixtureRoot
}

function git(root: string, args: readonly string[]): string {
  return execFileSync('git', [...args], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

function repositoryFixture(version = '1.2.3-rc.4'): string {
  const fixtureRoot = mkdtempSync(join(tmpdir(), 'dsh-client-build-repository-'))
  roots.push(fixtureRoot)
  write(join(fixtureRoot, 'package.json'), `${JSON.stringify({ version })}\n`)
  write(join(fixtureRoot, 'tracked.txt'), 'committed\n')
  git(fixtureRoot, ['init'])
  git(fixtureRoot, ['config', 'user.name', 'DSH test'])
  git(fixtureRoot, ['config', 'user.email', 'dsh-test@example.invalid'])
  git(fixtureRoot, ['config', 'commit.gpgsign', 'false'])
  git(fixtureRoot, ['add', 'package.json', 'tracked.txt'])
  git(fixtureRoot, ['commit', '-m', 'fixture'])
  return fixtureRoot
}

describe('client build environment', () => {
  it.each([undefined, '1.2.3'])('embeds account bundle metadata with supplied version %s', async (suppliedVersion) => {
    const versionKey = 'process.env.DSH_CLIENT_VERSION'
    try {
      vi.stubEnv('DSH_CLIENT_VERSION', suppliedVersion)
      // Tsdown loads the package config after its build environment is set.
      const { default: accountBundle } = await import('../packages/client/ui-settings-account/tsdown.config.ts')
      const version = JSON.stringify(suppliedVersion ?? repositoryVersion(resolve(import.meta.dirname, '..')))
      expect(accountBundle({}).map(config => config.define?.[versionKey])).toEqual([version, version])
    } finally { vi.unstubAllEnvs() }
  })

  it('records the pinned REA source and rejects a metadata/package version mismatch', () => {
    const root = repositoryFixture()
    const rea = { version: '6.8.0', commit: COMMIT_HASH, commitTime: '2026-10-25T08:35:15Z', repository: 'https://github.com/morluto/rea' }
    const product = { version: '0.1.0', upstreamVersion: '1.2.3', upstreamCommit: COMMIT_HASH, rea, purge: manifest.purge }
    write(join(root, 'product.json'), JSON.stringify(product))
    write(join(root, 'apps/desktop/package.json'), JSON.stringify({ version: '0.1.0' }))
    write(join(root, 'apps/cli/package.json'), JSON.stringify({ dshProductVersion: '0.1.0' }))
    write(join(root, 'packages/mcp/rea/package.json'), JSON.stringify({ dependencies: { 'rea-agents': '6.8.0' } }))
    const environment = officialClientBuildEnvironment(root)
    const sourceCommit = git(root, ['rev-parse', 'HEAD'])
    expect(environment).toMatchObject({ DSH_CLIENT_SOURCE_COMMIT: sourceCommit, DSH_CLIENT_COMMIT_HASH: sourceCommit.slice(0, 7) })
    expect(environment).toMatchObject({ DSH_CLIENT_UPSTREAM_COMMIT: COMMIT_HASH, DSH_CLIENT_REA_VERSION: '6.8.0', DSH_CLIENT_REA_COMMIT: COMMIT_HASH,
      DSH_CLIENT_REA_DATE: rea.commitTime, DSH_CLIENT_REA_REPOSITORY: rea.repository })
    expect(resolveClientBuildEnvironment(environment, 'local')).toMatchObject({ DSH_CLIENT_UPSTREAM_COMMIT: COMMIT_HASH,
      DSH_CLIENT_SOURCE_COMMIT: sourceCommit, DSH_CLIENT_REA_VERSION: '6.8.0', DSH_CLIENT_REA_COMMIT: COMMIT_HASH })
    write(join(root, 'packages/mcp/rea/package.json'), JSON.stringify({ dependencies: { 'rea-agents': '6.7.0' } }))
    expect(() => officialClientBuildEnvironment(root)).toThrow('dependency must match product.json')
    write(join(root, 'product.json'), JSON.stringify({ ...product, rea: { ...rea, commit: 'invalid' } }))
    expect(() => officialClientBuildEnvironment(root)).toThrow('full commit')
  })
  it('publishes the recorded Community release and rejects inconsistent archive metadata', () => {
    const root = repositoryFixture()
    const { purge } = manifest
    const product = { version: '0.1.0', upstreamVersion: '1.2.3', purge }
    write(join(root, 'apps/desktop/package.json'), JSON.stringify({ version: product.version }))
    write(join(root, 'apps/cli/package.json'), JSON.stringify({ dshProductVersion: product.version }))
    write(join(root, 'product.json'), JSON.stringify(product))
    expect(officialClientBuildEnvironment(root)).toMatchObject({
      DSH_CLIENT_PURGE_VERSION: purge.version, DSH_CLIENT_PURGE_COMMIT: purge.commit,
      DSH_CLIENT_PURGE_DATE: purge.commitTime, DSH_CLIENT_PURGE_REPO: purge.repository,
    })
    for (const patch of [
      { tag: 'v0.0.0' }, { commit: 'bad' }, { commitTime: 'unknown' },
      { artifact: { ...purge.artifact, name: 'different.tgz' } }, { artifact: { ...purge.artifact, sha256: 'truncated' } },
    ]) {
      write(join(root, 'product.json'), JSON.stringify({ ...product, purge: { ...purge, ...patch } }))
      expect(() => officialClientBuildEnvironment(root)).toThrow('purge')
    }
  })
  it('derives the About count from verified Security guide text and rejects inconsistent entries', () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-defense-library-'))
    roots.push(root)
    const environment = { DSH_CLIENT_COMMIT_HASH: COMMIT_HASH }
    write(join(root, 'package.json'), JSON.stringify({ version: '1.2.3' }))
    const asset = join(root, 'packages/client/ui-agent-preset/src/client/security-references.json')
    const pin = manifest.payloads
    const product = { version: '0.1.0', upstreamVersion: '1.2.3' }
    write(join(root, 'apps/desktop/package.json'), JSON.stringify({ version: product.version }))
    write(join(root, 'apps/cli/package.json'), JSON.stringify({ dshProductVersion: product.version }))
    const stage = (data: object, change: Partial<typeof pin> = {}) => {
      const text = JSON.stringify(data)
      const sha256 = createHash('sha256').update(text).digest('hex')
      write(asset, text)
      write(join(root, 'product.json'), JSON.stringify({ ...product, payloads: { ...pin, sha256, ...change } }))
    }
    const first = library.entries[0]!
    stage({ ...library, entries: [first] })
    expect(officialClientBuildEnvironment(root, environment)).toMatchObject({
      DSH_CLIENT_DEFENSE_COUNT: '1', DSH_CLIENT_DEFENSE_COMMIT: library.revision,
      DSH_CLIENT_DEFENSE_TOPICS: String(pin.topicsArticles),
      DSH_CLIENT_DEFENSE_METHODOLOGY: String(pin.methodologyNotes),
      DSH_CLIENT_DEFENSE_GUIDES: String(pin.guideDocuments),
    })
    write(asset, '{}')
    expect(() => officialClientBuildEnvironment(root, environment)).toThrow('digest')
    stage(library, { edition: 'unreviewed' })
    expect(() => officialClientBuildEnvironment(root, environment)).toThrow('defensive excerpts')
    for (const change of [
      { entries: [] }, { revision: 'invalid' }, { license: '' }, { entries: [first, first] },
      { entries: [{ ...first, line: 0 }] }, { entries: [{ ...first, excerpt: '' }] },
      { entries: [{ ...first, zh: { ...first.zh, verify: '' } }] },
    ]) {
      stage({ ...library, ...change })
      expect(() => officialClientBuildEnvironment(root, environment)).toThrow('PayloadsAllTheThings')
    }
    expect(officialClientBuildEnvironment(resolve(import.meta.dirname, '..'), environment)).toMatchObject({
      DSH_CLIENT_DEFENSE_COUNT: String(library.entries.length), DSH_CLIENT_DEFENSE_COMMIT: library.revision,
    })
  })
  it('publishes the desktop Kuna version only when the runtime lock and notices agree', () => {
    const root = repositoryFixture()
    const kuna = manifest.kuna
    const product = { version: '0.1.0', upstreamVersion: '1.2.3', kuna }
    write(join(root, 'apps/desktop/package.json'), JSON.stringify({ version: product.version }))
    write(join(root, 'apps/cli/package.json'), JSON.stringify({ dshProductVersion: product.version }))
    write(join(root, 'scripts/primary-runtime/lock.json'), JSON.stringify({ kunaVersion: kuna.version }))
    write(join(root, 'product.json'), JSON.stringify(product))
    expect(officialClientBuildEnvironment(root)).toMatchObject({
      DSH_CLIENT_KUNA_VERSION: kuna.version, DSH_CLIENT_KUNA_LICENSE: kuna.license, DSH_CLIENT_KUNA_REPOSITORY: kuna.repository,
    })
    for (const patch of [{ version: 'different' }, { version: ' ' }, { license: 'MIT' }, { repository: 'https://example.org' }]) {
      write(join(root, 'product.json'), JSON.stringify({ ...product, kuna: { ...kuna, ...patch } }))
      expect(() => officialClientBuildEnvironment(root)).toThrow('Kuna')
    }
  })
  it('publishes Seep reference-text counts and rejects an incomplete record', () => {
    const root = repositoryFixture()
    const seep = {
      repository: 'https://github.com/angusdevgo/Seep-Reverse-Lab', commit: COMMIT_HASH,
      commitTime: '2026-12-07T12:46:19.000Z', knowledgeBaseArticles: 294, softseepNotes: 10, exeReverseReferences: 41,
    }
    write(join(root, 'product.json'), JSON.stringify({ version: '0.1.0', upstreamVersion: '1.2.3', seep }))
    write(join(root, 'apps/desktop/package.json'), JSON.stringify({ version: '0.1.0' }))
    write(join(root, 'apps/cli/package.json'), JSON.stringify({ dshProductVersion: '0.1.0' }))
    expect(officialClientBuildEnvironment(root)).toMatchObject({
      DSH_CLIENT_SEEP_COMMIT: COMMIT_HASH, DSH_CLIENT_SEEP_DATE: seep.commitTime,
      DSH_CLIENT_SEEP_REPOSITORY: seep.repository, DSH_CLIENT_SEEP_ARTICLES: '294',
      DSH_CLIENT_SEEP_NOTES: '10', DSH_CLIENT_SEEP_REFERENCES: '41',
    })
    write(join(root, 'product.json'), JSON.stringify({ version: '0.1.0', upstreamVersion: '1.2.3', seep: { ...seep, knowledgeBaseArticles: -1 } }))
    expect(() => officialClientBuildEnvironment(root)).toThrow('article counts')
  })
  it('preserves a supplied fork build timestamp and rejects invalid values', () => {
    const root = repositoryFixture()
    write(join(root, 'product.json'), JSON.stringify({ version: '0.1.0', upstreamVersion: '1.2.3-rc.4',
      purge: manifest.purge }))
    write(join(root, 'apps/desktop/package.json'), JSON.stringify({ version: '0.1.0' }))
    write(join(root, 'apps/cli/package.json'), JSON.stringify({ dshProductVersion: '0.1.0' }))
    const time = '2026-10-24T00:00:00.000Z'
    expect(officialClientBuildEnvironment(root, { DSH_CLIENT_BUILD_TIME: time }).DSH_CLIENT_BUILD_TIME).toBe(time)
    expect(() => officialClientBuildEnvironment(root, { DSH_CLIENT_BUILD_TIME: 'invalid' })).toThrow('ISO UTC')
  })
  it('requires an exact public environment for a named artifact profile', () => {
    const expected = {
      DSH_CLIENT_BUILD_PROFILE: 'official',
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_TITLE: 'DeepSeek Harness Uncensored',
      DSH_CLIENT_VERSION: '1.2.3',
    } as const

    expect(() => { assertClientBuildEnvironment({ PATH: '/bin', ...expected }, expected) }).not.toThrow()
    expect(() => { assertClientBuildEnvironment({}, expected) }).toThrow(/DSH_CLIENT_TITLE/)
    expect(() => { assertClientBuildEnvironment({ DSH_CLIENT_TITLE: 'Other' }, expected) }).toThrow(/DSH_CLIENT_TITLE/)
    expect(() => {
      assertClientBuildEnvironment({ ...expected, DSH_CLIENT_UNDECLARED: 'value' }, expected)
    }).toThrow(/DSH_CLIENT_UNDECLARED/)
  })

  it('inherits public values by default and isolates an explicit official profile', () => {
    const parent = {
      PATH: '/bin',
      DSH_BUILD_CLIENT_PROFILE: 'official',
      DSH_CLIENT_BUILD_PROFILE: 'local',
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_GIT_DIRTY: 'true',
      DSH_CLIENT_TITLE: 'Local title',
      DSH_CLIENT_VERSION: '1.2.3',
      DSH_CLIENT_EXTRA: 'local-extra',
    }

    expect(resolveClientBuildEnvironment({ DSH_CLIENT_TITLE: 'Local title' })).toEqual({
      DSH_CLIENT_TITLE: 'Local title',
    })
    expect(resolveClientBuildEnvironment(parent)).toEqual({
      DSH_CLIENT_BUILD_PROFILE: 'official',
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_TITLE: 'DeepSeek Harness Uncensored',
      DSH_CLIENT_VERSION: '1.2.3',
    })
    expect(() => {
      resolveClientBuildEnvironment({ DSH_BUILD_CLIENT_PROFILE: 'official' })
    }).toThrow(/DSH_CLIENT_COMMIT_HASH/)
    expect(() => {
      resolveClientBuildEnvironment({
        DSH_BUILD_CLIENT_PROFILE: 'official',
        DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      })
    }).toThrow(/DSH_CLIENT_VERSION/)
    expect(() => { resolveClientBuildEnvironment({}, 'unknown') }).toThrow(/unknown client build profile/)
    expect(clientBuildProcessEnvironment(parent, {
      DSH_CLIENT_BUILD_PROFILE: 'official',
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_TITLE: 'DeepSeek Harness Uncensored',
      DSH_CLIENT_VERSION: '1.2.3',
    })).toEqual({
      PATH: '/bin',
      DSH_CLIENT_BUILD_PROFILE: 'official',
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_TITLE: 'DeepSeek Harness Uncensored',
      DSH_CLIENT_VERSION: '1.2.3',
    })
    expect(repositoryCommitHash('/unused', { DSH_CLIENT_COMMIT_HASH: COMMIT_HASH })).toBe(COMMIT_HASH.slice(0, 7))
  })

  it.each([undefined, 'true', 'false'])('isolates local branding while retaining repository metadata (dirty=%s)', (dirty) => {
    const parent = {
      DSH_BUILD_CLIENT_PROFILE: 'official',
      DSH_CLIENT_BUILD_PROFILE: 'official',
      DSH_CLIENT_TITLE: 'DeepSeek Harness Uncensored',
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_VERSION: '1.2.3',
      DSH_CLIENT_GIT_DIRTY: dirty,
      DSH_CLIENT_EXTRA: 'inherited',
    }
    const local = resolveClientBuildEnvironment(parent, 'local')
    expect(local).toEqual({
      DSH_CLIENT_BUILD_PROFILE: 'local',
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_VERSION: '1.2.3',
      ...(dirty === 'true' ? { DSH_CLIENT_GIT_DIRTY: 'true' } : {}),
    })
    expect(clientBuildProcessEnvironment(parent, local)).toEqual(local)
    expect(resolveClientBuildEnvironment({ ...parent, DSH_BUILD_CLIENT_PROFILE: 'local' })).toEqual(local)
    expect(resolveClientBuildEnvironment({ ...parent, ...local }, 'official')).toEqual({
      DSH_CLIENT_BUILD_PROFILE: 'official',
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_TITLE: 'DeepSeek Harness Uncensored',
      DSH_CLIENT_VERSION: '1.2.3',
    })
  })

  it('requires source metadata for an explicit local build', () => {
    expect(() => { resolveClientBuildEnvironment({}, 'local') }).toThrow(/DSH_CLIENT_COMMIT_HASH/)
    expect(() => {
      resolveClientBuildEnvironment({ DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7) }, 'local')
    }).toThrow(/DSH_CLIENT_VERSION/)
  })

  it('owns repository version, commit, and dirty metadata for complete builds', () => {
    const fixtureRoot = repositoryFixture()
    const commit = git(fixtureRoot, ['rev-parse', '--short=7', 'HEAD'])

    expect(repositoryVersion(fixtureRoot)).toBe('1.2.3-rc.4')
    expect(repositoryGitDirty(fixtureRoot)).toBe(false)
    expect(repositoryClientBuildEnvironment(fixtureRoot, {
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH,
      DSH_CLIENT_EXTRA: 'preserved',
      DSH_CLIENT_GIT_DIRTY: 'true',
      DSH_CLIENT_VERSION: 'spoofed',
    })).toEqual({
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_EXTRA: 'preserved',
      DSH_CLIENT_VERSION: '1.2.3-rc.4',
    })
    expect(officialClientBuildEnvironment(fixtureRoot)).toEqual({
      DSH_CLIENT_BUILD_PROFILE: 'official',
      DSH_CLIENT_COMMIT_HASH: commit,
      DSH_CLIENT_TITLE: 'DeepSeek Harness Uncensored',
      DSH_CLIENT_VERSION: '1.2.3-rc.4',
    })

    write(join(fixtureRoot, '.gitignore'), 'ignored.txt\n')
    git(fixtureRoot, ['add', '.gitignore'])
    git(fixtureRoot, ['commit', '-m', 'ignore fixture'])
    write(join(fixtureRoot, 'ignored.txt'), 'ignored\n')
    expect(repositoryGitDirty(fixtureRoot)).toBe(false)
    rmSync(join(fixtureRoot, 'ignored.txt'))

    write(join(fixtureRoot, 'tracked.txt'), 'unstaged\n')
    expect(repositoryGitDirty(fixtureRoot)).toBe(true)
    write(join(fixtureRoot, 'tracked.txt'), 'committed\n')
    expect(repositoryGitDirty(fixtureRoot)).toBe(false)

    write(join(fixtureRoot, 'tracked.txt'), 'staged\n')
    git(fixtureRoot, ['add', 'tracked.txt'])
    expect(repositoryGitDirty(fixtureRoot)).toBe(true)
    git(fixtureRoot, ['commit', '-m', 'staged fixture'])
    expect(repositoryGitDirty(fixtureRoot)).toBe(false)

    write(join(fixtureRoot, 'untracked.txt'), 'untracked\n')
    expect(repositoryGitDirty(fixtureRoot)).toBe(true)
    expect(repositoryClientBuildEnvironment(fixtureRoot, {
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH,
    })).toEqual({
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_GIT_DIRTY: 'true',
      DSH_CLIENT_VERSION: '1.2.3-rc.4',
    })

    rmSync(join(fixtureRoot, 'untracked.txt'))
    const submoduleSource = repositoryFixture('9.8.7')
    git(fixtureRoot, ['-c', 'protocol.file.allow=always', 'submodule', 'add', submoduleSource, 'submodule'])
    git(fixtureRoot, ['commit', '-am', 'submodule fixture'])
    expect(repositoryGitDirty(fixtureRoot)).toBe(false)
    write(join(fixtureRoot, 'submodule/tracked.txt'), 'modified submodule\n')
    expect(repositoryGitDirty(fixtureRoot)).toBe(true)
  }, 30000)

  it('omits dirty metadata when repository metadata is unavailable', () => {
    const fixtureRoot = mkdtempSync(join(tmpdir(), 'dsh-client-build-no-git-'))
    roots.push(fixtureRoot)
    write(join(fixtureRoot, 'package.json'), '{"version":"2.0.0"}\n')

    expect(repositoryGitDirty(fixtureRoot)).toBeUndefined()
    expect(repositoryClientBuildEnvironment(fixtureRoot, {
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH,
      DSH_CLIENT_GIT_DIRTY: 'true',
    })).toEqual({
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_VERSION: '2.0.0',
    })
  })

  it('defines only public client values over a non-enumerable fallback', () => {
    const environment = {
      PATH: '/bin',
      DSH_TEST_API_KEY: 'secret',
      DSH_CLIENT_VARIANT: 'quoted "value"',
      DSH_CLIENT_EMPTY: '',
      DSH_CLIENT_UNSET: undefined,
    }
    const values = {
      'process.env.DSH_CLIENT_EMPTY': '""',
      'process.env.DSH_CLIENT_VARIANT': '"quoted \\"value\\""',
    }
    expect(clientBuildEnvironmentDefines(environment)).toEqual({ 'process.env': '{}', ...values })
    // Node faces keep their runtime `process.env` and fix only the public values.
    expect(clientBuildValueDefines(environment)).toEqual(values)
  })

  it('feeds the same build-process value to dynamic tsdown bundles, their Node faces, and the Vite shell', async () => {
    process.env[PROBE_NAME] = 'shared-value'

    const configs = clientBundle(join(import.meta.dirname, '../packages/client/ui-sidebar'), [
      'lib/types/index.js',
    ])({ env: { DSH_BUILD_FACE: 'client' } })
    if (!Array.isArray(configs)) throw new TypeError('client bundle config must be an array')
    const dynamic = configs.find(config => config.name === '@deepseek-ai/dsh-client-ui-sidebar/client')
    expect(dynamic?.define).toMatchObject({
      'process.env': '{}',
      [PROBE_KEY]: '"shared-value"',
    })
    const node = configs.find(config => config.name === '@deepseek-ai/dsh-client-ui-sidebar')
    expect(node?.define).toMatchObject({ [PROBE_KEY]: '"shared-value"' })
    expect(node?.define).not.toHaveProperty(['process.env'])

    const viteConfigPath = '../apps/web/vite.config.ts'
    const viteModule: unknown = await import(viteConfigPath)
    if (typeof viteModule !== 'object' || viteModule === null) {
      throw new TypeError('web Vite config module must be an object')
    }
    const viteConfig: unknown = Reflect.get(viteModule, 'default')
    if (typeof viteConfig === 'function') throw new TypeError('web Vite config must be an object')
    if (typeof viteConfig !== 'object' || viteConfig === null) {
      throw new TypeError('web Vite config must be an object')
    }
    expect(Reflect.get(viteConfig, 'define')).toMatchObject({
      'process.env': '{}',
      [PROBE_KEY]: '"shared-value"',
    })
  })

  it('binds the recorded environment to a complete set of client artifacts', () => {
    const officialEnvironment = {
      DSH_CLIENT_BUILD_PROFILE: 'official',
      DSH_CLIENT_COMMIT_HASH: COMMIT_HASH.slice(0, 7),
      DSH_CLIENT_TITLE: 'DeepSeek Harness Uncensored',
      DSH_CLIENT_VERSION: '1.2.3',
    }
    const official = buildFixture(officialEnvironment)
    const defaultBuild = buildFixture({})

    expect(readClientBuildRecord(official, officialEnvironment).environment).toEqual(officialEnvironment)
    expect(() => { readClientBuildRecord(defaultBuild, officialEnvironment) }).toThrow(/DSH_CLIENT_/)
    expect(() => { readClientBuildRecord(join(defaultBuild, 'missing')) }).toThrow(/record.*missing/)

    write(join(official, 'apps/web/dist/index.html'), '<main>changed</main>')
    expect(() => { readClientBuildRecord(official) }).toThrow(/artifacts differ/)

    const chunked = buildFixture(officialEnvironment)
    write(join(chunked, 'packages/client/example/lib/client.pdf.js'), 'module.exports = {}\n')
    expect(() => { readClientBuildRecord(chunked) }).toThrow(/artifacts differ/)

    const dual = buildFixture(officialEnvironment)
    write(join(dual, 'packages/client/example/lib/client.node.js'), 'export const node = true\n')
    write(join(dual, 'packages/client/example/lib/client.node.helper.js'), 'export const helper = true\n')
    expect(() => { readClientBuildRecord(dual) }).not.toThrow()
    write(join(dual, 'packages/client/example/lib/client.browser.js'), 'module.exports = { browser: true }\n')
    expect(() => { readClientBuildRecord(dual) }).toThrow(/artifacts differ/)
  })

})
