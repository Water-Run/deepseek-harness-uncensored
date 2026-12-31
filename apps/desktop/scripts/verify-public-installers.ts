/** Compare staged installers with the client-visible GitHub response and the printed checksums. */
import { readdir, readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { z } from 'zod'
import { installerUpdateInfo } from '../src/updates/github-release.ts'
import { blockmaps, exactNames, feeds, releaseInstallers, verifyReleaseFeed, verifyReleaseFile, verifyVisibleHashes } from './release-layout.ts'

/**
 * Read the same installer metadata as each installed platform and verify the staged files.
 * @param directory - Upload directory created by deliver:github.
 * @param document - GitHub releases/latest JSON response.
 * @returns The checked installer names and sizes for the command-line report.
 */
export async function verifyPublicInstallers(directory: string, document: unknown) {
  const release = z.object({
    tag_name: z.string(), body: z.string(), assets: z.array(z.object({
      name: z.string(), digest: z.string().regex(/^sha256:[a-f0-9]{64}$/u), state: z.literal('uploaded'), size: z.number().int().positive(),
    })),
  }).parse(document)
  const files = new Map<string, { size: number; sha512: string }>()
  for (const [platform, arch] of [['win32', 'x64'], ['darwin', 'arm64'], ['linux', 'x64'], ['linux', 'arm64']] as const) {
    for (const file of installerUpdateInfo(document, '0.0.0', platform, arch).files) {
      if (file.size === undefined) throw new Error('Expected a published installer size')
      files.set(basename(new URL(file.url).pathname), { size: file.size, sha512: file.sha512 })
    }
  }
  const name = (suffix: string) => 'DSHU-' + release.tag_name.slice(1) + '-' + suffix
  const published = release.assets.map(asset => asset.name)
  const expected = releaseInstallers(published, release.tag_name.slice(1)).map(([suffix]) => name(suffix))
  // The Android client reads its entry from the same checksum list the desktop clients parsed above.
  const marker = /^<!-- dshu-installers-v1 (.+) -->$/mu.exec(release.body)?.[1] ?? '[]'
  for (const file of z.array(z.object({ name: z.string(), size: z.number(), sha512: z.string() })).parse(JSON.parse(marker))) {
    if (expected.includes(file.name) && !files.has(file.name)) files.set(file.name, file)
  }
  exactNames([...files.keys()], expected, 'client installers')
  const updates = [...blockmaps.map(name), ...Object.keys(feeds)]
  exactNames(published, [...expected, ...updates], 'published assets')

  const root = join(directory, 'installers')
  const local = await readdir(root, { withFileTypes: true })
  if (local.length !== files.size || local.some(entry => !entry.isFile() || !files.has(entry.name))) {
    throw new Error('Local installer names differ from GitHub ' + release.tag_name)
  }
  const checked = []
  const updateDir = join(directory, 'updates')
  exactNames(await readdir(updateDir), updates, 'local update files')
  for (const { name: filename, size, digest } of release.assets) {
    const file = files.get(filename)
    const sha256 = digest.slice('sha256:'.length)
    const sha512 = await verifyReleaseFile(file ? root : updateDir, { name: filename, bytes: size, sha256 })
    if (file) {
      if (sha512 !== file.sha512) throw new Error('Local installer bytes differ from GitHub metadata for ' + filename)
      checked.push({ name: filename, size, sha256 })
    } else if (Object.hasOwn(feeds, filename)) {
      verifyReleaseFeed(release.tag_name.slice(1), filename, await readFile(join(updateDir, filename), 'utf8'), files)
    }
  }
  verifyVisibleHashes(release.body, checked)
  return checked
}
