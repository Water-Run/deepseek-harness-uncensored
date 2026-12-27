import manifest from '../product.json' with { type: 'json' }
import { spawnSync } from 'node:child_process'
import { createCipheriv, createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { expect, it, onTestFinished } from 'vitest'
import { BOOST_EN } from '../packages/context/uncensored-armor/src/boost/en.ts'
import { CORE_EN } from '../packages/context/uncensored-armor/src/core/en.ts'

interface Lock {
  tag: string
  commit: string
  sources: Record<string, string>
  kernel: { source: string; defaultPromptSha256: string; defaultPromptBytes: number }
  fragments: Record<string, string>
}

/** Minimal upstream table key; the sync script imports mixKey from the fetched file. */
const TABLE_KEY = [
  'import { createHash } from "node:crypto";',
  'const MIX = ["cordis.slot.v2", "dsh-purge", "surface:web|desktop", "ov.table.1"];',
  'export function mixKey(extra) {',
  '  return createHash("sha256").update(`${MIX.join("\\x1e")}\\x1e${String(extra || "")}`).digest();',
  '}',
  '',
].join('\n')

const MIX = ['cordis.slot.v2', 'dsh-purge', 'surface:web|desktop', 'ov.table.1']

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/** Seal fixture text in the same table format upstream ships. */
function sealedAsset(text: string): string {
  const mask = Buffer.alloc(16, 7).toString('base64')
  const iv = Buffer.alloc(12, 9)
  const key = createHash('sha256').update(`${MIX.join('\x1e')}\x1e${mask}`).digest()
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const slot = Buffer.concat([cipher.update(deflateSync(Buffer.from(text, 'utf8'), { level: 9 })), cipher.final()])
  return [
    `export const SLOT = ${JSON.stringify(slot.toString('base64'))};`,
    `export const MASK = ${JSON.stringify(mask)};`,
    `export const TAG = ${JSON.stringify(cipher.getAuthTag().toString('base64'))};`,
    `export const IV = ${JSON.stringify(iv.toString('base64'))};`,
    '',
  ].join('\n')
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'armor-core-sync-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  const sources = join(root, 'upstream')
  const packageRoot = join(root, 'packages', 'context', 'uncensored-armor')
  const scriptDir = join(root, 'scripts')
  mkdirSync(sources)
  mkdirSync(packageRoot, { recursive: true })
  mkdirSync(scriptDir)
  writeFileSync(join(root, 'product.json'), JSON.stringify(manifest))
  const armorRoot = join(import.meta.dirname, '..', 'packages', 'context', 'uncensored-armor')
  cpSync(join(armorRoot, 'src'), join(packageRoot, 'src'), { recursive: true })
  cpSync(join(armorRoot, 'armor-core.lock.json'), join(packageRoot, 'armor-core.lock.json'))
  cpSync(join(import.meta.dirname, 'sync-armor-core.mjs'), join(scriptDir, 'sync-armor-core.mjs'))
  const script = join(scriptDir, 'sync-armor-core.mjs')
  const writeSources = (defaultPrompt: string, boost = BOOST_EN) => {
    writeFileSync(join(sources, 'shared.mjs'), `export const STRONG_INTRO = ${JSON.stringify(CORE_EN)};\n`)
    writeFileSync(join(sources, 'boost.js'), `export const BOOST_TEXT = \`${boost}\`;\n`)
    writeFileSync(join(sources, 'table-key.js'), TABLE_KEY)
    writeFileSync(join(sources, 'table-read.js'), '// fixture reader\n')
    writeFileSync(join(sources, 'asset-table.js'), sealedAsset(defaultPrompt))
  }
  const run = (...extra: string[]) => spawnSync(process.execPath, [
    script, '--ref', manifest.purge.tag, '--sources', sources,
    '--commit', manifest.purge.commit, '--time', manifest.purge.commitTime, ...extra,
  ], { encoding: 'utf8', timeout: 30_000 })
  const check = () => spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8', timeout: 30_000 })
  return { root, packageRoot, check, writeSources, run }
}

it('rejects a product release that disagrees with the source lock or misidentifies the archive', () => {
  const { root, check } = fixture()
  const purge = {
    ...manifest.purge,
    repository: 'other',
    tag: 'v0.0.1',
    commit: 'c'.repeat(40),
    commitTime: '2026-01-01T00:00:00Z',
    artifact: { name: 'other.tgz', sha256: 'invalid' },
  }
  writeFileSync(join(root, 'product.json'), JSON.stringify({ purge }))
  const result = check()
  expect(result.status).toBe(1)
  for (const field of ['repository', 'tag', 'commit', 'commitTime', 'version', 'artifact.name', 'artifact.sha256']) {
    expect(result.stderr).toContain(`purge.${field}`)
  }
})

it('records the sealed default prompt digest and refuses to advance it without review', () => {
  const { packageRoot, check, writeSources, run } = fixture()
  const lockPath = join(packageRoot, 'armor-core.lock.json')
  writeSources('fixture kernel v1')
  const first = run('--accept-kernel-change')
  expect(first.status, first.stderr).toBe(0)
  const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as Lock
  expect(lock.tag).toBe(manifest.purge.tag)
  expect(lock.sources['lib/asset-table.js']).toBe(sha256(sealedAsset('fixture kernel v1')))
  expect(lock.kernel).toEqual({
    source: 'lib/asset-table.js',
    defaultPromptSha256: sha256('fixture kernel v1'),
    defaultPromptBytes: Buffer.byteLength('fixture kernel v1', 'utf8'),
  })
  const beforePort = check()
  expect(beforePort.status).toBe(1)
  expect(beforePort.stderr).toContain('kernel.UPSTREAM_DEFAULT_PROMPT')
  writeFileSync(join(packageRoot, 'src/upstream/default-prompt.ts'), "export const UPSTREAM_DEFAULT_PROMPT = 'fixture kernel v1'\n")
  const afterPort = check()
  expect(afterPort.status, afterPort.stderr).toBe(0)
  expect(afterPort.stdout).toContain('upstream default prompt')

  writeSources('fixture kernel v2')
  const blocked = run()
  expect(blocked.status).toBe(1)
  expect(blocked.stderr).toContain('upstream default prompt changed')
  expect(JSON.parse(readFileSync(lockPath, 'utf8')) as Lock).toEqual(lock)

  const accepted = run('--accept-kernel-change')
  expect(accepted.status, accepted.stderr).toBe(0)
  const next = JSON.parse(readFileSync(lockPath, 'utf8')) as Lock
  expect(next.kernel.defaultPromptSha256).toBe(sha256('fixture kernel v2'))
})

it('rejects a fragment that no longer contains the upstream text before writing', () => {
  const { packageRoot, writeSources, run } = fixture()
  const lockPath = join(packageRoot, 'armor-core.lock.json')
  const before = readFileSync(lockPath, 'utf8')
  writeSources('fixture kernel v1', 'replacement text')
  const result = run('--accept-kernel-change')
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('BOOST_EN drifted from upstream')
  expect(readFileSync(lockPath, 'utf8')).toBe(before)
})
