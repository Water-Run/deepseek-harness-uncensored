import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { devNull, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it, onTestFinished } from 'vitest'

const upstreamFiles = [
  'LICENSE',
  'Tool/mcp/Tool/reverselab/LICENSE',
  'Tool/skill/exe-reverse/LICENSE',
  'Tool/mcp/Tool/reverselab/kb/example.md',
  'Tool/skill/softseep/references/example.md',
  'Tool/skill/exe-reverse/references/example.md',
  'Tool/skill/exe-reverse/references/nested/example.md',
]

function fixture(omit?: string) {
  const root = mkdtempSync(join(tmpdir(), 'seep-sync-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  const source = join(root, 'upstream')
  const pkg = join(root, 'packages', 'skill', 'seep-knowledge')
  const script = join(root, 'scripts', 'sync-seep-knowledge.mjs')
  for (const directory of [source, pkg, dirname(script)]) mkdirSync(directory, { recursive: true })
  copyFileSync(join(import.meta.dirname, 'sync-seep-knowledge.mjs'), script)
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('GIT_'))),
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : devNull, GIT_CONFIG_NOSYSTEM: '1',
  }
  const git = (...args: string[]) => execFileSync('git', [
    '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false',
    '-c', 'core.autocrlf=false', '-c', `core.hooksPath=${join(root, 'no-hooks')}`, ...args,
  ], { cwd: source, env, encoding: 'utf8' }).trim()
  git('init', '--quiet', '--template=', '-b', 'main')
  for (const path of upstreamFiles.filter(file => file !== omit)) {
    mkdirSync(dirname(join(source, path)), { recursive: true })
    writeFileSync(join(source, path), 'committed fixture\n')
  }
  git('add', '.')
  git('commit', '--quiet', '-m', 'fixture')
  git('tag', 'pinned')
  const sync = (...args: string[]) => spawnSync(process.execPath,
    [script, '--ref', 'pinned', '--sources', source, ...args], { env, encoding: 'utf8', timeout: 30_000 })
  return { root, pkg, source, script, git, sync }
}

it('pins the requested local commit and reads only its blobs', () => {
  const { source, pkg, git, sync } = fixture()
  const example = join(source, upstreamFiles[3]!)
  writeFileSync(example, 'newer commit\n')
  git('commit', '--quiet', '-am', 'newer')
  writeFileSync(example, 'uncommitted\n')
  writeFileSync(join(dirname(example), 'extra.md'), 'untracked\n')
  const result = sync()
  expect(result.status, result.stderr).toBe(0)
  const lock = JSON.parse(readFileSync(join(pkg, 'seep-knowledge.lock.json'), 'utf8')) as { commit: string }
  expect(lock.commit).toBe(git('rev-parse', 'pinned'))
  expect(readFileSync(join(pkg, 'assets/kb/example.md'), 'utf8')).toBe('committed fixture\n')
  expect(readFileSync(join(pkg, 'assets/exe-reverse/nested/example.md'), 'utf8')).toBe('committed fixture\n')
  expect(existsSync(join(pkg, 'assets/kb/extra.md'))).toBe(false)
}, 30_000)

it.each([upstreamFiles[1]!, upstreamFiles[4]!])('rejects missing upstream input %s before writing', (omit) => {
  const { pkg, sync } = fixture(omit)
  const lock = join(pkg, 'seep-knowledge.lock.json')
  writeFileSync(lock, 'existing lock')
  const result = sync()
  expect(result.status).toBe(1)
  expect(result.stderr).toMatch(/missing upstream license|empty upstream corpus/u)
  expect(existsSync(join(pkg, 'assets'))).toBe(false)
  expect(readFileSync(lock, 'utf8')).toBe('existing lock')
}, 30_000)

it('rejects a linked output directory before replacing any file', () => {
  const { root, pkg, sync } = fixture()
  const outside = join(root, 'outside')
  mkdirSync(outside)
  mkdirSync(join(pkg, 'assets'))
  symlinkSync(outside, join(pkg, 'assets', 'softseep'), process.platform === 'win32' ? 'junction' : 'dir')
  const result = sync()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('linked directory')
  expect(existsSync(join(outside, 'example.md'))).toBe(false)
  expect(existsSync(join(pkg, 'assets', 'licenses'))).toBe(false)
}, 30_000)

it('rejects a Git symlink entry regardless of how the checkout represents it', () => {
  const { git, pkg, sync } = fixture()
  const article = upstreamFiles[3]!
  const blob = git('rev-parse', 'HEAD:' + article)
  git('update-index', '--cacheinfo', '120000', blob, article)
  git('commit', '--quiet', '-m', 'linked article')
  const result = sync('--ref', 'HEAD')
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('expected a regular source file')
  expect(existsSync(join(pkg, 'assets'))).toBe(false)
}, 30_000)

it.each([true, false])('rejects an incomplete or linked remote tree before fetching file bytes (truncated=%s)', (truncated) => {
  const { root, script, pkg } = fixture()
  const preload = join(root, 'metadata.mjs')
  const commit = { sha: 'a'.repeat(40), commit: { committer: { date: '2026-12-10T00:00:00Z' } } }
  const listing = { truncated, tree: [{ path: upstreamFiles[3], type: 'blob', mode: '120000' }] }
  writeFileSync(preload, [
    'globalThis.fetch = async url => {',
    `  if (url.includes('/commits/')) return Response.json(${JSON.stringify(commit)});`,
    `  if (url.includes('/git/trees/')) return Response.json(${JSON.stringify(listing)});`,
    "  throw new Error('unexpected file download');",
    '}',
  ].join('\n'))
  const result = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, script, '--ref', 'main'], { encoding: 'utf8', timeout: 30_000 })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain(truncated ? 'incomplete upstream tree' : 'expected a regular source file')
  expect(existsSync(join(pkg, 'assets'))).toBe(false)
}, 30_000)

it('rejects an update combined with the read-only check', () => {
  const { pkg, sync } = fixture()
  const result = sync('--check')
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('select either --ref or --check')
  expect(existsSync(join(pkg, 'seep-knowledge.lock.json'))).toBe(false)
}, 30_000)
