/** Asset names and channel checks shared by local staging and published releases. */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { parseCalendarVersion } from '@deepseek-ai/dsh-product-version/bootstrap'
import yaml from 'js-yaml'
import { z } from 'zod'

/** Desktop installers every release publishes, in the order displayed in the download table. */
const installers = [
  ['win-x64.exe', 'Windows x64'],
  ['mac-arm64.dmg', 'macOS Apple 芯片'],
  ['linux-x64.deb', 'Linux x64 · DEB'],
  ['linux-x64.rpm', 'Linux x64 · RPM'],
  ['linux-arm64.deb', 'Linux arm64 · DEB'],
] as const

/** Installers a release may add. Their updater reads the checksum list, so they have no update index. */
const optionalInstallers = [['android-arm64.apk', 'Android arm64']] as const

/**
 * Select the installers one release must publish.
 * @param names - Collected or published filenames.
 * @param display - Public product version.
 * @returns Suffix and label of every desktop installer, then of each optional installer that is present.
 */
export function releaseInstallers(names: readonly string[], display: string): readonly (readonly [string, string])[] {
  return [...installers, ...optionalInstallers.filter(([suffix]) => names.includes(`DSHU-${display}-${suffix}`))]
}

/** Payloads listed in each platform's update index. */
export const feeds = {
  'latest.yml': ['win-x64.exe'],
  'latest-mac.yml': ['mac-arm64.dmg'],
  'latest-linux.yml': ['linux-x64.deb', 'linux-x64.rpm'],
  'latest-linux-arm64.yml': ['linux-arm64.deb'],
}

/** Only the Windows installer uses a separately published block map. */
export const blockmaps = ['win-x64.exe.blockmap'] as const

/** File identity from the collector before upload. */
const receipt = z.object({ name: z.string(), bytes: z.number().int().positive(), sha256: z.string().regex(/^[a-f\d]{64}$/iu) })

/** Collector output required for staging and optional post-upload comparison. */
export const manifestSchema = z.object({
  schemaVersion: z.literal(1), kind: z.literal('release-manifest'), version: z.string(),
  artifacts: z.array(receipt), auxiliary: z.array(receipt).default([]), feeds: z.array(receipt).default([]),
})

const feedFile = z.object({
  url: z.string(), size: z.number().int().positive(), sha512: z.string().regex(/^[A-Za-z0-9+/]{85}[AQgw]==$/u),
})
const feedSchema = z.object({
  version: z.string(),
  files: z.array(feedFile),
  releaseDate: z.string().optional(), releaseNotes: z.string().optional(),
  dshuInstaller: z.never().optional(),
  path: z.string(), sha512: z.string(), packages: z.never().optional(),
})

/**
 * Verify a local file against a receipt and calculate its update digest in the same pass.
 * @param directory - Directory containing the validated release filenames.
 * @param file - Expected size and SHA-256 from the collector or GitHub.
 * @returns Base64 SHA-512 of the checked bytes.
 */
export async function verifyReleaseFile(directory: string, file: z.infer<typeof receipt>): Promise<string> {
  const path = join(directory, file.name)
  const info = await lstat(path)
  if (!info.isFile() || info.size !== file.bytes) throw new Error(`GitHub release: unexpected file size for ${file.name}`)
  const sha256 = createHash('sha256'), sha512 = createHash('sha512')
  for await (const chunk of createReadStream(path)) { sha256.update(chunk as Buffer); sha512.update(chunk as Buffer) }
  if (sha256.digest('hex') !== file.sha256.toLowerCase()) throw new Error(`GitHub release: SHA-256 differs for ${file.name}`)
  return sha512.digest('base64')
}

/**
 * Reject missing, duplicate and unexpected files.
 * @param actual - Collected or published names.
 * @param expected - Complete names required for this release.
 * @param subject - Asset group for diagnostics.
 */
export function exactNames(actual: readonly string[], expected: readonly string[], subject: string): void {
  if (actual.length !== expected.length || new Set(actual).size !== expected.length || expected.some(name => !actual.includes(name))) {
    throw new Error(`GitHub release: expected ${subject} [${expected.join(', ')}]; received [${actual.join(', ')}]`)
  }
}

/**
 * Check the legacy path and every advertised download against the release payloads.
 * @param display - Public product version.
 * @param index - Published YAML filename.
 * @param contents - Untrusted channel metadata.
 * @param files - Payload sizes and SHA-512 digests, keyed by release name.
 * @returns The names resolved in this index.
 */
export function verifyReleaseFeed(
  display: string, index: string, contents: string,
  files: ReadonlyMap<string, { size: number; sha512: string }>,
): string[] {
  const version = parseCalendarVersion(display)
  const suffixes = Object.entries(feeds).find(([key]) => key === index)?.[1]
  if (!version || version.display !== display || !suffixes) throw new Error('GitHub release: unexpected version or index ' + index)
  const info = feedSchema.parse(yaml.load(contents))
  const names = info.files.map(file => file.url)
  exactNames(names, suffixes.map(suffix => `DSHU-${display}-${suffix}`), index)
  if (info.version !== version.runtime || !info.files.some(file => file.url === info.path && file.sha512 === info.sha512)) {
    throw new Error(`GitHub release: invalid version or legacy path/digest in ${index}`)
  }
  for (const file of info.files) {
    const target = files.get(file.url)
    if (target?.size !== file.size || target.sha512 !== file.sha512) {
      throw new Error(`GitHub release: invalid size or SHA-512 for ${file.url} in ${index}`)
    }
  }
  return names
}

/**
 * Verify each installer checksum shown to readers independently of the machine-readable comment.
 * @param body - Public release notes.
 * @param receipts - Installer names and verified SHA-256 digests.
 */
export function verifyVisibleHashes(body: string, receipts: readonly { name: string; sha256: string }[]): void {
  const published = new Map<string, string>()
  const visible = body.replace(/<!--[\s\S]*?-->/gu, '')
  for (const [, digest, name] of visible.matchAll(/^([a-f0-9]{64})  (DSHU-[\w.-]+)\r?$/gimu)) {
    if (!name || !digest || !receipts.some(file => file.name === name)) continue
    if (published.has(name)) throw new Error('Repeated public SHA-256 for ' + name)
    published.set(name, digest.toLowerCase())
  }
  for (const { name, sha256 } of receipts) {
    if (published.get(name) !== sha256) throw new Error('Missing or incorrect public SHA-256 for ' + name)
  }
}
