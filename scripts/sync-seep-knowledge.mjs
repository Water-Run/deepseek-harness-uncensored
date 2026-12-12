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
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const packageRoot = join(root, 'packages', 'skill', 'seep-knowledge')
const lockPath = join(packageRoot, 'seep-knowledge.lock.json')
const REPOSITORY = 'https://github.com/angusdevgo/Seep-Reverse-Lab'
const API = 'https://api.github.com/repos/angusdevgo/Seep-Reverse-Lab'
const EXTENSION = '.md'
const ENTRY_SKILL = 'assets/skills/seep-knowledge/SKILL.md'
/** Parallel raw downloads; the upstream tree is small enough that this stays polite. */
const DOWNLOAD_CONCURRENCY = 8

/** Vendored directories: upstream path, local directory, and whether nested folders are taken. */
const ROOTS = [
  { upstream: 'Tool/mcp/Tool/reverselab/kb', local: 'assets/kb', recursive: true, countKey: 'knowledgeBaseArticles' },
  { upstream: 'Tool/skill/softseep/references', local: 'assets/softseep', recursive: false, countKey: 'softseepNotes' },
  { upstream: 'Tool/skill/exe-reverse/references', local: 'assets/exe-reverse', recursive: false, countKey: 'exeReverseReferences' },
]

/** Upstream license texts kept beside the vendored content. */
const LICENSES = [
  { upstream: 'LICENSE', local: 'assets/licenses/seep-reverse-lab-GPL-3.0.txt' },
  { upstream: 'Tool/mcp/Tool/reverselab/LICENSE', local: 'assets/licenses/reverselab-kb-GPL-3.0.txt' },
  { upstream: 'Tool/skill/exe-reverse/LICENSE', local: 'assets/licenses/exe-reverse-MIT.txt' },
]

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
  // This article triggered a Windows Defender quarantine during installation.
  if (upstreamPath === 'Tool/mcp/Tool/reverselab/kb/ctf-website/techniques/24-database/03-nosql-injection.md') return undefined
  if (upstreamPath.includes('\\') || upstreamPath.includes(':') || upstreamPath.split('/').some(part => !part || part === '.' || part === '..')) return undefined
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

/** Read committed blobs, including their original line endings, for the selected local ref. */
function readSources(directory, ref) {
  const commit = execFileSync('git', ['-C', directory, 'rev-parse', '--verify', '--end-of-options', ref + '^{commit}'], { encoding: 'utf8' }).trim()
  const commitTime = execFileSync('git', ['-C', directory, 'show', '-s', '--format=%cI', commit], { encoding: 'utf8' }).trim()
  const paths = [...ROOTS, ...LICENSES].map(entry => entry.upstream)
  const tree = execFileSync('git', ['-C', directory, 'ls-tree', '-rlz', commit, '--', ...paths], { encoding: 'utf8' })
  const files = new Map()
  for (const record of tree.split('\0').filter(Boolean)) {
    const separator = record.indexOf('\t')
    const upstream = record.slice(separator + 1)
    if (!localPathFor(upstream)) continue
    const [mode, kind, oid, size] = record.slice(0, separator).trim().split(/\s+/u)
    if (kind !== 'blob' || !['100644', '100755'].includes(mode)) throw new Error(`Seep: expected a regular source file at ${upstream}`)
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

/** Download the pinned upstream files at one ref. */
async function fetchUpstream(ref) {
  const commit = await fetchJson(`${API}/commits/${encodeURIComponent(ref)}`)
  const sha = commit.sha
  const commitTime = commit.commit?.committer?.date
  if (typeof sha !== 'string' || typeof commitTime !== 'string') throw new Error(`${ref} did not resolve to a commit with a date`)
  const tree = await fetchJson(`${API}/git/trees/${sha}?recursive=1`)
  if (tree.truncated !== false || !Array.isArray(tree.tree)) throw new Error(`Seep: incomplete upstream tree for ${sha}`)
  const wanted = []
  for (const entry of tree.tree) {
    if (!localPathFor(entry.path)) continue
    if (entry.type !== 'blob' || !['100644', '100755'].includes(entry.mode)) throw new Error(`Seep: expected a regular source file at ${entry.path}`)
    wanted.push(entry.path)
  }
  wanted.sort((left, right) => left.localeCompare(right))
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
  const paths = [...upstream.files.keys()].sort((left, right) => left.localeCompare(right))
  for (const license of LICENSES) {
    if (!upstream.files.has(license.upstream)) throw new Error(`Seep: missing upstream license ${license.upstream}`)
  }
  for (const corpus of ROOTS) {
    if (!paths.some(path => path.startsWith(corpus.upstream + '/'))) throw new Error(`Seep: empty upstream corpus ${corpus.upstream}`)
  }
  // Inspect all destinations before replacing the first file, including the lock written last.
  checkedFilePath(packageRoot, 'seep-knowledge.lock.json', true)
  const files = {}
  for (const upstreamPath of paths) {
    const local = localPathFor(upstreamPath)
    checkedFilePath(packageRoot, local, true)
    files[upstreamPath] = { local, sha256: digest(upstream.files.get(upstreamPath)) }
  }
  for (const [upstreamPath, entry] of Object.entries(files)) {
    const target = join(packageRoot, entry.local)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, upstream.files.get(upstreamPath))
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

/** Resolve a package file without following links. New output directories and files may be absent. */
function checkedFilePath(directory, local, writing = false) {
  const parts = local.split('/')
  let path = directory
  for (const part of parts) {
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (stat ? !stat.isDirectory() : !writing) throw new Error(`Seep: missing or linked directory ${path}`)
    path = join(path, part)
  }
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (stat ? !stat.isFile() || (writing && stat.nlink > 1) : !writing) throw new Error(`Seep: missing, linked or non-regular file ${path}`)
  return path
}

const regularFile = (directory, local) => readFileSync(checkedFilePath(directory, local))

/**
 * Verify a source or materialized package against the checkout used for the build.
 * @param {string} directory - Seep package directory to inspect.
 * @param {string} [repository] - Checkout containing product.json and the trusted source lock.
 * @returns {{commit: string, files: number}} Pinned commit and number of verified upstream files.
 */
export function verifySeepKnowledgeAssets(directory, repository = root) {
  const source = join(repository, 'packages', 'skill', 'seep-knowledge')
  const lockName = 'seep-knowledge.lock.json'
  const pinned = regularFile(source, lockName)
  if (!regularFile(directory, lockName).equals(pinned)) throw new Error('Seep: package lock differs from the source lock')
  const lock = JSON.parse(pinned.toString('utf8'))
  const { seep } = JSON.parse(readFileSync(join(repository, 'product.json'), 'utf8'))
  if (lock.repository !== REPOSITORY || !/^[a-f0-9]{40}$/u.test(lock.commit)
    || ['repository', 'ref', 'commit', 'commitTime'].some(key => lock[key] !== seep?.[key])) {
    throw new Error('Seep: source lock differs from the identity in product.json')
  }
  const manifestName = JSON.parse(regularFile(directory, 'package.json').toString('utf8')).name
  if (manifestName !== '@deepseek-ai/dsh-skill-seep-knowledge') throw new Error(`Seep: unexpected package name ${manifestName}`)
  const expected = new Map()
  for (const [upstream, entry] of Object.entries(lock.files)) {
    const local = localPathFor(upstream)
    if (!local || entry.local !== local || !/^[a-f0-9]{64}$/u.test(entry.sha256) || expected.has(local)) {
      throw new Error(`Seep: invalid source lock entry ${upstream}`)
    }
    expected.set(local, entry.sha256)
  }
  if (lock.roots.length !== ROOTS.length || lock.licenses.length !== LICENSES.length) throw new Error('Seep: unexpected root or license declarations')
  for (const spec of ROOTS) {
    const count = [...expected.keys()].filter(local => local.startsWith(spec.local + '/')).length
    const record = lock.roots.find(entry => entry.local === spec.local)
    if (!count || count !== record?.files || record.upstream !== spec.upstream || record.recursive !== spec.recursive
      || count !== seep[spec.countKey]) throw new Error(`Seep: inconsistent corpus record for ${spec.local}`)
  }
  for (const { upstream, local } of LICENSES) {
    const record = lock.licenses.find(entry => entry.upstream === upstream)
    if (!expected.has(local) || record?.local !== local || record.sha256 !== expected.get(local)) throw new Error(`Seep: invalid license record for ${local}`)
  }
  const files = expected.size
  expected.set(ENTRY_SKILL, digest(regularFile(source, ENTRY_SKILL)))
  function checkDirectory(local) {
    const path = join(directory, local)
    if (!lstatSync(path, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`Seep: missing or linked directory ${path}`)
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const child = posix.join(local, entry.name)
      if (entry.isDirectory()) { checkDirectory(child); continue }
      if (!entry.isFile() || !expected.has(child)) throw new Error(`Seep: unexpected asset ${child}`)
      if (digest(readFileSync(join(directory, child))) !== expected.get(child)) throw new Error(`Seep: digest mismatch for ${child}`)
      expected.delete(child)
    }
  }
  checkDirectory('assets')
  if (expected.size) throw new Error(`Seep: missing assets: ${[...expected.keys()].join(', ')}`)
  return { commit: lock.commit, files }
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
  if (args.has('ref') && args.has('check')) throw new Error('Seep: select either --ref or --check')
  if (args.has('ref')) {
    const ref = args.get('ref')
    const sources = args.get('sources')
    writeVendored(ref, sources === undefined ? await fetchUpstream(ref) : readSources(resolve(sources), ref))
  } else {
    const result = verifySeepKnowledgeAssets(packageRoot)
    process.stdout.write(`seep knowledge matches the source lock (${result.commit}) with ${result.files} upstream file(s) and the entry skill\n`)
  }
}
