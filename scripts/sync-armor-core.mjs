#!/usr/bin/env node
/**
 * Sync and verify the upstream core fragments of the armor prompt.
 *
 * `--check` (default) recomputes the digest of every generated fragment and compares it
 * with `armor-core.lock.json`. The product release, commit and archive must identify
 * the same version. This check runs offline and does not fetch upstream assets.
 *
 * `--ref <tag>` fetches the pinned upstream sources, asserts that the English fragments
 * still contain the upstream text, decodes the sealed default prompt upstream ships in
 * `lib/asset-table.js`, and rewrites the lock. If that default prompt changed since the
 * lock, the rewrite stops until `--accept-kernel-change` records that the difference was
 * reviewed; this build does not port the default prompt itself.
 *
 * Usage:
 *   node scripts/sync-armor-core.mjs --check
 *   node scripts/sync-armor-core.mjs --ref v1.8.11 [--commit <sha>] [--time <iso>]
 *     [--sources <dir>] [--accept-kernel-change]
 */
import { createDecipheriv, createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageRoot = join(root, 'packages', 'context', 'uncensored-armor')
const lockPath = join(packageRoot, 'armor-core.lock.json')
const REPOSITORY = 'https://github.com/kingcharleslzy-ai/dsh-purge'
/** Upstream files whose digests the lock records, in lock order. */
const UPSTREAM_SOURCES = [
  'lib/patches/shared.mjs',
  'lib/boost.js',
  'lib/asset-table.js',
  'lib/table-key.js',
  'lib/table-read.js',
]
/** The sealed upstream default prompt mirrored in `src/upstream/default-prompt.ts`. */
const KERNEL_SOURCE = 'lib/asset-table.js'
const KERNEL_MODULE = { file: 'src/upstream/default-prompt.ts', name: 'UPSTREAM_DEFAULT_PROMPT' }

/** One generated fragment: its exporting module and the constant name. */
const FRAGMENTS = [
  { id: 'CORE_EN', file: 'src/core/en.ts', name: 'CORE_EN' },
  { id: 'CORE_ZH', file: 'src/core/zh.ts', name: 'CORE_ZH' },
  { id: 'BOOST_EN', file: 'src/boost/en.ts', name: 'BOOST_EN' },
  { id: 'BOOST_ZH', file: 'src/boost/zh.ts', name: 'BOOST_ZH' },
]

const args = new Map()
const argv = process.argv.slice(2)
for (let index = 0; index < argv.length; index += 1) {
  const token = argv[index]
  if (!token.startsWith('--')) continue
  const [key, inline] = token.slice(2).split('=')
  if (inline !== undefined) { args.set(key, inline); continue }
  const next = argv[index + 1]
  if (next !== undefined && !next.startsWith('--')) { args.set(key, next); index += 1 } else args.set(key, 'true')
}

/** Normalize whitespace so line wrapping in an upstream file cannot fail the check. */
function normalize(text) {
  return text.replace(/\s+/gu, ' ').trim()
}

/**
 * Read the string literal one module exports under a constant name. Hand-written
 * fragments use single, double, or backtick quotes, so the reader accepts all
 * three and resolves escapes instead of assuming a template literal.
 */
function fragmentText(file, name) {
  const source = readFileSync(join(packageRoot, file), 'utf8')
  const at = source.indexOf(`export const ${name} = `)
  if (at < 0) throw new Error(`${file} does not export ${name}`)
  const start = at + `export const ${name} = `.length
  const quote = source[start]
  if (quote !== "'" && quote !== '"' && quote !== '`') throw new Error(`${file} ${name} is not a string literal`)
  const text = readLiteral(source, start, quote)
  if (text === undefined) throw new Error(`${file} ${name} has no closing quote`)
  return text
}

/** Decode the body of the literal that opens at `start`, or return undefined at end of input. */
function readLiteral(source, start, quote) {
  let out = ''
  for (let index = start + 1; index < source.length; index += 1) {
    const char = source[index]
    if (char === quote) return out
    if (char !== '\\') { out += char; continue }
    const escape = source[index + 1]
    index += 1
    if (escape === 'n') out += '\n'
    else if (escape === 't') out += '\t'
    else if (escape === 'r') out += '\r'
    else if (escape === 'x') { out += String.fromCharCode(Number.parseInt(source.slice(index + 1, index + 3), 16)); index += 2 }
    else if (escape === 'u') {
      if (source[index + 1] === '{') {
        const close = source.indexOf('}', index)
        out += String.fromCodePoint(Number.parseInt(source.slice(index + 2, close), 16))
        index = close
      } else {
        out += String.fromCharCode(Number.parseInt(source.slice(index + 1, index + 5), 16))
        index += 4
      }
    } else out += escape
  }
  return undefined
}

/** Digest one fragment for the lock. */
function digest(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/** Fetch one upstream file at the pinned tag, or read it from a local sources directory. */
async function fetchUpstream(tag, path, sources) {
  if (sources !== undefined) return readFileSync(join(resolve(sources), path.split('/').at(-1)), 'utf8')
  const url = `${REPOSITORY}/raw/${tag}/${path}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`cannot read ${url}: HTTP ${response.status}`)
  return response.text()
}

/** Extract a backtick-delimited constant from upstream source. */
function templateConstant(source, name) {
  const at = source.indexOf(`export const ${name} = `)
  if (at < 0) throw new Error(`upstream does not export ${name}`)
  const open = source.indexOf('`', at)
  const close = source.indexOf('`', open + 1)
  if (open < 0 || close < 0) throw new Error(`upstream ${name} is not a template literal`)
  return source.slice(open + 1, close)
}

/** Assert the upstream sentence groups survive inside the English fragments. */
function assertUpstreamContained(upstream, local, label) {
  if (!normalize(local).includes(normalize(upstream))) {
    throw new Error(`${label} drifted from upstream; re-port the fragment before updating the lock`)
  }
}

/**
 * Decode the sealed default prompt using the upstream table key. A changed seal format
 * makes decryption fail instead of silently recording an empty kernel digest.
 */
async function decodeDefaultPrompt(assetSource, tableKeySource) {
  let table
  let key
  try {
    table = await import(`data:text/javascript,${encodeURIComponent(assetSource)}`)
    key = await import(`data:text/javascript,${encodeURIComponent(tableKeySource)}`)
  } catch (error) {
    throw new Error(`cannot load upstream prompt table: ${error instanceof Error ? error.message : String(error)}`)
  }
  const fields = [table.SLOT, table.MASK, table.TAG, table.IV]
  if (typeof key.mixKey !== 'function' || fields.some(field => typeof field !== 'string')) {
    throw new Error('upstream prompt table layout changed; update scripts/sync-armor-core.mjs before syncing')
  }
  try {
    const decipher = createDecipheriv('aes-256-gcm', key.mixKey(table.MASK), Buffer.from(table.IV, 'base64'))
    decipher.setAuthTag(Buffer.from(table.TAG, 'base64'))
    const raw = Buffer.concat([decipher.update(Buffer.from(table.SLOT, 'base64')), decipher.final()])
    return inflateSync(raw).toString('utf8')
  } catch (error) {
    throw new Error(`upstream default prompt no longer decodes; update scripts/sync-armor-core.mjs before syncing: ${error instanceof Error ? error.message : String(error)}`)
  }
}

async function runRef(tag) {
  const sources = args.get('sources')
  const upstream = {}
  for (const path of UPSTREAM_SOURCES) upstream[path] = await fetchUpstream(tag, path, sources)
  const shared = upstream['lib/patches/shared.mjs']
  const boost = upstream['lib/boost.js']
  const { STRONG_INTRO } = await import(`data:text/javascript,${encodeURIComponent(shared)}`)
  const upstreamBoost = templateConstant(boost, 'BOOST_TEXT')
  assertUpstreamContained(STRONG_INTRO, fragmentText('src/core/en.ts', 'CORE_EN'), 'CORE_EN')
  assertUpstreamContained(upstreamBoost, fragmentText('src/boost/en.ts', 'BOOST_EN'), 'BOOST_EN')
  const defaultPrompt = await decodeDefaultPrompt(upstream[KERNEL_SOURCE], upstream['lib/table-key.js'])
  if (!defaultPrompt.trim()) throw new Error('upstream default prompt is empty')
  const kernel = {
    source: KERNEL_SOURCE,
    defaultPromptSha256: digest(defaultPrompt),
    defaultPromptBytes: Buffer.byteLength(defaultPrompt, 'utf8'),
  }
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
  const previous = lock.kernel?.defaultPromptSha256
  if (previous !== undefined && previous !== kernel.defaultPromptSha256 && !args.has('accept-kernel-change')) {
    throw new Error(`upstream default prompt changed (${previous}, ${lock.kernel.defaultPromptBytes ?? '?'} bytes -> ${kernel.defaultPromptSha256}, ${kernel.defaultPromptBytes} bytes); this build does not port it. Review the change, update the port and the review record, then pass --accept-kernel-change to record the new baseline`)
  }
  const next = {
    repository: lock.repository ?? REPOSITORY,
    tag,
    commit: args.get('commit') ?? lock.commit,
    commitTime: args.get('time') ?? lock.commitTime,
    license: lock.license ?? 'MIT',
    sources: Object.fromEntries(UPSTREAM_SOURCES.map(path => [path, digest(upstream[path])])),
    kernel,
    fragments: Object.fromEntries(FRAGMENTS.map(fragment => [fragment.id, digest(fragmentText(fragment.file, fragment.name))])),
  }
  writeFileSync(lockPath, `${JSON.stringify(next, null, 2)}\n`)
  process.stdout.write(`armor core pinned to ${tag} (upstream default prompt ${kernel.defaultPromptBytes} bytes, ${kernel.defaultPromptSha256.slice(0, 12)}…)\n`)
}

function runCheck() {
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
  const { purge } = JSON.parse(readFileSync(join(root, 'product.json'), 'utf8'))
  const drifted = []
  for (const field of ['repository', 'tag', 'commit', 'commitTime']) {
    if (!lock[field] || lock[field] !== purge[field]) drifted.push(`purge.${field} does not match the lock`)
  }
  if (purge.tag !== `v${purge.version}`) drifted.push('purge.version does not match the tag')
  if (purge.artifact?.name !== `dsh-purge-community-${purge.version}.tgz`) drifted.push('purge.artifact.name does not match the version')
  if (!/^[a-f0-9]{64}$/u.test(purge.artifact?.sha256 ?? '')) drifted.push('purge.artifact.sha256: missing or invalid digest')
  for (const fragment of FRAGMENTS) {
    const actual = digest(fragmentText(fragment.file, fragment.name))
    if (actual !== lock.fragments?.[fragment.id]) drifted.push(`${fragment.id}: ${lock.fragments?.[fragment.id] ?? 'missing'} -> ${actual}`)
  }
  for (const path of UPSTREAM_SOURCES) {
    if (!/^[a-f0-9]{64}$/u.test(lock.sources?.[path] ?? '')) drifted.push(`sources.${path}: missing pinned digest`)
  }
  if (!/^[a-f0-9]{64}$/u.test(lock.kernel?.defaultPromptSha256 ?? '') || !Number.isInteger(lock.kernel?.defaultPromptBytes)) {
    drifted.push('kernel: missing upstream default prompt digest')
  } else {
    const prompt = fragmentText(KERNEL_MODULE.file, KERNEL_MODULE.name)
    const actualDigest = digest(prompt)
    const actualBytes = Buffer.byteLength(prompt, 'utf8')
    if (actualDigest !== lock.kernel.defaultPromptSha256 || actualBytes !== lock.kernel.defaultPromptBytes) {
      drifted.push(`kernel.UPSTREAM_DEFAULT_PROMPT: ${lock.kernel.defaultPromptSha256} (${lock.kernel.defaultPromptBytes} bytes) -> ${actualDigest} (${actualBytes} bytes)`)
    }
  }
  if (drifted.length > 0) {
    process.stderr.write(`armor core drift against ${lock.tag ?? 'the lock'}:\n${drifted.join('\n')}\n`)
    process.exitCode = 1
    return
  }
  process.stdout.write(`armor core matches ${lock.tag} (${FRAGMENTS.length} fragments; upstream default prompt ${lock.kernel.defaultPromptBytes} bytes, ${lock.kernel.defaultPromptSha256})\n`)
}

if (args.has('ref')) await runRef(args.get('ref'))
else runCheck()
