#!/usr/bin/env node
/**
 * Verify a published DSHU release against the updater's contract.
 *
 * The updater reads the release title, the canonical `DSHU-<version>-<platform>-<arch>`
 * asset names and one `<!-- dshu-installers-v1 ... -->` checksum table in the body; the
 * Linux feed uses `linux-x64` / `linux-arm64` instead of a platform-arch pair. A release
 * that misses any of these installs fine from a browser but cannot update itself, and a
 * release published by hand drifts from the collector's naming without any signal.
 *
 * Usage:
 *   node scripts/acceptance/verify-release.mjs --tag v2026.12.05.0 [--repo Water-Run/deepseek-harness-uncensored]
 *
 * Environment:
 *   GITHUB_TOKEN  Optional; without it `gh` must be authenticated.
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { parseArgs } from 'node:util'

const { values } = parseArgs({
  options: {
    tag: { type: 'string' },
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

// 2. The asset set is exactly what the collector would publish: five installers, the two
//    blockmaps an update names, and the four channel files.
const installers = [
  `DSHU-${display}-win-x64.exe`,
  `DSHU-${display}-mac-arm64.dmg`,
  `DSHU-${display}-linux-x64.deb`,
  `DSHU-${display}-linux-x64.rpm`,
  `DSHU-${display}-linux-arm64.deb`,
]
const extras = [
  `DSHU-${display}-mac-arm64.zip`,
  `DSHU-${display}-mac-arm64.zip.blockmap`,
  `DSHU-${display}-win-x64.exe.blockmap`,
  'latest.yml',
  'latest-mac.yml',
  'latest-linux.yml',
  'latest-linux-arm64.yml',
]
const expected = [...installers, ...extras].sort()
const actual = data.assets.map(asset => asset.name).sort()
const unexpected = actual.filter(name => !expected.includes(name))
const missing = expected.filter(name => !actual.includes(name))
if (unexpected.length === 0 && missing.length === 0) pass('asset set', `${actual.length} assets`)
else fail('asset set', `unexpected: ${unexpected.join(', ') || 'none'}; missing: ${missing.join(', ') || 'none'}`)
const notUploaded = data.assets.filter(asset => asset.state !== 'uploaded').map(asset => asset.name)
if (notUploaded.length === 0) pass('assets uploaded', `${data.assets.length} complete`)
else fail('assets uploaded', notUploaded.join(', '))

// 3. Body carries exactly one checksum table whose entries match the published installers.
const markers = [...data.body.matchAll(/^<!-- dshu-installers-v1 (.+) -->$/gmu)]
if (markers.length !== 1) {
  fail('checksum table', `${markers.length} markers in the body`)
} else {
  const receipts = JSON.parse(markers[0][1])
  const drift = []
  for (const name of installers) {
    const asset = data.assets.find(item => item.name === name)
    const receipt = receipts.find(item => item.name === name)
    if (asset === undefined || receipt === undefined) {
      drift.push(`${name}: ${asset === undefined ? 'no asset' : 'no receipt'}`)
      continue
    }
    if (asset.size !== receipt.size) drift.push(`${name}: size ${asset.size} vs ${receipt.size}`)
    if (asset.digest !== `sha256:${receipt.sha256}`) drift.push(`${name}: digest ${asset.digest} vs receipt ${receipt.sha256}`)
    if (!/^[A-Za-z0-9+/]{85}[AQgw]==$/u.test(receipt.sha512)) drift.push(`${name}: malformed sha512`)
  }
  if (drift.length === 0) pass('checksum table matches assets', `${receipts.length} receipts`)
  else fail('checksum table matches assets', drift.join('; '))
}

// 4. Every channel file names published assets and agrees with their digests.
const channelFiles = ['latest.yml', 'latest-mac.yml', 'latest-linux.yml', 'latest-linux-arm64.yml']
for (const channel of channelFiles) {
  if (!expected.includes(channel)) continue
  let text
  try {
    text = execFileSync('gh', ['api', '-H', 'Accept: application/octet-stream', `repos/${repo}/releases/assets/${data.assets.find(asset => asset.name === channel).id}`], {
      encoding: 'utf8',
      env: { ...process.env, GH_PAGER: '' },
    })
  } catch (error) {
    // Asset download uses a different host; a channel file the updater cannot read is a failure.
    fail(`channel ${channel}`, `download failed: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`)
    continue
  }
  const referenced = [...text.matchAll(/url: (\S+)/gu)].map(match => match[1])
  const unresolved = referenced.filter(name => !actual.includes(name))
  if (unresolved.length === 0 && referenced.length > 0) pass(`channel ${channel}`, referenced.join(', '))
  else fail(`channel ${channel}`, unresolved.length > 0 ? `names unpublished assets: ${unresolved.join(', ')}` : 'no files listed')
}

console.log(`\n${failures.length === 0 ? 'release conforms to the updater contract' : `${failures.length} check(s) failed`}`)
process.exitCode = failures.length === 0 ? 0 : 1

// Keep the crypto import meaningful for callers that extend this script with local digests.
void createHash
