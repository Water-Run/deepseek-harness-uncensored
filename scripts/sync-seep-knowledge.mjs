#!/usr/bin/env node
/**
 * Sync and verify the vendored Seep knowledge text.
 *
 * `--check` (default) recomputes the digest of every vendored file and compares it with
 * `seep-knowledge.lock.json`. It needs no network, so a build can pin the text.
 *
 * `--ref <ref>` reads the upstream sources at that ref, rewrites the vendored files, and
 * rewrites the lock with the resolved commit and per-file digests. `--sources <dir>` reads
 * them from a local checkout instead of the network.
 *
 * Only plain Markdown and the upstream license texts are vendored: no scripts, no MCP
 * servers, and no binary toolchains. Files this run does not write are never deleted; the
 * run reports them and `--check` keeps failing until an operator removes them.
 *
 * Usage:
 *   node scripts/sync-seep-knowledge.mjs --check
 *   node scripts/sync-seep-knowledge.mjs --ref main
 *   node scripts/sync-seep-knowledge.mjs --ref main --sources <checkout>
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageRoot = join(root, 'packages', 'skill', 'seep-knowledge')
const lockPath = join(packageRoot, 'seep-knowledge.lock.json')
const REPOSITORY = 'https://github.com/angusdevgo/Seep-Reverse-Lab'
const API = 'https://api.github.com/repos/angusdevgo/Seep-Reverse-Lab'
const EXTENSION = '.md'
/** Parallel raw downloads; the upstream tree is small enough that this stays polite. */
const DOWNLOAD_CONCURRENCY = 8

/** Vendored directories: upstream path, local directory, and whether nested folders are taken. */
const ROOTS = [
  { upstream: 'Tool/mcp/Tool/reverselab/kb', local: 'assets/kb', recursive: true },
  { upstream: 'Tool/skill/softseep/references', local: 'assets/softseep', recursive: false },
  { upstream: 'Tool/skill/exe-reverse/references', local: 'assets/exe-reverse', recursive: false },
]

/** Upstream license texts kept beside the vendored content. */
const LICENSES = [
  { upstream: 'LICENSE', local: 'assets/licenses/seep-reverse-lab-GPL-3.0.txt' },
  { upstream: 'Tool/mcp/Tool/reverselab/LICENSE', local: 'assets/licenses/reverselab-kb-GPL-3.0.txt' },
  { upstream: 'Tool/skill/exe-reverse/LICENSE', local: 'assets/licenses/exe-reverse-MIT.txt' },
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

/** Digest one file's bytes for the lock. */
function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

/** List the Markdown files under one directory as POSIX paths relative to it. */
function listMarkdown(directory, recursive) {
  if (!existsSync(directory)) return []
  const found = []
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.isDirectory()) {
      if (recursive) found.push(...listMarkdown(join(directory, entry.name), true).map(path => posix.join(entry.name, path)))
      continue
    }
    if (entry.name.endsWith(EXTENSION)) found.push(entry.name)
  }
  return found
}

/** Map one upstream path to its local path, or undefined when the path is not vendored. */
function localPathFor(upstreamPath) {
  const license = LICENSES.find(entry => entry.upstream === upstreamPath)
  if (license !== undefined) return license.local
  for (const entry of ROOTS) {
    const prefix = `${entry.upstream}/`
    if (!upstreamPath.startsWith(prefix)) continue
    const relative = upstreamPath.slice(prefix.length)
    if (!relative.endsWith(EXTENSION)) continue
    if (!entry.recursive && relative.includes('/')) continue
    return posix.join(entry.local, relative)
  }
  return undefined
}

/** Read the pinned upstream files from a local checkout. */
function readSources(directory) {
  const commit = execFileSync('git', ['-C', directory, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const commitTime = execFileSync('git', ['-C', directory, 'show', '-s', '--format=%cI', 'HEAD'], { encoding: 'utf8' }).trim()
  const files = new Map()
  for (const entry of ROOTS) {
    for (const relative of listMarkdown(join(directory, entry.upstream), entry.recursive)) {
      const upstreamPath = posix.join(entry.upstream, relative)
      files.set(upstreamPath, readFileSync(join(directory, upstreamPath)))
    }
  }
  for (const entry of LICENSES) files.set(entry.upstream, readFileSync(join(directory, entry.upstream)))
  return { commit, commitTime, files }
}

/** Fetch one JSON document from the GitHub API. */
async function fetchJson(url) {
  const response = await fetch(url, { headers: { accept: 'application/vnd.github+json' } })
  if (!response.ok) throw new Error(`cannot read ${url}: HTTP ${response.status}`)
  return response.json()
}

/** Download the pinned upstream files at one ref. */
async function fetchUpstream(ref) {
  const commit = await fetchJson(`${API}/commits/${encodeURIComponent(ref)}`)
  const sha = commit.sha
  const commitTime = commit.commit?.committer?.date
  if (typeof sha !== 'string' || typeof commitTime !== 'string') throw new Error(`${ref} did not resolve to a commit with a date`)
  const tree = await fetchJson(`${API}/git/trees/${sha}?recursive=1`)
  const wanted = (tree.tree ?? [])
    .filter(entry => entry.type === 'blob' && localPathFor(entry.path) !== undefined)
    .map(entry => entry.path)
    .sort((left, right) => left.localeCompare(right))
  const files = new Map()
  for (let index = 0; index < wanted.length; index += DOWNLOAD_CONCURRENCY) {
    const batch = wanted.slice(index, index + DOWNLOAD_CONCURRENCY)
    const downloaded = await Promise.all(batch.map(async (upstreamPath) => {
      const url = `${REPOSITORY}/raw/${sha}/${upstreamPath}`
      const response = await fetch(url)
      if (!response.ok) throw new Error(`cannot read ${url}: HTTP ${response.status}`)
      return [upstreamPath, Buffer.from(await response.arrayBuffer())]
    }))
    for (const [upstreamPath, bytes] of downloaded) files.set(upstreamPath, bytes)
  }
  return { commit: sha, commitTime, files }
}

/** Write the vendored files and the lock for one resolved upstream state. */
function writeVendored(ref, upstream) {
  const files = {}
  for (const upstreamPath of [...upstream.files.keys()].sort((left, right) => left.localeCompare(right))) {
    const local = localPathFor(upstreamPath)
    if (local === undefined) continue
    const bytes = upstream.files.get(upstreamPath)
    mkdirSync(dirname(join(packageRoot, local)), { recursive: true })
    writeFileSync(join(packageRoot, local), bytes)
    files[upstreamPath] = { local, sha256: digest(bytes) }
  }
  const lock = {
    repository: REPOSITORY,
    ref,
    commit: upstream.commit,
    commitTime: upstream.commitTime,
    roots: ROOTS.map(entry => ({
      upstream: entry.upstream,
      local: entry.local,
      recursive: entry.recursive,
      files: Object.keys(files).filter(upstreamPath => upstreamPath.startsWith(`${entry.upstream}/`)).length,
    })),
    licenses: LICENSES.map(entry => ({
      upstream: entry.upstream,
      local: entry.local,
      sha256: files[entry.upstream]?.sha256 ?? null,
    })),
    files,
  }
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`)
  const written = new Set(Object.values(files).map(entry => entry.local))
  const stale = []
  for (const entry of ROOTS) {
    for (const relative of listMarkdown(join(packageRoot, entry.local), entry.recursive)) {
      const local = posix.join(entry.local, relative)
      if (!written.has(local)) stale.push(local)
    }
  }
  process.stdout.write(`seep knowledge pinned to ${ref} (${upstream.commit}) with ${Object.keys(files).length} file(s)\n`)
  if (stale.length > 0) {
    process.stdout.write(`stale vendored file(s) this run did not write; remove them and re-run --check:\n${stale.join('\n')}\n`)
  }
}

/** Compare the vendored tree with the lock. */
function runCheck() {
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
  const expected = new Map()
  for (const entry of Object.values(lock.files ?? {})) expected.set(entry.local, entry.sha256)
  for (const entry of lock.licenses ?? []) expected.set(entry.local, entry.sha256)
  const drifted = []
  for (const [local, sha256] of [...expected].sort(([left], [right]) => left.localeCompare(right))) {
    const path = join(packageRoot, local)
    if (!existsSync(path)) { drifted.push(`${local}: missing`); continue }
    const actual = digest(readFileSync(path))
    if (actual !== sha256) drifted.push(`${local}: ${sha256} -> ${actual}`)
  }
  const extra = []
  for (const entry of ROOTS) {
    for (const relative of listMarkdown(join(packageRoot, entry.local), entry.recursive)) {
      const local = posix.join(entry.local, relative)
      if (!expected.has(local)) extra.push(local)
    }
  }
  if (drifted.length > 0 || extra.length > 0) {
    process.stderr.write(`seep knowledge drift against ${lock.ref ?? 'the lock'} (${lock.commit ?? 'unknown commit'}):\n${[...drifted, ...extra.map(local => `${local}: not in the lock`)].join('\n')}\n`)
    process.exitCode = 1
    return
  }
  process.stdout.write(`seep knowledge matches ${lock.ref} (${lock.commit}) with ${expected.size} file(s)\n`)
}

if (args.has('ref')) {
  const ref = args.get('ref')
  const sources = args.get('sources')
  writeVendored(ref, sources === undefined ? await fetchUpstream(ref) : readSources(resolve(sources)))
} else runCheck()
