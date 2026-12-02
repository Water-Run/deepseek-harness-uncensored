/** Compare a kernel integration with its product baseline, candidate, and frozen snapshot using Git metadata. */
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { index: { type: 'boolean' }, paths: { type: 'boolean' } },
})
if (positionals.length !== 4) {
  throw new Error('Usage: node scripts/compare-kernel-trees.mjs <base> <candidate> <main> <snapshot-tree> [--index] [--paths]')
}

const decoder = new TextDecoder('utf-8', { fatal: true })
function git(...args) {
  return decoder.decode(execFileSync('git', ['--no-optional-locks', '--no-lazy-fetch', ...args], {
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  }))
}

function resolveObject(ref, kind) {
  return git('rev-parse', '--verify', '--end-of-options', `${ref}^{${kind}}`).trim()
}

function records(output) {
  if (!output) return []
  if (!output.endsWith('\0')) throw new Error('Incomplete Git path record')
  return output.slice(0, -1).split('\0')
}

function readTree(ref) {
  const entries = new Map()
  for (const row of records(git('ls-tree', '-rz', '--full-tree', ref))) {
    const tab = row.indexOf('\t')
    const [mode, , oid] = row.slice(0, tab).split(' ')
    entries.set(row.slice(tab + 1), `${mode} ${oid}`)
  }
  return entries
}

function readIndex(mainRef, main) {
  const entries = new Map(main)
  const rows = records(git('diff-index', '--cached', '--raw', '-z', '--no-renames', '--no-ext-diff', '--no-abbrev',
    '--ita-invisible-in-index', mainRef, '--'))
  for (let i = 0; i < rows.length; i += 2) {
    const [, mode, , oid, status] = rows[i].split(' ')
    const path = rows[i + 1]
    if (status === 'D') entries.delete(path)
    else if (['A', 'M', 'T'].includes(status)) entries.set(path, `${mode} ${oid}`)
    else throw new Error(`Cannot compare index entry ${JSON.stringify(path)} (Git status ${status})`)
  }
  return entries
}

const [baseRef, tipRef, mainRef, pinnedTree] = positionals.map((ref, i) => resolveObject(ref, i === 3 ? 'tree' : 'commit'))
const base = readTree(baseRef)
const candidate = readTree(tipRef)
const main = readTree(mainRef)
const snapshot = readTree(pinnedTree)
const targets = { main, snapshot }
if (values.index) targets.index = readIndex(mainRef, main)

const counts = Object.fromEntries(Object.keys(targets).map(key => [key, { candidate: 0, baseline: 0, different: 0 }]))
function packageDirectories(tree) {
  const directories = new Set()
  for (const path of tree.keys()) {
    const prefix = /^packages\/[^/]+\/[^/]+(?=\/)/u.exec(path)
    if (prefix) directories.add(prefix[0])
  }
  return directories
}

const baseDirs = packageDirectories(base)
const mainDirs = packageDirectories(main)
const missingPackages = new Map()
for (const path of candidate.keys()) {
  if (!/^packages\/[^/]+\/[^/]+\/package\.json$/u.test(path)) continue
  const dir = path.slice(0, path.lastIndexOf('/'))
  if (!baseDirs.has(dir) && !mainDirs.has(dir)) {
    const matches = Object.fromEntries(Object.keys(targets).map(key => [key, 0]))
    missingPackages.set(dir, { directory: dir, paths: 0, matches })
  }
}

const changes = { added: 0, modified: 0, removed: 0 }
const outsideMainAndSnapshot = { added: 0, modified: 0, removed: 0 }
const paths = []
for (const path of [...new Set([...base.keys(), ...candidate.keys()])].sort()) {
  const before = base.get(path)
  const after = candidate.get(path)
  if (before === after) continue
  const change = before === undefined ? 'added' : after === undefined ? 'removed' : 'modified'
  changes[change]++
  const pkg = missingPackages.get(path.split('/', 3).join('/'))
  if (pkg) pkg.paths++
  const matches = {}
  for (const [key, target] of Object.entries(targets)) {
    const value = target.get(path)
    const status = value === after ? 'candidate' : value === before ? 'baseline' : 'different'
    matches[key] = status
    counts[key][status]++
    if (pkg && status === 'candidate') pkg.matches[key]++
  }
  if (matches.main !== 'candidate' && matches.snapshot !== 'candidate') outsideMainAndSnapshot[change]++
  if (values.paths) paths.push({ path, change, ...matches })
}

const report = {
  revisions: { base: baseRef, candidate: tipRef, main: mainRef, snapshot: pinnedTree },
  changes, counts, outsideMainAndSnapshot, missingPackages: [...missingPackages.values()],
  ...(values.paths ? { paths } : {}),
}
process.stdout.write(JSON.stringify(report, null, 2) + '\n')
