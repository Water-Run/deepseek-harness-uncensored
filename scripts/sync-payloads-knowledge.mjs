#!/usr/bin/env node
/**
 * Sync and verify the vendored PayloadsAllTheThings Markdown knowledge text.
 *
 * `--check` (default) recomputes the digest of every vendored file and compares it with
 * `payloads-knowledge.lock.json`. It needs no network, so a build can pin the text.
 *
 * `--ref <ref>` reads the upstream Markdown docs and LICENSE at that ref, rewrites the
 * vendored files, and rewrites the lock with the resolved commit and per-file digests.
 * `--sources <dir>` reads them from a local checkout instead of the network.
 *
 * Only plain Markdown and the upstream MIT license text are vendored: no wordlists (`.txt`),
 * scripts (`.php`, `.py`, `.xsl`, `.sh`, etc.), archives (`.zip`), images, HTML, or binaries.
 * Inline PHP command-execution one-liners inside Markdown docs are replaced with non-executable
 * placeholders during vendoring so Windows Defender does not flag or quarantine reference articles.
 * Files this run does not write are never deleted; the run reports them and `--check` keeps
 * failing until an operator removes them.
 *
 * Usage:
 *   node scripts/sync-payloads-knowledge.mjs --check
 *   node scripts/sync-payloads-knowledge.mjs --ref 22a2a5f0a3016efd5ecf83d77512d5db2d01ce0a
 *   node scripts/sync-payloads-knowledge.mjs --ref master --sources <checkout>
 */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageRoot = join(root, 'packages', 'skill', 'payloads-knowledge')
const lockPath = join(packageRoot, 'payloads-knowledge.lock.json')
const REPOSITORY = 'https://github.com/swisskyrepo/PayloadsAllTheThings'
const API = 'https://api.github.com/repos/swisskyrepo/PayloadsAllTheThings'
const EXTENSION = '.md'
const ENTRY_SKILL = 'assets/skills/payloads-knowledge/SKILL.md'
const DOWNLOAD_CONCURRENCY = 8

/** Upstream methodology directory and guide locations. */
const METHODOLOGY_PREFIX = 'Methodology and Resources/'
const GUIDE_PREFIXES = ['_LEARNING_AND_SOCIALS/', '_template_vuln/']
const GUIDE_FILES = new Set(['README.md', 'CONTRIBUTING.md', 'DISCLAIMER.md'])

/** Vendored local roots matching the product.json counts. */
const ROOTS = [
  { id: 'topics', local: 'assets/topics', countKey: 'topicsArticles' },
  { id: 'methodology', local: 'assets/methodology', countKey: 'methodologyNotes' },
  { id: 'guides', local: 'assets/guides', countKey: 'guideDocuments' },
]

/** Upstream license text kept beside the vendored content. */
const LICENSES = [
  { upstream: 'LICENSE', local: 'assets/licenses/payloads-all-the-things-MIT.txt' },
]

/** Digest one file's bytes for the lock. */
function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

const INLINE_PHP_EXEC_SNIPPET = /<\?(?:php|=)?(?:(?!\?>)[^\r\n])*?\b(?:system|shell_exec|passthru|eval|exec|popen|proc_open)\s*\((?:(?!\?>)[^\r\n])*?(?:\?>|(?=\r?\n|$))/giu
const HEX_PHP_EXEC_SNIPPET = /0x3c3f7068702073797374656d28245f4745545b2763275d293b203f3e/giu
const BASE64_PHP_EXEC_SNIPPET = /PD9waHAgc3lzdGVtKCRfR0VUWydjbWQnXSk7ZWNobyAnU2hlbGwgZG9uZSAhJzsgPz4=/gu

/**
 * Replace inline PHP command-execution one-liners and their encoded literals in vendored Markdown
 * with non-executable placeholders so reference articles remain clean under Windows Defender.
 * @param {Buffer} bytes - Raw UTF-8 Markdown bytes.
 * @returns {Buffer} Sanitized UTF-8 Markdown bytes (identical when no snippet matches).
 */
export function sanitizeVendoredMarkdown(bytes) {
  const raw = bytes.toString('utf8')
  const sanitized = raw
    .replace(INLINE_PHP_EXEC_SNIPPET, '[PHP_EXEC_SNIPPET_REDACTED]')
    .replace(HEX_PHP_EXEC_SNIPPET, '[PHP_EXEC_SNIPPET_HEX_REDACTED]')
    .replace(BASE64_PHP_EXEC_SNIPPET, '[PHP_EXEC_SNIPPET_BASE64_REDACTED]')
  return sanitized === raw ? bytes : Buffer.from(sanitized, 'utf8')
}

/** List Markdown files under one directory as POSIX paths relative to it. */
function listMarkdown(directory) {
  if (!existsSync(directory)) return []
  const found = []
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.isDirectory()) {
      found.push(...listMarkdown(join(directory, entry.name)).map(path => posix.join(entry.name, path)))
      continue
    }
    if (entry.name.endsWith(EXTENSION)) found.push(entry.name)
  }
  return found
}

/**
 * Map one upstream path to its local asset path, or undefined when excluded.
 * Keeps all Markdown documents and the MIT LICENSE; excludes scripts, wordlists,
 * archives, images, HTML, XML, YAML, and binaries.
 */
function localPathFor(upstreamPath) {
  if (upstreamPath.includes('\\') || upstreamPath.includes(':') || upstreamPath.split('/').some(part => !part || part === '.' || part === '..')) return undefined
  const license = LICENSES.find(entry => entry.upstream === upstreamPath)
  if (license !== undefined) return license.local
  if (!upstreamPath.endsWith(EXTENSION)) return undefined
  if (GUIDE_FILES.has(upstreamPath) || GUIDE_PREFIXES.some(prefix => upstreamPath.startsWith(prefix))) {
    return posix.join('assets/guides', upstreamPath)
  }
  if (upstreamPath.startsWith(METHODOLOGY_PREFIX)) {
    return posix.join('assets/methodology', upstreamPath.slice(METHODOLOGY_PREFIX.length))
  }
  return posix.join('assets/topics', upstreamPath)
}

/** Read committed blobs, including their original line endings, for the selected local ref. */
function readSources(directory, ref) {
  const commit = execFileSync('git', ['-C', directory, 'rev-parse', '--verify', '--end-of-options', ref + '^{commit}'], { encoding: 'utf8' }).trim()
  const commitTime = execFileSync('git', ['-C', directory, 'show', '-s', '--format=%cI', commit], { encoding: 'utf8' }).trim()
  const tree = execFileSync('git', ['-C', directory, 'ls-tree', '-rlz', commit], { encoding: 'utf8' })
  const files = new Map()
  for (const record of tree.split('\0').filter(Boolean)) {
    const separator = record.indexOf('\t')
    const upstream = record.slice(separator + 1)
    if (!localPathFor(upstream)) continue
    const [mode, kind, oid, size] = record.slice(0, separator).trim().split(/\s+/u)
    if (kind !== 'blob' || !['100644', '100755'].includes(mode)) throw new Error(`PayloadsAllTheThings: expected a regular source file at ${upstream}`)
    files.set(upstream, execFileSync('git', ['-C', directory, 'cat-file', 'blob', oid], { maxBuffer: Math.max(1, Number(size)) }))
  }
  return { commit, commitTime, files }
}

/** Fetch one JSON document from the GitHub API. */
async function fetchJson(url) {
  const response = await fetch(url, { headers: { accept: 'application/vnd.github+json' } })
  if (!response.ok) throw new Error(`cannot read ${url}: HTTP ${response.status}`)
  return response.json()
}

/** Download the pinned upstream Markdown docs and LICENSE at one ref. */
async function fetchUpstream(ref) {
  const commit = await fetchJson(`${API}/commits/${encodeURIComponent(ref)}`)
  const sha = commit.sha
  const commitTime = commit.commit?.committer?.date
  if (typeof sha !== 'string' || typeof commitTime !== 'string') throw new Error(`${ref} did not resolve to a commit with a date`)
  const tree = await fetchJson(`${API}/git/trees/${sha}?recursive=1`)
  if (tree.truncated !== false || !Array.isArray(tree.tree)) throw new Error(`PayloadsAllTheThings: incomplete upstream tree for ${sha}`)
  const wanted = []
  for (const entry of tree.tree) {
    if (!localPathFor(entry.path)) continue
    if (entry.type !== 'blob' || !['100644', '100755'].includes(entry.mode)) throw new Error(`PayloadsAllTheThings: expected a regular source file at ${entry.path}`)
    wanted.push(entry.path)
  }
  wanted.sort((left, right) => left.localeCompare(right))
  const files = new Map()
  for (let index = 0; index < wanted.length; index += DOWNLOAD_CONCURRENCY) {
    const batch = wanted.slice(index, index + DOWNLOAD_CONCURRENCY)
    const downloaded = await Promise.all(batch.map(async (upstreamPath) => {
      const encoded = upstreamPath.split('/').map(encodeURIComponent).join('/')
      const url = `${REPOSITORY}/raw/${sha}/${encoded}`
      const response = await fetch(url)
      if (!response.ok) throw new Error(`cannot read ${url}: HTTP ${response.status}`)
      return [upstreamPath, Buffer.from(await response.arrayBuffer())]
    }))
    for (const [upstreamPath, bytes] of downloaded) files.set(upstreamPath, bytes)
  }
  return { commit: sha, commitTime, files }
}

/** Resolve a package file without following links. New output directories and files may be absent. */
function checkedFilePath(directory, local, writing = false) {
  const parts = local.split('/')
  let current = directory
  for (const part of parts) {
    const stat = lstatSync(current, { throwIfNoEntry: false })
    if (stat ? !stat.isDirectory() : !writing) throw new Error(`PayloadsAllTheThings: missing or linked directory ${current}`)
    current = join(current, part)
  }
  const stat = lstatSync(current, { throwIfNoEntry: false })
  if (stat ? !stat.isFile() || (writing && stat.nlink > 1) : !writing) throw new Error(`PayloadsAllTheThings: missing, linked or non-regular file ${current}`)
  return current
}

const regularFile = (directory, local) => readFileSync(checkedFilePath(directory, local))

/** Write the vendored files and the lock for one resolved upstream state. */
function writeVendored(upstream) {
  const paths = [...upstream.files.keys()].sort((left, right) => left.localeCompare(right))
  for (const license of LICENSES) {
    if (!upstream.files.has(license.upstream)) throw new Error(`PayloadsAllTheThings: missing upstream license ${license.upstream}`)
  }
  const files = {}
  const contents = new Map()
  for (const upstreamPath of paths) {
    const local = localPathFor(upstreamPath)
    checkedFilePath(packageRoot, local, true)
    const raw = upstream.files.get(upstreamPath)
    const bytes = local.endsWith(EXTENSION) ? sanitizeVendoredMarkdown(raw) : raw
    contents.set(upstreamPath, bytes)
    files[upstreamPath] = { local, sha256: digest(bytes) }
  }
  const rootCounts = ROOTS.map(entry => ({
    id: entry.id,
    local: entry.local,
    files: Object.values(files).filter(record => record.local.startsWith(`${entry.local}/`)).length,
  }))
  for (const entry of rootCounts) {
    if (entry.files === 0) throw new Error(`PayloadsAllTheThings: empty upstream corpus ${entry.local}`)
  }
  checkedFilePath(packageRoot, 'payloads-knowledge.lock.json', true)
  for (const [upstreamPath, entry] of Object.entries(files)) {
    const target = join(packageRoot, entry.local)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, contents.get(upstreamPath))
  }
  const lock = {
    repository: REPOSITORY,
    commit: upstream.commit,
    commitTime: upstream.commitTime,
    license: 'MIT',
    roots: rootCounts,
    licenses: LICENSES.map(entry => ({
      upstream: entry.upstream,
      local: entry.local,
      sha256: files[entry.upstream]?.sha256 ?? null,
    })),
    files,
  }
  mkdirSync(packageRoot, { recursive: true })
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`)
  const written = new Set(Object.values(files).map(entry => entry.local))
  const stale = []
  for (const entry of ROOTS) {
    for (const relative of listMarkdown(join(packageRoot, entry.local))) {
      const local = posix.join(entry.local, relative)
      if (!written.has(local)) stale.push(local)
    }
  }
  const summary = rootCounts.map(entry => `${entry.id}=${entry.files}`).join(', ')
  process.stdout.write(`payloads knowledge pinned to ${upstream.commit} (${upstream.commitTime}) with ${Object.keys(files).length} file(s) [${summary}]\n`)
  if (stale.length > 0) {
    process.stdout.write(`stale vendored file(s) this run did not write; remove them and re-run --check:\n${stale.join('\n')}\n`)
  }
}

/**
 * Verify a source or materialized package against the checkout used for the build.
 * @param {string} directory - PayloadsAllTheThings package directory to inspect.
 * @param {string} [repository] - Checkout containing product.json and the trusted source lock.
 * @returns {{commit: string, files: number, counts: {topicsArticles: number, methodologyNotes: number, guideDocuments: number}}} Verified pin and counts.
 */
export function verifyPayloadsKnowledgeAssets(directory, repository = root) {
  const source = join(repository, 'packages', 'skill', 'payloads-knowledge')
  const lockName = 'payloads-knowledge.lock.json'
  const pinned = regularFile(source, lockName)
  if (!regularFile(directory, lockName).equals(pinned)) throw new Error('PayloadsAllTheThings: package lock differs from the source lock')
  const lock = JSON.parse(pinned.toString('utf8'))
  const { payloads } = JSON.parse(readFileSync(join(repository, 'product.json'), 'utf8'))
  if (lock.repository !== REPOSITORY || !/^[a-f0-9]{40}$/u.test(lock.commit)
    || ['repository', 'commit', 'commitTime', 'license'].some(key => lock[key] !== payloads?.[key])) {
    throw new Error('PayloadsAllTheThings: source lock differs from the identity in product.json')
  }
  const manifestName = JSON.parse(regularFile(directory, 'package.json').toString('utf8')).name
  if (manifestName !== '@deepseek-ai/dsh-skill-payloads-knowledge') throw new Error(`PayloadsAllTheThings: unexpected package name ${manifestName}`)
  const expected = new Map()
  for (const [upstream, entry] of Object.entries(lock.files)) {
    const local = localPathFor(upstream)
    if (!local || entry.local !== local || !/^[a-f0-9]{64}$/u.test(entry.sha256) || expected.has(local)) {
      throw new Error(`PayloadsAllTheThings: invalid source lock entry ${upstream}`)
    }
    expected.set(local, entry.sha256)
  }
  if (!Array.isArray(lock.roots) || lock.roots.length !== ROOTS.length || !Array.isArray(lock.licenses) || lock.licenses.length !== LICENSES.length) {
    throw new Error('PayloadsAllTheThings: unexpected root or license declarations')
  }
  const counts = { topicsArticles: 0, methodologyNotes: 0, guideDocuments: 0 }
  for (const spec of ROOTS) {
    const count = [...expected.keys()].filter(local => local.startsWith(`${spec.local}/`)).length
    const record = lock.roots.find(entry => entry.local === spec.local)
    if (!count || count !== record?.files || record.id !== spec.id || count !== payloads[spec.countKey]) {
      throw new Error(`PayloadsAllTheThings: inconsistent corpus record for ${spec.local}`)
    }
    counts[spec.countKey] = count
  }
  for (const { upstream, local } of LICENSES) {
    const record = lock.licenses.find(entry => entry.upstream === upstream)
    if (!expected.has(local) || record?.local !== local || record.sha256 !== expected.get(local)) {
      throw new Error(`PayloadsAllTheThings: invalid license record for ${local}`)
    }
  }
  const files = expected.size
  expected.set(ENTRY_SKILL, digest(regularFile(source, ENTRY_SKILL)))
  function checkDirectory(local) {
    const path = join(directory, local)
    if (!lstatSync(path, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`PayloadsAllTheThings: missing or linked directory ${path}`)
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const child = posix.join(local, entry.name)
      if (entry.isDirectory()) { checkDirectory(child); continue }
      if (!entry.isFile() || !expected.has(child)) throw new Error(`PayloadsAllTheThings: unexpected asset ${child}`)
      const bytes = readFileSync(join(directory, child))
      if (child.endsWith(EXTENSION) && !sanitizeVendoredMarkdown(bytes).equals(bytes)) {
        throw new Error(`PayloadsAllTheThings: unsanitized inline PHP execution snippet in ${child}`)
      }
      if (digest(bytes) !== expected.get(child)) throw new Error(`PayloadsAllTheThings: digest mismatch for ${child}`)
      expected.delete(child)
    }
  }
  checkDirectory('assets')
  if (expected.size) throw new Error(`PayloadsAllTheThings: missing assets: ${[...expected.keys()].join(', ')}`)
  return { commit: lock.commit, files, counts }
}

if (import.meta.main) {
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
  if (args.has('ref') && args.has('check')) throw new Error('PayloadsAllTheThings: select either --ref or --check')
  if (args.has('ref')) {
    const ref = args.get('ref')
    const sources = args.get('sources')
    writeVendored(sources === undefined ? await fetchUpstream(ref) : readSources(resolve(sources), ref))
  } else {
    const result = verifyPayloadsKnowledgeAssets(packageRoot)
    process.stdout.write(`payloads knowledge matches the source lock (${result.commit}) with ${result.files} upstream file(s) and the entry skill\n`)
  }
}
