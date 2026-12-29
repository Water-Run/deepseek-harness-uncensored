/** Release directory assembly for artifacts built on separate hosts. */
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import yaml from 'js-yaml'
import { collectRelease } from '../scripts/collect-release.ts'

const VERSION = '2026.11.23.2'

it('derives the entire macOS download from the collected arm64 DMG, even with a ZIP-based build index', async () => {
  const root = await workspace(), out = join(root, 'collected')
  const path = join(root, 'build.dmg')
  const intel = join(root, 'intel.dmg')
  await writeFile(intel, Buffer.concat([Buffer.from('intel'), payload('dmg')]))
  await writeFile(path, payload('dmg'))
  const feed = join(root, 'latest-mac.yml')
  const releaseDate = '2026-11-23T15:00:00.000Z'
  const zip = { url: 'electron-arm64.zip', size: 11, sha512: 'obsolete' }
  await writeFile(feed, yaml.dump({ version: '2026.1123.2', path: zip.url, sha512: zip.sha512, files: [zip],
    dshuInstaller: zip, releaseDate, releaseNotes: 'Old highlights', blockMapSize: 12 }))
  const notesFile = join(root, 'draft.md')
  await writeFile(notesFile, 'Changes for this build')
  const artifacts = [{ target: 'mac-x64', path: intel }, { target: 'mac-arm64', path }]
  await collectRelease({ version: VERSION, out, artifacts, feeds: [feed], notesFile })
  const expected = `DSHU-${VERSION}-mac-arm64.dmg`
  const sha512 = createHash('sha512').update(payload('dmg')).digest('base64')
  expect(yaml.load(await readFile(join(out, 'latest-mac.yml'), 'utf8'))).toEqual({
    version: '2026.1123.2', releaseDate, path: expected, sha512, files: [{ url: expected, size: payload('dmg').length, sha512 }],
    releaseNotes: 'Changes for this build',
  })
  expect(await readFile(join(out, 'SHA256SUMS.txt'), 'utf8')).not.toContain('.zip')
  await expect(collectRelease({ version: VERSION, out, artifacts: [{ target: 'mac-../../outside-arm64', path }] })).rejects.toThrow('unsupported target')
})

it('rejects a macOS index with no matching DMG or a different build version', async () => {
  const root = await workspace(), feed = join(root, 'latest-mac.yml'), path = join(root, 'app.dmg')
  await writeFile(path, payload('dmg'))
  const index = { version: '2026.1123.2', path: 'app.zip', files: [{ url: 'app.zip' }] }
  await writeFile(feed, yaml.dump(index))
  const options = { version: VERSION, out: join(root, 'out'), feeds: [feed] }
  await expect(collectRelease({ ...options, artifacts: [{ target: 'mac-x64', path }] })).rejects.toThrow('mac-arm64.dmg')
  await writeFile(feed, yaml.dump({ ...index, version: '2026.1123.1' }))
  await expect(collectRelease({ ...options, artifacts: [{ target: 'mac-arm64', path }] })).rejects.toThrow('version')
})

it('accepts only the versioned Windows blockmap as an auxiliary file', async () => {
  const root = await workspace()
  const path = join(root, 'setup.exe')
  await writeFile(path, payload('exe'))
  const options = { version: VERSION, out: join(root, 'collected'), artifacts: [{ target: 'win-x64', path }] }
  for (const name of ['extra.blockmap', '../other.zip', `DSHU-${VERSION}-mac-arm64.zip`, `DSHU-${VERSION}-mac-arm64.zip.blockmap`]) {
    await expect(collectRelease({ ...options, auxiliary: [{ name, path }] })).rejects.toThrow('distinct')
  }
  const name = `DSHU-${VERSION}-win-x64.exe.blockmap`, source = join(root, 'setup.exe.blockmap')
  await writeFile(source, 'map')
  await collectRelease({ ...options, auxiliary: [{ name, path: source }] })
  const sums = await readFile(join(options.out, 'SHA256SUMS.txt'), 'utf8')
  expect(sums).toContain('  ' + name + '\n')
})

function payload(kind: 'deb' | 'dmg' | 'exe' | 'pacman' | 'rpm' | 'tar.gz'): Buffer {
  switch (kind) {
    case 'exe': return Buffer.concat([Buffer.from('MZ', 'latin1'), Buffer.alloc(64)])
    case 'deb': return Buffer.concat([Buffer.from('!<arch>\n', 'latin1'), Buffer.alloc(64)])
    case 'rpm': return Buffer.concat([Buffer.from([0xed, 0xab, 0xee, 0xdb]), Buffer.alloc(64)])
    case 'pacman': return Buffer.concat([Buffer.from([0x28, 0xb5, 0x2f, 0xfd]), Buffer.alloc(64)])
    case 'dmg': return Buffer.concat([Buffer.alloc(256), Buffer.from('koly', 'latin1'), Buffer.alloc(256)])
    case 'tar.gz': return Buffer.concat([Buffer.from([0x1f, 0x8b]), Buffer.alloc(64)])
  }
}

async function workspace(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'dshu-collect-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  return root
}

it('collects one verified file per target under a uniform name', async () => {
  const root = await workspace()
  const sources = [
    ['win-x64', 'deepseek-harness-uncensored-2026.11.23.2-win-x64.exe', 'exe'],
    ['linux-x64-deb', 'deepseek-harness-uncensored-2026.11.23.2-linux-amd64.deb', 'deb'],
    ['linux-x64-rpm', 'deepseek-harness-uncensored-2026.11.23.2-linux-x86_64.rpm', 'rpm'],
    ['linux-x64-pacman', 'deepseek-harness-uncensored-2026.11.23.2-linux-x64-unsigned.pacman', 'pacman'],
    ['linux-arm64-deb', 'deepseek-harness-uncensored-2026.11.23.2-linux-arm64.deb', 'deb'],
    ['linux-arm64-pacman', 'deepseek-harness-uncensored-2026.11.23.2-linux-aarch64-unsigned.pacman', 'pacman'],
    ['mac-arm64', 'deepseek-harness-uncensored-2026.11.23.2-mac-arm64.dmg', 'dmg'],
  ] as const
  const artifacts: { target: string; path: string }[] = []
  for (const [sourceTarget, filename, kind] of sources) {
    const path = join(root, filename)
    await writeFile(path, payload(kind))
    artifacts.push({ target: sourceTarget.replace(/-(?:deb|rpm|pacman)$/u, ''), path })
  }
  const out = join(root, 'release')
  const collected = await collectRelease({ version: VERSION, out, artifacts, commit: 'abc1234' })
  expect(collected.map(artifact => artifact.name)).toEqual([
    `DSHU-${VERSION}-win-x64.exe`, `DSHU-${VERSION}-linux-x64.deb`, `DSHU-${VERSION}-linux-x64.rpm`,
    `DSHU-${VERSION}-linux-x64.pacman`, `DSHU-${VERSION}-linux-arm64.deb`, `DSHU-${VERSION}-linux-arm64.pacman`,
    `DSHU-${VERSION}-mac-arm64.dmg`,
  ])
  const sums = await readFile(join(out, 'SHA256SUMS.txt'), 'utf8')
  expect(sums.trimEnd().split('\n')).toHaveLength(8)
  expect(sums).toContain(`  DSHU-${VERSION}-win-x64.exe\n`)
  expect(sums).toContain(`  DSHU-${VERSION}-linux-x64.pacman\n`)
  expect(sums.trimEnd().split('\n').at(-1)).toMatch(/^[0-9a-f]{64} {2}LICENSE$/u)
  const manifest = JSON.parse(await readFile(join(out, 'RELEASE-MANIFEST.json'), 'utf8')) as {
    version: string
    sourceCommit: string
    sourceDirty: boolean
    artifacts: readonly { target: string; format: string; bytes: number; sha256: string }[]
  }
  expect(manifest.version).toBe(VERSION)
  expect(manifest.sourceCommit).toBe('abc1234')
  expect(manifest.sourceDirty).toBe(false)
  expect(manifest.artifacts.map(artifact => [artifact.target, artifact.format])).toEqual([
    ['win-x64', 'exe'], ['linux-x64', 'deb'], ['linux-x64', 'rpm'], ['linux-x64', 'pacman'],
    ['linux-arm64', 'deb'], ['linux-arm64', 'pacman'], ['mac-arm64', 'dmg'],
  ])
  expect(manifest.artifacts[1]?.sha256).toMatch(/^[0-9A-F]{64}$/u)
  const readme = await readFile(join(out, 'README.txt'), 'utf8')
  expect(readme).toContain(`DSHU-${VERSION}-linux-x64.deb`)
  expect(readme).toContain(`DSHU-${VERSION}-linux-x64.pacman`)
  expect(readme).toContain('sudo apt install ./')
  expect(readme).toContain('sudo pacman -U ./')
  expect(readme).toContain('sha256sum ')
  expect(readme).toContain('shasum -a 256 ')
  expect(readme).toContain('Get-FileHash -Algorithm SHA256')
  expect(readme).not.toContain('安装包未做代码签名')
  expect(readme).not.toContain('com.apple.quarantine')
  expect(readme).toContain('https://github.com/Water-Run/deepseek-harness-uncensored')
  expect(readme).toContain(`/releases/tag/v${VERSION}`)
  expect(readme).toContain('/issues')
  expect(readme).toContain(`DSHU ${VERSION} · abc1234 · GPL-3.0-or-later`)
  expect(readme).not.toContain('#')
  expect(readme).not.toContain('|')
})

it('rewrites the Linux x64 update index for DEB, RPM and pacman', async () => {
  const root = await workspace(), out = join(root, 'release')
  const sources = [
    ['deepseek-harness-uncensored-2026.11.23.2-linux-amd64.deb', 'deb'],
    ['deepseek-harness-uncensored-2026.11.23.2-linux-x86_64.rpm', 'rpm'],
    ['deepseek-harness-uncensored-2026.11.23.2-linux-x64-unsigned.pacman', 'pacman'],
  ] as const
  const artifacts: { target: string; path: string }[] = []
  const files: { url: string; size: number; sha512: string }[] = []
  for (const [filename, kind] of sources) {
    const path = join(root, filename), bytes = payload(kind)
    await writeFile(path, bytes)
    artifacts.push({ target: 'linux-x64', path })
    files.push({ url: filename, size: bytes.length, sha512: createHash('sha512').update(bytes).digest('base64') })
  }
  const feed = join(root, 'latest-linux.yml')
  await writeFile(feed, yaml.dump({
    version: '2026.1123.2', path: files[0]!.url, sha512: files[0]!.sha512, files,
  }))
  await collectRelease({ version: VERSION, out, artifacts, feeds: [feed] })
  const index = yaml.load(await readFile(join(out, 'latest-linux.yml'), 'utf8')) as { files: { url: string }[] }
  expect(index.files.map(file => file.url)).toEqual([
    `DSHU-${VERSION}-linux-x64.deb`,
    `DSHU-${VERSION}-linux-x64.rpm`,
    `DSHU-${VERSION}-linux-x64.pacman`,
  ])
})

it('rejects two artifacts that would share one release name', async () => {
  const root = await workspace()
  const first = join(root, 'a', 'deepseek-harness-uncensored-2026.11.23.2-linux-amd64.deb')
  const second = join(root, 'b', 'deepseek-harness-uncensored-2026.11.24.2-linux-amd64.deb')
  await mkdir(join(root, 'a'), { recursive: true })
  await mkdir(join(root, 'b'), { recursive: true })
  await writeFile(first, payload('deb'))
  await writeFile(second, payload('deb'))
  await expect(collectRelease({
    version: VERSION, out: join(root, 'release'),
    artifacts: [{ target: 'linux-x64', path: first }, { target: 'linux-x64', path: second }],
  })).rejects.toThrow(/more than one artifact for DSHU-2026\.11\.23\.2-linux-x64\.deb/u)
})

it('rejects an artifact whose container signature does not match its extension', async () => {
  const root = await workspace()
  const installer = join(root, 'deepseek-harness-uncensored-2026.11.23.2-win-x64.exe')
  await writeFile(installer, Buffer.from('not a portable executable', 'utf8'))
  await expect(collectRelease({ version: VERSION, out: join(root, 'release'), artifacts: [{ target: 'win-x64', path: installer }] }))
    .rejects.toThrow(/does not start with the PE signature/u)
})

it('rejects a pacman artifact that is not Zstandard-compressed', async () => {
  const root = await workspace()
  const installer = join(root, 'deepseek-harness-uncensored-2026.11.23.2-linux-x64-unsigned.pacman')
  await writeFile(installer, Buffer.from('not a zstd pacman archive', 'utf8'))
  await expect(collectRelease({ version: VERSION, out: join(root, 'release'), artifacts: [{ target: 'linux-x64', path: installer }] }))
    .rejects.toThrow(/Zstandard frame magic/u)
})

it('refuses to replace an existing artifact without force', async () => {
  const root = await workspace()
  const installer = join(root, 'deepseek-harness-uncensored-2026.11.23.2-win-x64.exe')
  await writeFile(installer, payload('exe'))
  const out = join(root, 'release')
  await collectRelease({ version: VERSION, out, artifacts: [{ target: 'win-x64', path: installer }] })
  await expect(collectRelease({ version: VERSION, out, artifacts: [{ target: 'win-x64', path: installer }] }))
    .rejects.toThrow(/pass --force to replace it/u)
  await expect(collectRelease({ version: VERSION, out, artifacts: [{ target: 'win-x64', path: installer }], force: true }))
    .resolves.toHaveLength(1)
})
