/** Materialize the pinned kernel or check the version information embedded by its client build. */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, symlinkSync, unlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const product = JSON.parse(readFileSync(resolve(root, 'product.json'), 'utf8'))
const directory = resolve(root, 'kernel', product.upstreamVersion)
const manifest = JSON.parse(readFileSync(resolve(directory, 'source.json'), 'utf8'))
const args = process.argv.slice(2)
const verifyBuild = args[0] === '--verify-build'
if ((verifyBuild && args.length !== 2) || (!verifyBuild && (args.length > 1 || args[0]?.startsWith('--')))) {
  throw new Error('Usage: node scripts/prepare-kernel-candidate.mjs [new-directory] | --verify-build <candidate-directory>')
}
function git(cwd, ...args) {
  const result = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error('git ' + args[0] + ' failed in ' + cwd)
  return result.stdout.trim()
}

const merged = manifest.source === 'merged'
const introduced = manifest.source === 'introduced'
const productTree = merged || introduced
if (manifest.source !== undefined && !productTree) throw new Error('Unknown kernel source selection')
if (introduced) {
  if (!Array.isArray(manifest.introduced) || !manifest.introduced.length || !Array.isArray(manifest.skipped)) {
    throw new Error('A selective kernel pin needs introduced and skipped commit lists')
  }
  if (manifest.introduced.some(entry => typeof entry?.downstream !== 'string' || !/^[a-f0-9]{40}$/u.test(entry.downstream))) {
    throw new Error('Each introduced kernel entry must identify its DSHU commit')
  }
  const commits = new Set()
  for (const entry of [...manifest.introduced, ...manifest.skipped]) {
    if (typeof entry?.commit !== 'string' || !/^[a-f0-9]{40}$/u.test(entry.commit)
      || typeof entry.reason !== 'string' || !entry.reason.trim() || commits.has(entry.commit)) {
      throw new Error('Invalid or duplicate selective kernel entry')
    }
    commits.add(entry.commit)
  }
}
if (manifest.base !== product.upstreamCommit || manifest.tag !== 'dsh-v' + product.upstreamVersion) {
  throw new Error('The kernel pin and product metadata disagree')
}
const sourceCommit = productTree ? git(root, 'rev-parse', 'HEAD') : manifest.base
const tree = productTree ? git(root, 'rev-parse', sourceCommit + '^{tree}') : manifest.tree
if (productTree) {
  const committed = JSON.parse(git(root, 'show', sourceCommit + ':product.json'))
  if (committed.upstreamCommit !== manifest.base || committed.upstreamVersion !== product.upstreamVersion) {
    throw new Error('Commit the selected kernel metadata before materializing the product')
  }
  if (merged) git(root, 'merge-base', '--is-ancestor', manifest.base, sourceCommit)
  else if (JSON.stringify(JSON.parse(git(root, 'show', `${sourceCommit}:kernel/${product.upstreamVersion}/source.json`))) !== JSON.stringify(manifest)) {
    throw new Error('Commit the selective kernel pin before materializing the product')
  }
}
const destination = resolve((verifyBuild ? args[1] : args[0]) ?? resolve(root, '.artifacts', 'kernel-' + tree.slice(0, 12)))

if (verifyBuild) {
  const read = name => JSON.parse(readFileSync(resolve(destination, name), 'utf8'))
  if (git(destination, 'rev-parse', 'HEAD') !== sourceCommit) throw new Error('Checkout HEAD differs from the selected source commit')
  if (git(destination, 'write-tree') !== tree) throw new Error('Checkout index differs from the selected source tree')
  if (git(destination, 'diff', '--name-only') || git(destination, 'ls-files', '--others', '--exclude-standard')) {
    throw new Error('Candidate directory contains unstaged or untracked source files')
  }
  const expected = {
    DSH_CLIENT_VERSION: manifest.tag.replace(/^dsh-v/u, ''),
    DSH_CLIENT_FORK_VERSION: productTree ? read('product.json').version : read('apps/cli/package.json').dshuVersion,
    DSH_CLIENT_UPSTREAM_COMMIT: manifest.base,
    ...productTree ? { DSH_CLIENT_SOURCE_COMMIT: sourceCommit, DSH_CLIENT_UPSTREAM_VERSION: product.upstreamVersion }
      : { DSH_CLIENT_UPSTREAM_DATE: git(destination, 'show', '-s', '--format=%cI', manifest.base), DSH_CLIENT_CANDIDATE_TREE: tree },
  }
  const { environment } = read('.dsh-build/client-build-environment.json')
  for (const [key, value] of Object.entries(expected)) {
    if (typeof value !== 'string' || environment?.[key] !== value) {
      throw new Error(key + ' differs from the pinned release metadata')
    }
  }
  process.stdout.write('DSHU ' + expected.DSH_CLIENT_FORK_VERSION + ' · DSH ' + expected.DSH_CLIENT_VERSION + ' · ' + tree + '\n')
  process.exit(0)
}

if (existsSync(destination)) throw new Error('Choose a new destination. Existing directory: ' + destination)
if (productTree) {
  git(root, '-c', 'core.longpaths=true', 'worktree', 'add', '--quiet', '--detach', destination, sourceCommit)
  if (git(destination, 'write-tree') !== tree) throw new Error('Materialized checkout differs from the selected product tree')
  process.stdout.write(destination + '\n' + tree + '\n')
  process.exit(0)
}
mkdirSync(destination, { recursive: true })
git(destination, 'init', '--quiet')
git(destination, 'config', 'core.longpaths', 'true')
if (process.platform === 'win32') {
  // Git for Windows can default to text placeholders even on a symlink-capable volume.
  const probe = resolve(destination, '.git', 'dshu-symlink-check')
  try {
    symlinkSync('HEAD', probe, 'file')
  } catch (error) {
    if (!['EPERM', 'EACCES', 'ENOTSUP', 'EINVAL'].includes(error.code)) throw error
  }
  if (existsSync(probe)) {
    unlinkSync(probe)
    git(destination, 'config', 'core.symlinks', 'true')
  }
}
const cached = spawnSync('git', ['-C', root, 'cat-file', '-e', manifest.base + '^{commit}'], { stdio: 'ignore' })
git(destination, 'fetch', '--quiet', '--depth=1', '--no-tags', cached.status === 0 ? root : manifest.upstream,
  cached.status === 0 ? manifest.base : 'refs/tags/' + manifest.tag)
if (git(destination, 'rev-parse', 'FETCH_HEAD^{commit}') !== manifest.base) throw new Error('Upstream tag differs from the pinned commit')
git(destination, 'checkout', '--quiet', '--detach', manifest.base)
git(destination, 'apply', '--index', resolve(directory, 'dshu.patch'))
if (git(destination, 'write-tree') !== manifest.tree) throw new Error('Materialized tree differs from the verified candidate')
process.stdout.write(destination + '\n' + manifest.tree + '\n')
