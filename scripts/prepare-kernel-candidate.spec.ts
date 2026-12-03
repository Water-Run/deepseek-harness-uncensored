/** A merged kernel checkout must reproduce the product commit and the declared upstream ancestry. */
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'

it('materializes and verifies the committed product and rejects mismatched build metadata', () => {
  const directory = mkdtempSync(join(tmpdir(), 'dshu-merged-kernel-'))
  onTestFinished(() => rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }))
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '', GIT_CONFIG_PARAMETERS: undefined }
  const git = (...args: string[]) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false',
    '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { cwd: directory, env, encoding: 'utf8' }).trim()
  const write = (path: string, data: object) => writeFileSync(path, JSON.stringify(data) + '\n')
  git('init', '--quiet', '--initial-branch=main')
  git('commit', '--quiet', '--allow-empty', '-m', 'upstream')
  const base = git('rev-parse', 'HEAD')
  const version = '0.2.3-alpha.3'
  mkdirSync(join(directory, 'scripts'))
  const script = join(directory, 'scripts', 'prepare-kernel-candidate.mjs')
  copyFileSync(resolve(import.meta.dirname, 'prepare-kernel-candidate.mjs'), script)
  mkdirSync(join(directory, 'kernel', version), { recursive: true })
  const pin = join(directory, 'kernel', version, 'source.json')
  const source = { source: 'merged', tag: 'dsh-v' + version, base }
  write(pin, source)
  write(join(directory, 'product.json'), { version: '2026.11.30.0', upstreamVersion: version, upstreamCommit: base })
  writeFileSync(join(directory, '.gitignore'), '.dsh-build/\n.artifacts/\n')
  git('add', '.')
  git('commit', '--quiet', '-m', 'product')
  const commit = git('rev-parse', 'HEAD')
  const dest = join(directory, '.artifacts', 'materialized')
  const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { cwd: directory, env, encoding: 'utf8' })
  expect(run(dest).status).toBe(0)
  expect(git('-C', dest, 'rev-parse', 'HEAD')).toBe(commit)
  expect(run(dest).status).not.toBe(0)
  const build = join(dest, '.dsh-build')
  mkdirSync(build)
  const record = join(build, 'client-build-environment.json')
  const environment = { DSH_CLIENT_VERSION: version, DSH_CLIENT_FORK_VERSION: '2026.11.30.0',
    DSH_CLIENT_UPSTREAM_COMMIT: base, DSH_CLIENT_SOURCE_COMMIT: commit, DSH_CLIENT_UPSTREAM_VERSION: version }
  write(record, { environment })
  expect(run('--verify-build', dest).status).toBe(0)
  write(record, { environment: { ...environment, DSH_CLIENT_SOURCE_COMMIT: base } })
  expect(run('--verify-build', dest).stderr).toContain('DSH_CLIENT_SOURCE_COMMIT')
  write(pin, { ...source, base: commit })
  expect(run('--verify-build', dest).stderr).toContain('kernel pin and product metadata disagree')
}, 30_000)
