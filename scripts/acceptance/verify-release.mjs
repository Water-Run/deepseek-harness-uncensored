#!/usr/bin/env node
/**
 * Verify a published DSHU release against the updater's contract.
 *
 * Use --from with the original collection to compare every GitHub digest, including
 * the auxiliary files, before accepting the release. Without it only the five installer
 * receipts, index contents, and public file metadata are available.
 *
 * Usage:
 *   node scripts/acceptance/verify-release.mjs --tag v2026.12.12.0 [--from <collected>] [--repo Water-Run/deepseek-harness-uncensored]
 *
 * Environment:
 *   GITHUB_TOKEN  Optional; without it `gh` must be authenticated.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { blockmaps, exactNames, feeds, installers, manifestSchema, verifyReleaseFeed, verifyVisibleHashes } from '../../apps/desktop/scripts/release-layout.ts'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    tag: { type: 'string' },
    from: { type: 'string' },
    repo: { type: 'string', default: 'Water-Run/deepseek-harness-uncensored' },
  },
})
if (values.tag === undefined) throw new Error('usage: node scripts/acceptance/verify-release.mjs --tag v<version>')
const tag = values.tag
const repo = values.repo
const display = tag.replace(/^v/u, '')
const failures = []
const pass = (name, detail) => console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
const fail = (name, detail) => {
  failures.push(name)
  console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
}

/** Read one release from the GitHub API through gh, so no token handling is duplicated. */
function release() {
  const raw = execFileSync('gh', ['api', `repos/${repo}/releases/tags/${tag}`], {
    encoding: 'utf8',
    env: { ...process.env, GH_PAGER: '' },
  })
  const parsed = JSON.parse(raw)
  return {
    title: parsed.name,
    draft: parsed.draft,
    prerelease: parsed.prerelease,
    body: parsed.body ?? '',
    assets: parsed.assets.map(asset => ({ id: asset.id, name: asset.name, size: asset.size, digest: asset.digest, state: asset.state })),
  }
}

const data = release()

// 1. Naming and state follow the previous releases.
if (data.title === `DSHU ${display}`) pass('release title', data.title)
else fail('release title', `${JSON.stringify(data.title)} should be "DSHU ${display}"`)
if (!data.draft && !data.prerelease) pass('release published', 'draft=false, prerelease=false')
else fail('release published', `draft=${data.draft}, prerelease=${data.prerelease}`)

const name = suffix => `DSHU-${display}-${suffix}`
const installerNames = installers.map(([suffix]) => name(suffix))
const zip = name('mac-arm64.zip')
const expected = [...installerNames, zip, ...blockmaps.map(name), ...Object.keys(feeds)]
const assets = new Map(data.assets.map(asset => [asset.name, asset]))
exactNames(data.assets.map(asset => asset.name), expected, 'assets')
pass('asset set', `${assets.size} assets`)
const incomplete = data.assets.filter(asset => asset.state !== 'uploaded' || !(asset.size > 0) || !/^sha256:[0-9a-f]{64}$/u.test(asset.digest))
if (incomplete.length) fail('assets uploaded', incomplete.map(asset => asset.name).join(', '))
else pass('assets uploaded', `${assets.size} complete`)

const markers = [...data.body.matchAll(/^<!-- dshu-installers-v1 (.+) -->$/gmu)]
if (markers.length !== 1) throw new Error('Expected one installer checksum table in the release body')
const receipts = JSON.parse(markers[0][1])
exactNames(receipts.map(item => item.name), installerNames, 'installer checksums')
const files = new Map()
for (const file of receipts) {
  const asset = assets.get(file.name)
  if (asset.size !== file.size || asset.digest !== 'sha256:' + file.sha256 || !/^[A-Za-z0-9+/]{85}[AQgw]==$/u.test(file.sha512)) {
    throw new Error(`Installer checksum or size mismatch for ${file.name}`)
  }
  files.set(file.name, file)
}
verifyVisibleHashes(data.body, receipts)
pass('checksum table matches assets', `${receipts.length} receipts`)

const updateZip = { size: assets.get(zip).size }
if (values.from) {
  const manifest = manifestSchema.parse(JSON.parse(readFileSync(join(values.from, 'RELEASE-MANIFEST.json'), 'utf8')))
  if (manifest.version !== display) throw new Error('Collection version differs from release tag')
  const local = [...manifest.artifacts, ...manifest.auxiliary, ...manifest.feeds]
  exactNames(local.map(entry => entry.name), expected, 'local collection')
  for (const entry of local) {
    const asset = assets.get(entry.name)
    if (asset.size !== entry.bytes || asset.digest !== 'sha256:' + entry.sha256.toLowerCase()) {
      throw new Error('Published asset differs from the collection: ' + entry.name)
    }
  }
  const sha256 = createHash('sha256'), sha512 = createHash('sha512')
  for await (const bytes of createReadStream(join(values.from, zip))) {
    sha256.update(bytes)
    sha512.update(bytes)
  }
  if ('sha256:' + sha256.digest('hex') !== assets.get(zip).digest) throw new Error('The local update ZIP has changed')
  updateZip.sha512 = sha512.digest('base64')
  pass('published assets match the local collection', values.from)
} else {
  console.log('NOTE  No --from directory: local blockmap and ZIP digests were not compared.')
}
files.set(zip, updateZip)
for (const channel of Object.keys(feeds)) {
  try {
    const asset = assets.get(channel)
    const buffer = execFileSync('gh', ['api', '-H', 'Accept: application/octet-stream', `repos/${repo}/releases/assets/${asset.id}`], {
      env: { ...process.env, GH_PAGER: '' },
    })
    if (buffer.length !== asset.size || 'sha256:' + createHash('sha256').update(buffer).digest('hex') !== asset.digest) {
      throw new Error('Downloaded update index differs from GitHub metadata')
    }
    const downloads = verifyReleaseFeed(display, channel, buffer.toString('utf8'), files)
    pass(`channel ${channel}`, downloads.join(', '))
  } catch (error) {
    fail(`channel ${channel}`, error instanceof Error ? error.message : String(error))
  }
}

console.log(`\n${failures.length === 0 ? 'published release checks passed' : `${failures.length} check(s) failed`}`)
process.exitCode = failures.length === 0 ? 0 : 1
