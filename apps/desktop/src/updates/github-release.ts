/** Discover signed-build inputs in the latest public DSHU release. */
import { setTimeout as delay } from 'node:timers/promises'
import { CancellationToken } from 'builder-util-runtime'
import { parseCalendarVersion, runtimeProductVersion } from '@deepseek-ai/dsh-product-version/bootstrap'
import type { CustomPublishOptions, UpdateInfo } from 'builder-util-runtime'
import type { AppUpdater, ResolvedUpdateFileInfo } from 'electron-updater'
import { Provider, type ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider.js'
import { load } from 'js-yaml'
import { gt } from 'semver'
import { z } from 'zod'
import { GithubCooldown, UpdateCooldownError } from './github-cooldown.ts'

const repository = 'Water-Run/deepseek-harness-uncensored'
// The coordinator creates a provider per check. Only share verified REST fallback responses within one updater.
const recent = new WeakMap<AppUpdater, { time: number; raw: string }>()
const releaseSchema = z.object({
  tag_name: z.string(), published_at: z.iso.datetime(), draft: z.literal(false), prerelease: z.literal(false),
  body: z.string().nullable(), assets: z.array(z.object({
    name: z.string(), size: z.number().int().positive(), state: z.string(),
    browser_download_url: z.string(), digest: z.string().nullable().optional(),
  })),
})
const hashes = z.array(z.object({
  name: z.string(), size: z.number().int().positive(),
  sha512: z.string().regex(/^[A-Za-z0-9+/]{85}[AQgw]==$/u), sha256: z.string().regex(/^[a-f0-9]{64}$/u),
}))

/** electron-updater still requires the primary download fields alongside the full file list. */
function updateInfo(version: string, releaseDate: string, files: UpdateInfo['files']) {
  const [primary] = files
  return { version, releaseDate, files, path: primary?.url ?? '', sha512: primary?.sha512 ?? '' }
}

/**
 * Select tag-pinned installer URLs for one GitHub release.
 * @param document - Raw JSON returned by the public latest release endpoint.
 * @param installedVersion - Local runtime version used to exclude downgrades.
 * @param platform - Platform of the installed application.
 * @param arch - Architecture of the installed application.
 * @returns Update metadata for electron-updater, including size and SHA-512 for each target.
 */
export function installerUpdateInfo(document: unknown, installedVersion: string,
  platform: ProviderRuntimeOptions['platform'], arch: string): UpdateInfo {
  const release = releaseSchema.parse(document)
  const version = parseCalendarVersion(release.tag_name.slice(1))
  if (!version || release.tag_name !== 'v' + version.display) throw new Error('desktop update: invalid DSHU release tag')
  if (!gt(version.runtime, runtimeProductVersion(installedVersion))) return updateInfo(version.runtime, release.published_at, [])
  const markers = [...(release.body ?? '').matchAll(/^<!-- dshu-installers-v1 (.+) -->$/gmu)]
  const marker = markers[0]?.[1]
  if (markers.length !== 1 || marker === undefined) throw new Error('desktop update: expected one installer checksum list in the release notes')
  const receipts = hashes.parse(JSON.parse(marker))
  const files = installerNames(version.display, platform, arch).map((name) => {
    const entries = receipts.filter(item => item.name === name)
    const assets = release.assets.filter(item => item.name === name)
    const asset = assets[0], receipt = entries[0]
    const url = 'https://github.com/' + repository + '/releases/download/' + release.tag_name + '/' + name
    if (assets.length !== 1 || entries.length !== 1 || !asset || !receipt || asset.state !== 'uploaded'
      || asset.size !== receipt.size || asset.browser_download_url !== url || asset.digest !== 'sha256:' + receipt.sha256) {
      throw new Error('desktop update: release asset and installer checksums disagree for ' + name)
    }
    return { url, size: receipt.size, sha512: receipt.sha512 }
  })
  const releaseNotes = release.body?.split('## 安装包')[0]?.split('<!--')[0]?.trim()
  return { ...updateInfo(version.runtime, release.published_at, files), ...(releaseNotes ? { releaseNotes } : {}) }
}

/** One installer entry of the release feed electron-builder publishes beside the assets. */
const installerSchema = z.object({
  url: z.string(),
  sha512: z.string().regex(/^[A-Za-z0-9+/]{85}[AQgw]==$/u),
  size: z.number().int().positive(),
})
const feedSchema = z.object({
  version: z.string(),
  files: z.array(installerSchema).min(1),
  dshuInstaller: installerSchema.optional(),
  releaseDate: z.string().optional(),
  releaseNotes: z.string().optional(),
})

/** Canonical installer filenames shared by release metadata and static index checks. */
function installerNames(version: string, platform: ProviderRuntimeOptions['platform'], arch: string): string[] {
  const target = platform === 'darwin' ? 'mac' : platform === 'win32' ? 'win' : 'linux'
  let extensions: string[]
  if (target === 'win' && arch === 'x64') extensions = ['exe']
  else if (target === 'mac' && arch === 'arm64') extensions = ['dmg']
  else if (target === 'linux' && arch === 'x64') extensions = ['deb', 'rpm', 'pacman']
  else if (target === 'linux' && arch === 'arm64') extensions = ['deb', 'pacman']
  else throw new Error('desktop update: unsupported installer target ' + target + '-' + arch)
  return extensions.map(extension => `DSHU-${version}-${target}-${arch}.${extension}`)
}

/**
 * Read one release feed into updater metadata.
 * @param document - Parsed `latest.yml` published with the current release.
 * @param installedVersion - Local runtime version used to exclude downgrades.
 * @param platform - Platform of the installed application.
 * @param arch - Architecture of the installed application.
 * @returns Tag-pinned installers, or undefined for a macOS ZIP-only index that cannot identify a DMG.
 * @throws Error for malformed versions, missing installers, duplicates or mismatched download URLs.
 */
export function feedUpdateInfo(document: unknown, installedVersion: string,
  platform: ProviderRuntimeOptions['platform'], arch: string): UpdateInfo | undefined {
  const feed = feedSchema.parse(document)
  const version = parseCalendarVersion(feed.version)
  if (!version) throw new Error('desktop update: invalid release feed version')
  if (!gt(version.runtime, runtimeProductVersion(installedVersion))) return updateInfo(version.runtime, '', [])
  const base = `https://github.com/${repository}/releases/download/v${version.display}/`
  const names = installerNames(version.display, platform, arch)
  // Older macOS clients use a ZIP. Its digest cannot authenticate the DMG installed by this client.
  const zip = `DSHU-${version.display}-mac-arm64.zip`
  if (platform === 'darwin' && feed.files.length === 1 && feed.files[0]?.url === zip) {
    if (!feed.dshuInstaller) return undefined
    feed.files = [feed.dshuInstaller]
  }
  if (feed.files.length !== names.length) throw new Error('desktop update: unexpected release feed file count')
  const files = names.map((name) => {
    const url = base + name
    const file = feed.files.find(item => item.url === name || item.url === url)
    if (!file) throw new Error('desktop update: release feed has no matching installer for ' + name)
    return { url, sha512: file.sha512, size: file.size }
  })
  return { ...updateInfo(version.runtime, feed.releaseDate ?? '', files), ...(feed.releaseNotes ? { releaseNotes: feed.releaseNotes } : {}) }
}

function transient(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  if ('statusCode' in error && typeof error.statusCode === 'number') {
    return [408, 500, 502, 503, 504].includes(error.statusCode)
  }
  const re = /ERR_(?:CONNECTION|NETWORK|TIMED_OUT|INTERNET|NAME_NOT_RESOLVED|PROXY|TUNNEL)|ETIMEDOUT|ECONNRESET|timed out|fetch failed/iu
  return re.test(error.message)
}

/** Resolve only tag-pinned installers for the checked public release and running platform. */
export class GithubInstallerProvider extends Provider<UpdateInfo> {
  constructor(_options: CustomPublishOptions, private readonly updater: AppUpdater, private readonly runtime: ProviderRuntimeOptions) {
    super({ ...runtime, isUseMultipleRangeRequest: false })
  }

  private async metadata(url: URL, accept: string): Promise<string> {
    const source = url.hostname === 'api.github.com' ? 'api' : 'feed'
    const limits = GithubCooldown.forUpdater(this.updater)
    limits.check(source)
    for (let attempt = 0; ; attempt++) {
      const token = new CancellationToken()
      const timer = setTimeout(() => { token.cancel() }, 15_000)
      try {
        const result = await this.httpRequest(url, { Accept: accept, 'User-Agent': 'DSHU-Desktop-Updater', 'Cache-Control': 'no-cache' }, token)
        if (result == null) throw new Error('desktop update: empty metadata response')
        return result
      } catch (error) {
        const failure = token.cancelled ? new Error('desktop update: metadata request timed out') : error
        const cooldown = limits.observe(source, failure)
        if (cooldown) throw cooldown
        if (source === 'api' || attempt > 0 || !transient(failure)) throw failure
      } finally { clearTimeout(timer); token.dispose() }
      await delay(1000)
    }
  }

  override async getLatestVersion(): Promise<UpdateInfo> {
    const installed = this.updater.currentVersion.version
    const platform = this.runtime.platform
    const index = platform === 'win32' ? 'latest.yml' : platform === 'darwin' ? 'latest-mac.yml'
      : process.arch === 'arm64' ? 'latest-linux-arm64.yml' : 'latest-linux.yml'
    let yaml: string | undefined
    let feedLimit: UpdateCooldownError | undefined
    try {
      yaml = await this.metadata(new URL('https://github.com/' + repository + '/releases/latest/download/' + index), 'application/octet-stream')
    } catch (error) {
      if (!(error instanceof Error)) throw error
      if (error instanceof UpdateCooldownError) feedLimit = error
      // The public API is independent of the release-asset CDN. Validation errors below never use the fallback.
    }
    if (yaml !== undefined) {
      const info = feedUpdateInfo(load(yaml), installed, platform, process.arch)
      if (info) {
        recent.delete(this.updater)
        return info
      }
    }
    const cached = recent.get(this.updater)
    const now = Date.now()
    if (cached && now >= cached.time && now - cached.time < 60_000) {
      return installerUpdateInfo(JSON.parse(cached.raw), installed, platform, process.arch)
    }
    let raw: string
    try {
      raw = await this.metadata(new URL('https://api.github.com/repos/' + repository + '/releases/latest'), 'application/vnd.github+json')
    } catch (error) {
      if (feedLimit && error instanceof UpdateCooldownError) throw new UpdateCooldownError(Math.min(feedLimit.retryAt, error.retryAt))
      throw error
    }
    const info = installerUpdateInfo(JSON.parse(raw), installed, platform, process.arch)
    recent.set(this.updater, { raw, time: Date.now() })
    return info
  }

  override resolveFiles(info: UpdateInfo): ResolvedUpdateFileInfo[] {
    return info.files.map(file => ({ url: new URL(file.url), info: file }))
  }
}
