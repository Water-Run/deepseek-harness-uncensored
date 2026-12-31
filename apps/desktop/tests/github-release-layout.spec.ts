/** Public download layout and compatibility with the generic updater used by installed desktop apps. */
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildBlockMap } from 'app-builder-lib/out/targets/blockmap/blockmap.js'
import yaml from 'js-yaml'
import { gt, SemVer } from 'semver'
import { AppUpdater } from 'electron-updater/out/AppUpdater.js'
import { ElectronHttpExecutor } from 'electron-updater/out/electronHttpExecutor.js'
import { createClient } from 'electron-updater/out/providerFactory.js'
import { expect, it, onTestFinished } from 'vitest'
import { GithubCooldown, UpdateCooldownError } from '../src/updates/github-cooldown.ts'
import { GithubInstallerProvider, feedUpdateInfo, installerUpdateInfo } from '../src/updates/github-release.ts'
import { verifyPublicInstallers } from '../scripts/verify-public-installers.ts'
import { stageGithubRelease } from '../scripts/stage-github-release.ts'
import { uncensoredUpdateConfig } from '../scripts/uncensored-update.mjs'

const version = '2026.11.24.0'
const name = (suffix: string): string => 'DSHU-' + version + '-' + suffix
const matrix = {
  'latest.yml': ['win-x64.exe'], 'latest-mac.yml': ['mac-arm64.dmg'],
  'latest-linux.yml': ['linux-x64.deb', 'linux-x64.rpm'], 'latest-linux-arm64.yml': ['linux-arm64.deb'],
}
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'dshu-release-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const source = join(dir, 'collected'), out = join(dir, 'upload')
  await mkdir(source)
  async function save(filename: string, contents: string | Buffer) {
    await writeFile(join(source, filename), contents)
    return { name: filename, bytes: Buffer.byteLength(contents), sha256: createHash('sha256').update(contents).digest('hex') }
  }
  const artifacts = await Promise.all(Object.values(matrix).flat().map(suffix => save(name(suffix), suffix)))
  const map = join(dir, 'setup.blockmap')
  await buildBlockMap(join(source, name('win-x64.exe')), 'gzip', map)
  const auxiliary = [await save(name('win-x64.exe.blockmap'), await readFile(map))]
  const indexes = await Promise.all(Object.entries(matrix).map(async ([index, suffixes]) => {
    const files = suffixes.map(suffix => ({ url: name(suffix), sha512: createHash('sha512').update(suffix).digest('base64'), size: suffix.length }))
    const [first] = files
    if (!first) throw new Error('Missing fixture download for ' + index)
    return save(index, yaml.dump({ version: '2026.1124.0', files, path: first.url, sha512: first.sha512 }))
  }))
  const manifest = { schemaVersion: 1, kind: 'release-manifest', version, artifacts, auxiliary, feeds: indexes }
  const writeManifest = () => writeFile(join(source, 'RELEASE-MANIFEST.json'), JSON.stringify(manifest))
  await writeManifest()
  await save('stale-test-build.exe', 'local only')
  return { source, out, manifest, writeManifest, save }
}

it('requires complete update metadata except for an explicit installer-only preview', async () => {
  const { source, out, manifest } = await fixture()
  await writeFile(join(source, 'RELEASE-MANIFEST.json'), JSON.stringify({ ...manifest, feeds: undefined, auxiliary: undefined }))
  await expect(stageGithubRelease(source, out)).rejects.toThrow('update payloads')
  await stageGithubRelease(source, out, false)
  const entries = (await readFile(join(out, 'upload-files.txt'), 'utf8')).trim().split('\n')
  const notes = await readFile(join(out, 'release-notes.md'), 'utf8')
  expect(notes).toContain('覆盖安装')
  expect(entries).toHaveLength(5)
  expect(entries.every(entry => entry.startsWith('installers/'))).toBe(true)
  expect(await readdir(out)).not.toContain('updates')
})

async function installerFixture() {
  const { source, out, manifest } = await fixture()
  const draft = '## 从旧版升级\r\n\r\n沿用原来的安装格式。  \r\n安装后从「关于」核对版本。'
  await writeFile(join(source, 'release draft.md'), '\uFEFF' + draft + '\r\n')
  await stageGithubRelease(source, out, true, join(source, 'release draft.md'))
  const base = 'https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v' + version + '/'
  const assets = [...manifest.artifacts, ...manifest.auxiliary, ...manifest.feeds].map(file => ({
    name: file.name, size: file.bytes, state: 'uploaded', digest: 'sha256:' + file.sha256, browser_download_url: base + file.name,
  }))
  const release = { tag_name: 'v' + version, published_at: '2026-11-24T00:00:00Z', draft: false, prerelease: false,
    body: await readFile(join(out, 'release-notes.md'), 'utf8'), assets }
  const verifyPublicFiles = (body = release.body) => verifyPublicInstallers(out, { ...release, body: 'Edited release notes\n\n' + body })
  return { out, manifest, release, assets, base, draft, verifyPublicFiles }
}

it.each(['missing', 'incorrect', 'duplicate', 'corrupt installer'])('rejects an invalid public installer or checksum (%s)', async (problem) => {
  const { out, manifest, release, verifyPublicFiles } = await installerFixture()
  const [asset] = manifest.artifacts
  if (!asset) throw new Error('Expected an installer')
  const row = asset.sha256 + '  ' + asset.name
  let body = release.body
  let message = 'Missing or incorrect public SHA-256'
  if (problem === 'corrupt installer') {
    await writeFile(join(out, 'installers', asset.name), Buffer.alloc(asset.bytes, 0))
    message = 'SHA-256 differs'
  } else if (problem === 'duplicate') {
    body = body.replace(row, row + '\n' + row)
    message = 'Repeated public SHA-256'
  } else {
    body = body.replace(row, problem === 'missing' ? '' : '0'.repeat(64) + '  ' + asset.name)
  }
  await expect(verifyPublicFiles(body)).rejects.toThrow(message)
})

it('reads the latest release metadata and verifies each platform installer from the full upload', async () => {
  const { out, manifest, release, assets, base, draft, verifyPublicFiles } = await installerFixture()
  expect(release.body).toMatch(/^## 从旧版升级/u)
  const visible = release.body.replace(/<!--[\s\S]*?-->/gu, '')
  expect(visible).toContain('<summary>校验下载（SHA-256）</summary>')
  const checksumRows = [...visible.matchAll(/^([a-f0-9]{64})  (DSHU-\S+)$/gmu)].map(([, digest, filename]) => [filename, digest])
  expect(checksumRows).toHaveLength(5)
  for (const { name: filename } of manifest.artifacts) {
    const copied = await readFile(join(out, 'installers', filename))
    expect(checksumRows).toContainEqual([filename, createHash('sha256').update(copied).digest('hex')])
  }
  expect(release.body).not.toContain('首发版 `2026.11.23.0`')
  expect(release.body).toContain(draft.replaceAll('\r\n', '\n') + '\n\n## 安装包')
  expect(release.body.match(/^<!-- dshu-installers-v1 /gmu)).toHaveLength(1)
  await expect(verifyPublicFiles()).resolves.toHaveLength(5)
  for (const [platform, arch, expected] of [
    ['win32', 'x64', ['win-x64.exe']], ['darwin', 'arm64', ['mac-arm64.dmg']],
    ['linux', 'x64', ['linux-x64.deb', 'linux-x64.rpm']], ['linux', 'arm64', ['linux-arm64.deb']],
  ] as const) {
    const info = installerUpdateInfo(release, '2026.1123.0', platform, arch)
    expect(info.files.map(file => file.url)).toEqual(expected.map(suffix => base + name(suffix)))
    for (const file of info.files) {
      const bytes = await readFile(join(out, 'installers', file.url.slice(base.length)))
      expect(createHash('sha512').update(bytes).digest('base64')).toBe(file.sha512)
      expect(bytes.length).toBe(file.size)
    }
  }
  const requested: string[] = []
  let feed: string | undefined
  const executor = Object.assign(Object.create(ElectronHttpExecutor.prototype) as ElectronHttpExecutor, {
    request(options: { hostname: string; path: string }) {
      requested.push(options.hostname + options.path)
      if (options.hostname === 'github.com') {
        if (feed === undefined) return Promise.reject(new Error('asset unavailable'))
        return Promise.resolve(feed)
      }
      return Promise.resolve(JSON.stringify(release))
    },
  })
  const updater = Object.assign(Object.create(AppUpdater.prototype) as AppUpdater, { currentVersion: new SemVer('2026.1123.0') })
  const platform = process.arch === 'arm64' ? 'darwin' : 'win32'
  const client = createClient({ provider: 'custom', updateProvider: GithubInstallerProvider }, updater,
    { isUseMultipleRangeRequest: true, executor, platform })
  const resolved = client.resolveFiles(await client.getLatestVersion())
  const index = platform === 'darwin' ? 'latest-mac.yml' : 'latest.yml'
  const staticUrl = 'github.com/Water-Run/deepseek-harness-uncensored/releases/latest/download/' + index
  expect(requested).toEqual([staticUrl, 'api.github.com/repos/Water-Run/deepseek-harness-uncensored/releases/latest'])
  requested.length = 0
  const reopened = createClient({ provider: 'custom', updateProvider: GithubInstallerProvider }, updater,
    { isUseMultipleRangeRequest: true, executor, platform })
  expect(await reopened.getLatestVersion()).toMatchObject({ version: '2026.1124.0' })
  expect(requested).toEqual([staticUrl])
  requested.length = 0
  const file = resolved[0]!.info
  feed = yaml.dump({ version, releaseNotes: 'Highlights', files: [file] })
  expect(await client.getLatestVersion()).toMatchObject({ releaseNotes: 'Highlights', files: [{ sha512: file.sha512 }] })
  expect(requested).toEqual([staticUrl])
  feed = yaml.dump({ version, files: [{ ...file, sha512: 'invalid' }] })
  await expect(client.getLatestVersion()).rejects.toThrow()
  expect(requested).toEqual([staticUrl, staticUrl])
  expect(resolved[0]?.url.href).toBe(base + name(platform === 'darwin' ? 'mac-arm64.dmg' : 'win-x64.exe'))
  expect(client.isUseMultipleRangeRequest).toBe(false)
  const check = (change: object) => installerUpdateInfo({ ...release, ...change }, '2026.1123.0', 'win32', 'x64')
  const installer = assets.find(asset => asset.name.endsWith('.exe'))!
  for (const change of [{ body: null }, { body: release.body + release.body }, { prerelease: true }, { draft: true },
    { tag_name: 'v2026.11.24.1' }, { assets: [] }, { assets: [installer, installer] },
    { assets: [{ ...installer, browser_download_url: 'https://example.invalid/update.exe' }] },
    { assets: [{ ...installer, size: installer.size + 1 }] }, { assets: [{ ...installer, digest: null }] },
    { assets: [{ ...installer, state: 'starter' }] }]) expect(() => check(change)).toThrow()
  for (const current of ['2026.1124.0', '2026.1125.0']) {
    expect(installerUpdateInfo({ ...release, body: null }, current, 'win32', 'x64').files).toEqual([])
  }
  expect(() => installerUpdateInfo(release, '2026.1123.0', 'darwin', 'x64')).toThrow('unsupported installer')
})

it.each([
  ['empty', ' \r\n\t', 'empty release notes'],
  ['incorrectly encoded', Buffer.from('\uFEFF## 从旧版升级', 'utf16le'), 'save the release notes as UTF-8'],
  ['already generated', '## 变更\r\n\r\n<!-- dshu-installers-v1 [] -->\r\n', 'installer checksum list'],
] as const)('withholds the upload directory for an %s draft', async (_name, content, message) => {
  const { source, out } = await fixture()
  const file = join(source, 'release draft.md')
  await writeFile(file, content)
  await expect(stageGithubRelease(source, out, false, file)).rejects.toThrow(message)
  await expect(readdir(out)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('stages ten release files without substituting labels for their names', async () => {
  const { source, out, manifest } = await fixture()
  await stageGithubRelease(source, out)
  expect(await readdir(join(out, 'installers'))).toHaveLength(5)
  const uploads = (await readFile(join(out, 'upload-files.txt'), 'utf8')).trim().split('\n')
  expect(uploads).toHaveLength(10)
  expect(uploads).toContain('updates/' + name('win-x64.exe.blockmap'))
  expect(uploads).toContain('installers/' + name('mac-arm64.dmg'))
  expect(uploads.join('\n')).not.toContain('.zip')
  expect(uploads.join('')).not.toContain('#')
  for (const entry of uploads) expect(await readFile(join(out, entry))).not.toHaveLength(0)
  expect(uploads.join('\n')).not.toContain('stale')
  const notes = await readFile(join(out, 'release-notes.md'), 'utf8')
  expect(notes.match(/\/releases\/download\//gu)).toHaveLength(5)
  expect(notes).not.toMatch(/\.zip|\.yml/u)
  expect(notes).not.toContain('应用内检查更新')
  const base = 'https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v' + version + '/'
  const assets = [...manifest.artifacts, ...manifest.auxiliary, ...manifest.feeds].map(file => ({
    name: file.name, size: file.bytes, state: 'uploaded', digest: 'sha256:' + file.sha256, browser_download_url: base + file.name,
  }))
  await expect(verifyPublicInstallers(out, {
    tag_name: 'v' + version, published_at: '2026-11-24T00:00:00Z', draft: false, prerelease: false, body: notes, assets,
  })).resolves.toHaveLength(5)
  expect(uploads.join('\n')).not.toContain('nightly')
  await expect(stageGithubRelease(source, out, true)).rejects.toThrow('new output directory')
})

it('publishes an Android package with its own checksum entry and leaves desktop updates unchanged', async () => {
  const { source, out, manifest, writeManifest, save } = await fixture()
  const apk = await save(name('android-arm64.apk'), 'android package')
  manifest.artifacts.push(apk)
  await writeManifest()
  await stageGithubRelease(source, out)
  const uploads = (await readFile(join(out, 'upload-files.txt'), 'utf8')).trim().split('\n')
  expect(uploads).toHaveLength(11)
  expect(uploads).toContain('installers/' + apk.name)
  const body = await readFile(join(out, 'release-notes.md'), 'utf8')
  expect(body).toContain('| Android arm64 | [' + apk.name + ']')
  const receipts = JSON.parse(/^<!-- dshu-installers-v1 (.+) -->$/mu.exec(body)![1]!) as { name: string }[]
  expect(receipts).toContainEqual({ name: apk.name, size: apk.bytes, sha256: apk.sha256,
    sha512: createHash('sha512').update('android package').digest('base64') })
  const base = 'https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v' + version + '/'
  const release = { tag_name: 'v' + version, published_at: '2026-11-24T00:00:00Z', draft: false, prerelease: false, body,
    assets: [...manifest.artifacts, ...manifest.auxiliary, ...manifest.feeds].map(file => ({
      name: file.name, size: file.bytes, state: 'uploaded', digest: 'sha256:' + file.sha256, browser_download_url: base + file.name,
    })) }
  await expect(verifyPublicInstallers(out, release)).resolves.toHaveLength(6)
  expect(installerUpdateInfo(release, '2026.1123.0', 'win32', 'x64').files.map(file => file.url)).toEqual([base + name('win-x64.exe')])
  const unlisted = body.replace(/^<!-- dshu-installers-v1 .+ -->$/mu,
    '<!-- dshu-installers-v1 ' + JSON.stringify(receipts.filter(file => file.name !== apk.name)) + ' -->')
  await expect(verifyPublicInstallers(out, { ...release, body: unlisted })).rejects.toThrow('client installers')
})

it('rejects a missing or altered Windows blockmap', async () => {
  const suffix = 'win-x64.exe.blockmap'
  const { source, out, manifest, writeManifest } = await fixture()
  const path = join(source, name(suffix))
  await writeFile(path, Buffer.alloc(manifest.auxiliary[0]!.bytes))
  await expect(stageGithubRelease(source, out)).rejects.toThrow('SHA-256 differs')
  manifest.auxiliary = manifest.auxiliary.filter(entry => entry.name !== name(suffix))
  await writeManifest()
  await expect(stageGithubRelease(source, out)).rejects.toThrow('update payloads')
  await expect(readdir(out)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('withholds the upload when an intact blockmap belongs to a different installer', async () => {
  const { source, out, manifest, writeManifest, save } = await fixture()
  const map = join(source, 'other.blockmap')
  await buildBlockMap(join(source, 'stale-test-build.exe'), 'gzip', map)
  manifest.auxiliary[0] = await save(name('win-x64.exe.blockmap'), await readFile(map))
  await writeManifest()
  await expect(stageGithubRelease(source, out)).rejects.toThrow(/external blockmap/u)
  await expect(readdir(out)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('rejects installer-only previews, obsolete ZIP assets and altered update files in a public release', async () => {
  const { out, release, assets } = await installerFixture()
  await expect(verifyPublicInstallers(out, { ...release, assets: assets.slice(0, 5) })).rejects.toThrow('published assets')
  const dmg = assets.find(asset => asset.name.endsWith('.dmg'))!
  const zip = { ...dmg, name: name('mac-arm64.zip') }
  await expect(verifyPublicInstallers(out, { ...release, assets: [...assets, zip] })).rejects.toThrow('published assets')
  for (const filename of [name('win-x64.exe.blockmap'), 'latest-mac.yml']) {
    const corrupt = assets.map(asset => asset.name === filename ? { ...asset, digest: 'sha256:' + '0'.repeat(64) } : asset)
    await expect(verifyPublicInstallers(out, { ...release, assets: corrupt })).rejects.toThrow(filename)
  }
})

it.each(['ZIP path', 'DMG hash', 'side metadata', 'wrong size'])('rejects a macOS index with %s before staging', async (problem) => {
  const { source, out, manifest, save, writeManifest } = await fixture()
  const index = 'latest-mac.yml'
  const suffix = 'mac-arm64.dmg'
  const dmg = { url: name(suffix), size: suffix.length, sha512: createHash('sha512').update(suffix).digest('base64') }
  if (problem === 'ZIP path') dmg.url = name('mac-arm64.zip')
  if (problem === 'DMG hash') dmg.sha512 = createHash('sha512').update('other').digest('base64')
  if (problem === 'wrong size') dmg.size += 1
  const feed = { version: '2026.1124.0', files: [dmg], path: dmg.url, sha512: dmg.sha512,
    ...(problem === 'side metadata' ? { dshuInstaller: dmg } : {}) }
  manifest.feeds[manifest.feeds.findIndex(it => it.name === index)] = await save(index, yaml.dump(feed))
  await writeManifest()
  await expect(stageGithubRelease(source, out)).rejects.toThrow()
  await expect(readdir(out)).rejects.toMatchObject({ code: 'ENOENT' })
})

it.each(['extra payload', 'wrong bytes', 'wrong feed hash', 'wrong version', 'missing RPM', 'foreign URL', 'wrong legacy path'])(
  'withholds the upload directory on %s', async (problem) => {
    const { source, out, manifest, writeManifest, save } = await fixture()
    if (problem === 'extra payload') manifest.auxiliary.push(await save('debug.zip', 'debug'))
    else if (problem === 'wrong bytes') await writeFile(join(source, name('win-x64.exe')), 'bad-x64.exe')
    else {
      const index = 'latest-linux.yml'
      const body = await readFile(join(source, index), 'utf8')
      const feed = yaml.load(body) as { version: string; path: string; files: { url: string; sha512: string }[] }
      const [, rpm] = feed.files
      if (!rpm) throw new Error('Missing RPM fixture')
      if (problem === 'wrong feed hash') rpm.sha512 = createHash('sha512').update('another RPM').digest('base64')
      if (problem === 'wrong version') feed.version = '2026.1123.0'
      if (problem === 'missing RPM') feed.files.pop()
      if (problem === 'foreign URL') rpm.url = 'https://example.invalid/file.rpm'
      if (problem === 'wrong legacy path') feed.path = '../file.deb'
      manifest.feeds[manifest.feeds.findIndex(it => it.name === index)] = await save(index, yaml.dump(feed))
    }
    await writeManifest()
    await expect(stageGithubRelease(source, out, true)).rejects.toThrow()
    await expect(readdir(out)).rejects.toMatchObject({ code: 'ENOENT' })
  },
)

it('resolves each published installer from its public channel', async () => {
  const { source, out } = await fixture()
  await stageGithubRelease(source, out, true)
  const require = createRequire(process.env.DSH_RELEASED_DESKTOP_MANIFEST ?? import.meta.url)
  const { GenericProvider } = require('electron-updater/out/providers/GenericProvider.js') as typeof import('electron-updater/out/providers/GenericProvider.js')
  const { findFile } = require('electron-updater/out/providers/Provider.js') as typeof import('electron-updater/out/providers/Provider.js')
  const paths = new Map<string, string>()
  for (const folder of ['installers', 'updates']) {
    for (const filename of await readdir(join(out, folder))) paths.set('/releases/latest/download/' + filename, join(out, folder, filename))
  }
  const server = createServer((request, response) => {
    const file = paths.get(request.url ?? '')
    if (file === undefined) { response.writeHead(404).end(); return }
    void readFile(file).then((bytes) => { response.end(bytes) }, () => { response.writeHead(500).end() })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const previous = process.env.TEST_UPDATER_ARCH
  try {
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('Missing release fixture port')
    const readAsset = async (url: URL) => {
      expect(url.origin).toBe('https://github.com')
      const path = url.pathname.slice('/Water-Run/deepseek-harness-uncensored'.length)
      const response = await fetch(new URL(path, `http://127.0.0.1:${address.port}`))
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response
    }
    for (const [platform, arch, extension] of [
      ['win32', 'x64', 'exe'], ['darwin', 'arm64', 'dmg'], ['linux', 'x64', 'deb'], ['linux', 'x64', 'rpm'], ['linux', 'arm64', 'deb'],
    ] as const) {
      process.env.TEST_UPDATER_ARCH = arch
      const { channel: packagedChannel, publicUrl: base } = uncensoredUpdateConfig(platform, arch)
      expect(packagedChannel).toBe('latest')
      expect(base).toBe('https://github.com/Water-Run/deepseek-harness-uncensored/releases/latest/download/')
      for (const channel of ['nightly', 'latest']) {
        // Keep the release provider's URL selection and exercise both index and payload requests on loopback.
        const client = Object.create(GenericProvider.prototype) as InstanceType<typeof GenericProvider>
        Object.assign(client, { configuration: { channel }, updater: { channel, isAddNoCacheQuery: false },
          baseUrl: new URL(base), runtimeOptions: { platform },
          httpRequest: async (url: URL) => { expect(url.href.startsWith(base)).toBe(true); return (await readAsset(url)).text() } })
        if (channel === 'nightly') {
          await expect(client.getLatestVersion()).rejects.toThrow('404')
          continue
        }
        const update = await client.getLatestVersion()
        expect(update.version).toBe('2026.1124.0')
        expect(gt(update.version, '2026.1123.0')).toBe(true)
        const file = findFile(client.resolveFiles(update), extension)
        const suffix = (platform === 'darwin' ? 'mac' : platform === 'win32' ? 'win' : 'linux') + '-' + arch + '.' + extension
        expect(file?.url.href).toBe(base + name(suffix))
        const bytes = Buffer.from(await (await readAsset(file!.url)).arrayBuffer())
        expect(createHash('sha512').update(bytes).digest('base64')).toBe(file?.info.sha512)
      }
    }
    for (const index of Object.keys(matrix)) paths.delete('/releases/latest/download/' + index)
    await expect(readAsset(new URL('latest.yml', uncensoredUpdateConfig('win32', 'x64').publicUrl))).rejects.toThrow('404')
  } finally {
    if (previous === undefined) delete process.env.TEST_UPDATER_ARCH
    else process.env.TEST_UPDATER_ARCH = previous
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await closed
  }
})

it('resolves an update from the published feed when the API is rate limited', async () => {
  const sha512 = 'A'.repeat(85) + 'Q=='
  const feed = {
    version: '2026.12.01.0',
    releaseDate: '2026-12-01T08:00:00.000Z',
    files: [{ url: 'https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.12.01.0/DSHU-2026.12.01.0-win-x64.exe', sha512, size: 1024 }],
  }
  const info = feedUpdateInfo(feed, '2026.11.30.0', 'win32', 'x64')
  expect(info?.version).toBe('2026.1201.0')
  expect(info?.releaseDate).toBe('2026-12-01T08:00:00.000Z')
  expect(info?.files.map(file => file.sha512)).toEqual([sha512])
  expect(info).toMatchObject({ path: feed.files[0]?.url, files: feed.files })
})

it('resolves the actual staged indexes and keeps both Linux x64 packages', async () => {
  const { source, out } = await fixture()
  await stageGithubRelease(source, out)
  for (const [index, platform, arch] of [
    ['latest.yml', 'win32', 'x64'], ['latest-linux.yml', 'linux', 'x64'], ['latest-linux-arm64.yml', 'linux', 'arm64'],
    ['latest-mac.yml', 'darwin', 'arm64'],
  ] as const) {
    const document = yaml.load(await readFile(join(out, 'updates', index), 'utf8'))
    const info = feedUpdateInfo(document, '2026.1123.0', platform, arch)
    const base = 'https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v' + version + '/'
    expect(info?.files.map(file => file.url)).toEqual(matrix[index].map(suffix => base + name(suffix)))
  }
})

it('rejects foreign hosts, mismatched tags, duplicate files and unrecognized paths in the update index', () => {
  const installer = name('win-x64.exe')
  const file = { url: installer, sha512: 'A'.repeat(86) + '==', size: 512 }
  const read = (files: typeof file[]) => feedUpdateInfo({ version: '2026.1124.0', files }, '2026.1123.0', 'win32', 'x64')
  for (const url of [
    'https://example.org/releases/download/v' + version + '/' + installer,
    'https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.11.23.0/' + installer,
    '../' + installer, installer + '?source=other',
  ]) expect(() => read([{ ...file, url }])).toThrow('no matching installer')
  expect(() => read([file, file])).toThrow('unexpected release feed file count')
})

it('reports no update when the feed is not newer than the installed build', () => {
  const feed = {
    version: '2026.11.30.0',
    files: [{ url: 'https://github.com/Water-Run/deepseek-harness-uncensored/releases/download/v2026.11.30.0/DSHU-2026.11.30.0-win-x64.exe', sha512: 'A'.repeat(85) + 'Q==', size: 1024 }],
  }
  expect(feedUpdateInfo(feed, '2026.11.30.0', 'win32', 'x64')?.files).toEqual([])
})

it('prefers a separately hashed DMG without changing the legacy ZIP entry', () => {
  const zip = { url: name('mac-arm64.zip'), size: 12, sha512: createHash('sha512').update('zip').digest('base64') }
  const dmg = { url: name('mac-arm64.dmg'), size: 22, sha512: createHash('sha512').update('dmg').digest('base64') }
  const feed = { version, files: [zip] }
  const parse = (doc: object) => feedUpdateInfo(doc, '2026.1123.0', 'darwin', 'arm64')
  expect(parse(feed)).toBeUndefined()
  expect(parse({ ...feed, dshuInstaller: dmg })?.files[0]?.sha512).toEqual(dmg.sha512)
  expect(() => parse({ ...feed, dshuInstaller: zip })).toThrow('no matching installer')
})

it.each([403, 429])('remembers HTTP %i across providers and restarts, independently of the static feed', async (status) => {
  const { source } = await fixture()
  const reset = Math.ceil(Date.now() / 1000) + 3600
  const failed = Object.assign(new Error('HTTP limit\nHeaders: ' + JSON.stringify({
    'retry-after': ['90'], 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset),
  })), { statusCode: status })
  const calls: string[] = []
  let available = false
  const executor = Object.assign(Object.create(ElectronHttpExecutor.prototype) as ElectronHttpExecutor, {
    request(options: { hostname: string }) {
      calls.push(options.hostname)
      if (options.hostname === 'api.github.com') return Promise.reject(failed)
      if (!available) return Promise.reject(new Error('asset unavailable'))
      return Promise.resolve(yaml.dump({ version, files: [{ url: 'test', sha512: 'A'.repeat(86) + '==', size: 10 }] }))
    },
  })
  const client = () => {
    const updater = Object.assign(Object.create(AppUpdater.prototype) as AppUpdater, { currentVersion: new SemVer('2026.1124.0') })
    GithubCooldown.forUpdater(updater, source)
    return createClient({ provider: 'custom', updateProvider: GithubInstallerProvider }, updater,
      { isUseMultipleRangeRequest: false, executor, platform: 'win32' })
  }
  await expect(client().getLatestVersion()).rejects.toMatchObject({ retryAt: reset * 1000 })
  await expect(client().getLatestVersion()).rejects.toBeInstanceOf(UpdateCooldownError)
  available = true
  await expect(client().getLatestVersion()).resolves.toMatchObject({ version: '2026.1124.0' })
  expect(calls).toEqual(['github.com', 'api.github.com', 'github.com', 'github.com'])
})

it('does not repeat limited feed requests or treat quota failures as the latest release', async () => {
  const calls: string[] = []
  const executor = Object.assign(Object.create(ElectronHttpExecutor.prototype) as ElectronHttpExecutor, {
    request(options: { hostname: string }) {
      calls.push(options.hostname)
      return Promise.reject(Object.assign(new Error('limit'), { statusCode: 429, headers: { 'retry-after': '75' } }))
    },
  })
  const updater = Object.assign(Object.create(AppUpdater.prototype) as AppUpdater, { currentVersion: new SemVer('2026.1124.0') })
  const client = createClient({ provider: 'custom', updateProvider: GithubInstallerProvider }, updater,
    { isUseMultipleRangeRequest: false, executor, platform: 'win32' })
  await expect(client.getLatestVersion()).rejects.toBeInstanceOf(UpdateCooldownError)
  await expect(client.getLatestVersion()).rejects.toBeInstanceOf(UpdateCooldownError)
  expect(calls).toEqual(['github.com', 'api.github.com'])
})
