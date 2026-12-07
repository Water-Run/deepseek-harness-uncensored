import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { zipSync } from 'fflate'
import { c as createTar } from 'tar'
import { expect, it, vi } from 'vitest'
import { downloadPrimaryRuntimeAsset, preparePrimaryRuntime, primaryRuntimePayloadDigest, prunePnpmForeignNativePackages, smokePrimaryRuntime, unpackKunaRuntime, unpackPrimaryRuntimeWheel } from './prepare.ts'
import lock from './lock.json' with { type: 'json' }

it('covers every SDK wheel target with the shared interpreter lock', () => {
  const platforms = JSON.parse(readFileSync(new URL('../../python/sdk-runtime/platforms.json', import.meta.url), 'utf8')) as Record<string, unknown>
  expect(Object.keys(lock.targets).sort()).toEqual(Object.keys(platforms).map(target => target.replace('macos-', 'mac-')).sort())
})

const kunaArchives = {
  'win-x64': 'windows-x86_64.zip', 'mac-arm64': 'macos-arm64.tar.gz', 'mac-x64': 'macos-x86_64.tar.gz',
  'linux-x64': 'linux-x86_64.tar.gz', 'linux-arm64': 'linux-arm64.tar.gz',
} as const

it.each(Object.entries(kunaArchives))('locks one Kuna archive and digest for %s', (target, archive) => {
  const artifact = lock.targets[target as keyof typeof lock.targets]
  expect(artifact.kunaArchive).toBe(archive)
  expect(artifact.kunaSha256).toMatch(/^[a-f0-9]{64}$/u)
  expect(lock.kunaVersion).toMatch(/^\d+\.\d+(?:\.\d+)?$/u)
})

it('records the pinned decompiler identity in product.json', () => {
  const product = JSON.parse(readFileSync(new URL('../../product.json', import.meta.url), 'utf8')) as { kuna?: unknown }
  expect(product.kuna).toEqual({
    repository: 'https://github.com/Noelo-Lab/kuna',
    version: lock.kunaVersion,
    license: 'Apache-2.0',
  })
})

it('gives a payload with Kuna an identity bound to the locked Kuna version and archive', () => {
  const version = structuredClone(lock)
  version.kunaVersion = '1.1001'
  const archive = structuredClone(lock)
  archive.targets['win-x64'].kunaSha256 = 'b'.repeat(64)
  const withKuna = primaryRuntimePayloadDigest('win-x64', lock, '11.7.0', true)
  expect(withKuna).not.toBe(primaryRuntimePayloadDigest('win-x64', lock, '11.7.0'))
  expect(primaryRuntimePayloadDigest('win-x64', version, '11.7.0', true)).not.toBe(withKuna)
  expect(primaryRuntimePayloadDigest('win-x64', archive, '11.7.0', true)).not.toBe(withKuna)
  expect(primaryRuntimePayloadDigest('mac-arm64', archive, '11.7.0', true)).toBe(primaryRuntimePayloadDigest('mac-arm64', lock, '11.7.0', true))
  // Payloads without Kuna keep an identity that ignores the Kuna version.
  expect(primaryRuntimePayloadDigest('win-x64', version, '11.7.0')).toBe(primaryRuntimePayloadDigest('win-x64', lock, '11.7.0'))
})

it('rejects Kuna beside a Python-only payload before creating any output', async () => {
  const output = await mkdtemp(join(tmpdir(), 'primary-kuna-python-only-'))
  try {
    await expect(preparePrimaryRuntime({ target: 'win-x64', output, cache: output, version: '1.0.0', pythonOnly: true, kuna: true }))
      .rejects.toThrow('the Kuna decompiler requires the Node.js payload')
    expect(await readdir(output)).toEqual([])
  } finally { await rm(output, { recursive: true, force: true }) }
})

it.each([
  ['kuna-v1.1000-windows-x86_64.zip', 'kuna.exe'],
  ['kuna-v1.1000-macos-arm64.tar.gz', 'kuna'],
])('unpacks %s into bin, LICENSE and NOTICE', async (filename, executable) => {
  const root = await mkdtemp(join(tmpdir(), 'primary-kuna-unpack-'))
  try {
    const directory = filename.replace(/\.(?:zip|tar\.gz)$/u, '')
    const archive = join(root, filename)
    await writeFileArchive(archive, root, { [`${directory}/${executable}`]: 'decompiler', [`${directory}/LICENSE`]: 'license text', [`${directory}/NOTICE`]: 'notice text' })
    const destination = join(root, 'kuna')
    await unpackKunaRuntime(archive, filename, destination)
    expect(await readFile(join(destination, 'bin', executable), 'utf8')).toBe('decompiler')
    expect(await readFile(join(destination, 'LICENSE'), 'utf8')).toBe('license text')
    expect(await readFile(join(destination, 'NOTICE'), 'utf8')).toBe('notice text')
    expect((await readdir(destination)).sort()).toEqual(['LICENSE', 'NOTICE', 'bin'])
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('refuses a Kuna archive that lacks a notice file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'primary-kuna-unpack-'))
  try {
    const directory = 'kuna-v1.1000-windows-x86_64'
    const archive = join(root, `${directory}.zip`)
    await writeFileArchive(archive, root, { [`${directory}/kuna.exe`]: 'decompiler', [`${directory}/LICENSE`]: 'license text' })
    await expect(unpackKunaRuntime(archive, `${directory}.zip`, join(root, 'kuna'))).rejects.toMatchObject({ code: 'ENOENT' })
  } finally { await rm(root, { recursive: true, force: true }) }
})

/** Write `entries` as the zip or gzip tar archive named by `path`; tar inputs are materialized beside it first. */
async function writeFileArchive(path: string, root: string, entries: Record<string, string>): Promise<void> {
  const encoder = new TextEncoder()
  if (path.endsWith('.zip')) {
    await writeFile(path, zipSync(Object.fromEntries(Object.entries(entries).map(([name, content]) => [name, encoder.encode(content)]))))
    return
  }
  for (const [name, content] of Object.entries(entries)) {
    await mkdir(dirname(join(root, name)), { recursive: true })
    await writeFile(join(root, name), content)
  }
  const names = [...new Set(Object.keys(entries).map(name => name.split('/')[0]!))]
  await createTar({ gzip: true, cwd: root, file: path }, names)
}

const libraryWheel = Buffer.from('UEsDBAoAAAAAAASeLl0sYMPjDAAAAAwAAAAJAAAAc2FtcGxlLnB5c2FtcGxlID0gNDIKUEsBAh4DCgAAAAAABJ4uXSxgw+MMAAAADAAAAAkAAAAAAAAAAQAAAKSBAAAAAHNhbXBsZS5weVBLBQYAAAAAAQABADcAAAAzAAAAAAA=', 'base64')
const relocatedWheel = Buffer.from('UEsDBAoAAAAAAASeLl3x0Nj9FAAAABQAAAAeAAAAc2FtcGxlLTEuMC5kYXRhL3NjcmlwdHMvc2FtcGxlcmVxdWlyZXMgcmVsb2NhdGlvbgpQSwECHgMKAAAAAAAEni5d8dDY/RQAAAAUAAAAHgAAAAAAAAABAAAApIEAAAAAc2FtcGxlLTEuMC5kYXRhL3NjcmlwdHMvc2FtcGxlUEsFBgAAAAABAAEATAAAAFAAAAAAAA==', 'base64')
const externalLibraryWheel = Buffer.from('UEsDBBQAAAAAAAAAIVyBOE8OHAAAABwAAAAhAAAAc2FtcGxlLTEuMC5kYXRhL3B1cmVsaWIvc2FtcGxlLnB5cmVxdWlyZXMgbGlicmFyeSByZWxvY2F0aW9uClBLAQIUAxQAAAAAAAAAIVyBOE8OHAAAABwAAAAhAAAAAAAAAAAAAACAAQAAAABzYW1wbGUtMS4wLmRhdGEvcHVyZWxpYi9zYW1wbGUucHlQSwUGAAAAAAEAAQBPAAAAWwAAAAAA', 'base64')

it.each(Object.entries(lock.targets))('records every locked wheel distribution and version for %s', (_target, artifact) => {
  const normalize = (name: string): string => name.toLowerCase().replace(/[-_.]+/gu, '-')
  const distributions = [...artifact.wheels, ...lock.wheels].map(({ url }) => {
    const [name, version] = basename(new URL(url).pathname).split('-')
    return [normalize(name!), version] as const
  })
  const declared = Object.entries(lock.pythonPackages).map(([name, version]) => [normalize(name), version] as const)
  expect(new Set(distributions.map(([name]) => name)).size).toBe(distributions.length)
  expect(new Set(declared.map(([name]) => name)).size).toBe(declared.length)
  expect(Object.fromEntries(distributions)).toEqual(Object.fromEntries(declared))
})

it('keeps a target payload identity independent of other target archives', () => {
  const changed = structuredClone(lock)
  changed.targets['win-x64'].wheels[0]!.sha256 = 'a'.repeat(64)
  expect(primaryRuntimePayloadDigest('mac-arm64', changed, '11.7.0')).toBe(primaryRuntimePayloadDigest('mac-arm64', lock, '11.7.0'))
  expect(primaryRuntimePayloadDigest('win-x64', changed, '11.7.0')).not.toBe(primaryRuntimePayloadDigest('win-x64', lock, '11.7.0'))
})

it('invalidates payload identity for shared wheels, package versions and package-manager changes', () => {
  const wheel = structuredClone(lock), distribution = structuredClone(lock)
  wheel.wheels[0]!.sha256 = 'a'.repeat(64)
  distribution.pythonPackages['python-docx'] = '1.2.1'
  const original = primaryRuntimePayloadDigest('mac-arm64', lock, '11.7.0')
  expect(primaryRuntimePayloadDigest('mac-arm64', wheel, '11.7.0')).not.toBe(original)
  expect(primaryRuntimePayloadDigest('mac-arm64', distribution, '11.7.0')).not.toBe(original)
  expect(primaryRuntimePayloadDigest('mac-arm64', lock, '11.7.1')).not.toBe(original)
})

it('reports missing distribution metadata before trying to execute a stale native payload', async () => {
  const root = await mkdtemp(join(tmpdir(), 'desktop-stale-runtime-'))
  try {
    await writeFile(join(root, 'runtime.json'), JSON.stringify({ desktopVersion: '1.0.0', platform: process.platform, arch: process.arch,
      components: { python: '3.12.14', numpy: '2.3.5', pandas: '3.0.1' } }))
    expect(() => { smokePrimaryRuntime(root) }).toThrow('missing Python distribution versions; prepare the payload')
  } finally { await rm(root, { recursive: true, force: true }) }
})

// Native Windows payloads require python.exe rather than POSIX interpreter aliases.
it.skipIf(process.platform === 'win32')('rejects expanded interpreter aliases in the native payload smoke', async () => {
  const root = await mkdtemp(join(tmpdir(), 'primary-expanded-aliases-'))
  try {
    await writeFile(join(root, 'runtime.json'), JSON.stringify({ desktopVersion: '1', platform: process.platform, arch: process.arch,
      python: '3.12.14', pythonPackages: { numpy: '2.3.5' } }))
    await mkdir(join(root, 'dependencies/python/bin'), { recursive: true })
    for (const name of ['python', 'python3', 'python3.12']) await writeFile(join(root, 'dependencies/python/bin', name), 'interpreter')
    expect(() => { smokePrimaryRuntime(root) }).toThrow('Python commands must be relative aliases')
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('extracts a hash-verified cached library without a Python installer or network request', async () => {
  const root = await mkdtemp(join(tmpdir(), 'desktop-wheel-'))
  try {
    const hash = createHash('sha256').update(libraryWheel).digest('hex')
    const archive = join(root, hash)
    await writeFile(archive, libraryWheel)
    const original = await stat(archive)
    expect(await downloadPrimaryRuntimeAsset('https://unused.invalid/library.whl', hash, root)).toBe(archive)
    const reused = await stat(archive)
    expect(reused.ino).toBe(original.ino)
    expect(reused.mtimeMs).toBe(original.mtimeMs)
    await unpackPrimaryRuntimeWheel(archive, join(root, 'site-packages'))
    expect(await readFile(join(root, 'site-packages/sample.py'), 'utf8')).toBe('sample = 42\n')
    await writeFile(archive, 'corrupt archive')
    await expect(downloadPrimaryRuntimeAsset('https://unused.invalid/library.whl', hash, root)).rejects.toThrow('checksum mismatch')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it.each(['request', 'body', 'status'] as const)('identifies the failed archive and leaves no cache entry on a %s failure', async (stage) => {
  const root = await mkdtemp(join(tmpdir(), 'runtime-download-failure-'))
  const cause = new DOMException('The operation was aborted due to timeout', 'TimeoutError')
  const fetch = vi.spyOn(globalThis, 'fetch')
  try {
    if (stage === 'request') fetch.mockRejectedValue(cause)
    else if (stage === 'body') {
      fetch.mockResolvedValue(new Response(new ReadableStream({ start(controller) { controller.error(cause) } })))
    } else fetch.mockResolvedValue(new Response(null, { status: 503 }))
    const failure = downloadPrimaryRuntimeAsset('https://example.invalid/pinned-runtime.tar.gz', 'a'.repeat(64), root)
    await expect(failure).rejects.toHaveProperty('message',
      'primary runtime download: failed to download https://example.invalid/pinned-runtime.tar.gz')
    if (stage === 'status') await expect(failure).rejects.toHaveProperty('cause.message', 'primary runtime download: HTTP 503')
    else await expect(failure).rejects.toHaveProperty('cause', cause)
    expect(await readdir(root)).toEqual([])
  } finally {
    fetch.mockRestore()
    await rm(root, { recursive: true, force: true })
  }
})

it('fully extracts a large deflate-compressed wheel entry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'desktop-large-wheel-'))
  try {
    const expected = Buffer.alloc(1024 * 1024)
    // Seeded xorshift bytes keep the compressed entry larger than the stream buffers.
    let state = 26
    for (let index = 0; index < expected.length; index++) {
      state ^= state << 13
      state ^= state >>> 17
      state ^= state << 5
      expected[index] = state & 255
    }
    const archive = join(root, 'large.whl')
    await writeFile(archive, zipSync({ 'large.bin': expected }, { level: 6 }))
    await unpackPrimaryRuntimeWheel(archive, root)
    // Native byte equality avoids a per-byte matcher traversal for this 1 MiB expected output.
    expect((await readFile(join(root, 'large.bin'))).equals(expected)).toBe(true)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('retains auxiliary wheel scripts without generating command wrappers', async () => {
  const root = await mkdtemp(join(tmpdir(), 'desktop-wheel-'))
  try {
    const archive = join(root, 'relocated.whl')
    await writeFile(archive, relocatedWheel)
    await unpackPrimaryRuntimeWheel(archive, join(root, 'site-packages'))
    expect(await readFile(join(root, 'site-packages/sample-1.0.data/scripts/sample'), 'utf8')).toBe('requires relocation\n')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('rejects library files requiring an unsupported installation scheme', async () => {
  const root = await mkdtemp(join(tmpdir(), 'desktop-wheel-'))
  try {
    const archive = join(root, 'relocated.whl')
    await writeFile(archive, externalLibraryWheel)
    await expect(unpackPrimaryRuntimeWheel(archive, join(root, 'site-packages'))).rejects.toThrow('unsupported installation paths')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('gives Python-only payloads a distinct identity', () => {
  expect(primaryRuntimePayloadDigest('linux-x64', lock, undefined)).not.toBe(primaryRuntimePayloadDigest('linux-x64', lock, '11.7.0'))
})

it('keeps carrier pnpm versions aligned with the shared payload build', () => {
  const root = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
    packageManager: string
    devDependencies: { pnpm: string }
  }
  const desktop = JSON.parse(readFileSync(new URL('../../apps/desktop/package.json', import.meta.url), 'utf8')) as {
    devDependencies: { pnpm: string }
  }
  expect(desktop.devDependencies.pnpm).toBe(root.devDependencies.pnpm)
  expect(root.packageManager).toBe(`pnpm@${root.devDependencies.pnpm}`)
})

it.each([
  ['darwin', 'arm64', ['reflink', 'reflink-darwin-arm64'], ['.bin', '@reflink', 'any-cpu', 'not-windows', 'semver']],
  ['darwin', 'x64', ['reflink', 'reflink-darwin-x64'], ['.bin', '@reflink', 'any-cpu', 'not-windows', 'semver']],
  ['win32', 'x64', ['reflink', 'reflink-win32-x64-msvc'], ['.bin', '@reflink', 'any-cpu', 'not-darwin', 'semver']],
] as const)('keeps only pnpm-bundled packages that %s/%s admits', async (platform, arch, reflink, top) => {
  const root = await mkdtemp(join(tmpdir(), 'primary-pnpm-natives-'))
  try {
    const modules = join(root, 'dist', 'node_modules')
    const packages: Record<string, { os?: string[]; cpu?: string[] }> = {
      'semver': {}, '@reflink/reflink': {}, 'any-cpu': { cpu: ['any'] },
      '@reflink/reflink-darwin-arm64': { os: ['darwin'], cpu: ['arm64'] },
      '@reflink/reflink-darwin-x64': { os: ['darwin'], cpu: ['x64'] },
      '@reflink/reflink-win32-x64-msvc': { os: ['win32'], cpu: ['x64'] },
      'not-windows': { os: ['!win32'] },
      'not-darwin': { os: ['!darwin'] },
      'contradictory': { os: ['darwin', 'win32', '!darwin', '!win32'] },
    }
    for (const [name, fields] of Object.entries(packages)) {
      await mkdir(join(modules, name), { recursive: true })
      await writeFile(join(modules, name, 'package.json'), JSON.stringify({ name, ...fields }))
    }
    await mkdir(join(modules, '.bin'))
    await writeFile(join(modules, '.modules.yaml'), '')
    prunePnpmForeignNativePackages(root, platform, arch)
    expect((await readdir(modules)).filter(name => name !== '.modules.yaml').sort()).toEqual(top)
    expect((await readdir(join(modules, '@reflink'))).sort()).toEqual(reflink)
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('names the bundled manifest whose platform field is invalid', async () => {
  const root = await mkdtemp(join(tmpdir(), 'primary-pnpm-invalid-'))
  try {
    await mkdir(join(root, 'dist', 'node_modules', 'invalid'), { recursive: true })
    await writeFile(join(root, 'dist', 'node_modules', 'invalid', 'package.json'), JSON.stringify({ os: 'darwin' }))
    expect(() => { prunePnpmForeignNativePackages(root, 'darwin', 'arm64') }).toThrow(/invalid.package\.json: npm platform constraints must be arrays of strings/u)
  } finally { await rm(root, { recursive: true, force: true }) }
})
