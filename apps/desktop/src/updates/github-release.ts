/** Discover signed-build inputs in the latest public DSHU release. */
import { parseCalendarVersion, runtimeProductVersion } from '@deepseek-ai/dsh-product-version/bootstrap'
import type { CustomPublishOptions, UpdateInfo } from 'builder-util-runtime'
import type { AppUpdater, ResolvedUpdateFileInfo } from 'electron-updater'
import { Provider, type ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider.js'
import { load } from 'js-yaml'
import { gt } from 'semver'
import { z } from 'zod'

const repository = 'Water-Run/deepseek-harness-uncensored'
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
  return updateInfo(version.runtime, release.published_at, files)
}

/** One installer entry of the release feed electron-builder publishes beside the assets. */
const feedSchema = z.object({
  version: z.string(),
  files: z.array(z.object({
    url: z.string(),
    sha512: z.string().regex(/^[A-Za-z0-9+/]{85}[AQgw]==$/u),
    size: z.number().int().positive(),
  })).min(1),
})

/** Canonical installer filenames shared by release metadata and static index checks. */
function installerNames(version: string, platform: ProviderRuntimeOptions['platform'], arch: string): string[] {
  const target = platform === 'darwin' ? 'mac' : platform === 'win32' ? 'win' : 'linux'
  let extensions: string[]
  if (target === 'win' && arch === 'x64') extensions = ['exe']
  else if (target === 'mac' && arch === 'arm64') extensions = ['dmg']
  else if (target === 'linux' && arch === 'x64') extensions = ['deb', 'rpm', 'AppImage']
  else if (target === 'linux' && arch === 'arm64') extensions = ['deb']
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
  if (platform === 'darwin' && feed.files.length === 1 && feed.files[0]?.url === zip) return undefined
  if (feed.files.length !== names.length) throw new Error('desktop update: unexpected release feed file count')
  const files = names.map((name) => {
    const url = base + name
    const file = feed.files.find(item => item.url === name || item.url === url)
    if (!file) throw new Error('desktop update: release feed has no matching installer for ' + name)
    return { url, sha512: file.sha512, size: file.size }
  })
  return updateInfo(version.runtime, '', files)
}

/** Download and read the release feed, which is served without the REST API quota. */
async function fetchFeedUpdateInfo(installedVersion: string,
  platform: ProviderRuntimeOptions['platform'], arch: string): Promise<UpdateInfo | undefined> {
  const feedName = platform === 'win32' ? 'latest.yml' : platform === 'darwin' ? 'latest-mac.yml' : `latest-linux${arch === 'arm64' ? '-arm64' : ''}.yml`
  const response = await fetch('https://github.com/' + repository + '/releases/latest/download/' + feedName,
    { headers: { 'User-Agent': 'DSHU-Desktop-Updater' } })
  if (!response.ok) throw new Error(`desktop update: release feed responded ${response.status}`)
  return feedUpdateInfo(load(await response.text()), installedVersion, platform, arch)
}

/** Resolve only tag-pinned installers for the checked public release and running platform. */
export class GithubInstallerProvider extends Provider<UpdateInfo> {
  constructor(_options: CustomPublishOptions, private readonly updater: AppUpdater, private readonly runtime: ProviderRuntimeOptions) {
    super({ ...runtime, isUseMultipleRangeRequest: false })
  }

  override async getLatestVersion(): Promise<UpdateInfo> {
    const installed = this.updater.currentVersion.version
    let raw: string | null
    try {
      const url = new URL('https://api.github.com/repos/' + repository + '/releases/latest')
      raw = await this.httpRequest(url, { Accept: 'application/vnd.github+json', 'User-Agent': 'DSHU-Desktop-Updater' })
    } catch (error) {
      // The release feed is a static asset: GitHub serves it without the REST
      // API's per-address quota, so a rate-limited check still resolves.
      const info = await fetchFeedUpdateInfo(installed, this.runtime.platform, process.arch)
      if (info !== undefined) return info
      throw error
    }
    // A response with an invalid checksum must fail even if a second source is available.
    return installerUpdateInfo(JSON.parse(raw ?? 'null'), installed, this.runtime.platform, process.arch)
  }

  override resolveFiles(info: UpdateInfo): ResolvedUpdateFileInfo[] {
    return info.files.map(file => ({ url: new URL(file.url), info: file }))
  }
}
