/** Headless export publishes a self-contained tree and refuses to publish into an occupied destination. */

import { spawn } from 'node:child_process'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { exportHeadless } from '../src/headless-export-entry.ts'

/** Installed layout: `app.asar/dsh` beside `runtime`, with the payload Node the launcher runs. */
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-headless-export-'))
  onTestFinished(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  const resources = join(root, 'resources')
  const entry = join(resources, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')
  mkdirSync(join(entry, '..'), { recursive: true })
  writeFileSync(join(resources, 'app.asar', 'dsh', 'package.json'), '{"type":"module"}\n')
  writeFileSync(entry, 'process.stdout.write(JSON.stringify({ args: process.argv.slice(2), home: process.env.DSH_HOME }))\n')
  const payload = join(resources, 'runtime', 'primary-runtime', 'dependencies', 'node', 'bin', process.platform === 'win32' ? 'node.exe' : 'node')
  mkdirSync(join(payload, '..'), { recursive: true })
  // The launcher is exercised through this stand-in, so the export test never depends on a real interpreter.
  writeFileSync(payload, process.platform === 'win32' ? '' : '#!/bin/sh\nprintf \'payload-node %s\\n\' "$*"\n')
  if (process.platform !== 'win32') chmodSync(payload, 0o755)
  writeFileSync(join(resources, 'runtime', 'versions.json'), '{"schemaVersion":1}\n')
  return { root, resources, output: join(root, 'export') }
}

it('publishes the runtime, the DSH tree and both launchers', () => {
  const f = fixture()
  expect(exportHeadless({ resources: f.resources, output: f.output })).toBe(f.output)
  expect(existsSync(join(f.output, 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js'))).toBe(true)
  expect(readFileSync(join(f.output, 'runtime', 'versions.json'), 'utf8')).toContain('schemaVersion')
  expect(readFileSync(join(f.output, 'bin', 'dsh'), 'utf8')).toContain('dsh-desktop-host/lib/cli.js')
  expect(readFileSync(join(f.output, 'bin', 'dsh.cmd'), 'utf8')).toContain('node.exe')
  expect(existsSync(`${f.output}.partial`)).toBe(false)
})

it.skipIf(process.platform === 'win32')('runs the exported CLI through the payload interpreter', async () => {
  const f = fixture()
  exportHeadless({ resources: f.resources, output: f.output })
  const child = spawn(join(f.output, 'bin', 'dsh'), ['--version'], { stdio: 'pipe' })
  let stdout = ''
  child.stdout.setEncoding('utf8').on('data', (text: string) => { stdout += text })
  const failure = new Promise<never>((_, reject) => { child.once('error', reject) })
  const code = await Promise.race([new Promise<number | null>((resolve) => { child.once('close', resolve) }), failure])
  expect(code).toBe(0)
  // The launcher passes the exported entry, the version argument, and the payload interpreter in that order.
  expect(stdout).toContain('payload-node --expose-internals')
  expect(stdout).toContain(join('dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js'))
  expect(stdout).toContain('--version')
})

it.skipIf(process.platform === 'win32')('materializes linked payload entries instead of copying the links', () => {
  const f = fixture()
  symlinkSync(join(f.resources, 'runtime', 'versions.json'), join(f.resources, 'runtime', 'versions-link.json'))
  // A relative link to another link ends at the file, not at the link in between.
  symlinkSync('versions-link.json', join(f.resources, 'runtime', 'versions-chain.json'))
  exportHeadless({ resources: f.resources, output: f.output })
  for (const name of ['versions-link.json', 'versions-chain.json']) {
    const copied = join(f.output, 'runtime', name)
    expect(lstatSync(copied).isSymbolicLink()).toBe(false)
    expect(readFileSync(copied, 'utf8')).toContain('schemaVersion')
  }
})

it('materializes a linked directory instead of copying the link', () => {
  const f = fixture()
  // A junction needs no privilege on Windows; elsewhere the type is ignored and a symbolic link is created.
  symlinkSync(join(f.resources, 'runtime', 'primary-runtime'), join(f.resources, 'runtime', 'linked-runtime'), process.platform === 'win32' ? 'junction' : 'file')
  exportHeadless({ resources: f.resources, output: f.output })
  const copied = join(f.output, 'runtime', 'linked-runtime')
  expect(lstatSync(copied).isSymbolicLink()).toBe(false)
  expect(existsSync(join(copied, 'dependencies', 'node', 'bin', process.platform === 'win32' ? 'node.exe' : 'node'))).toBe(true)
})

it('copies empty files and nested directories of the archived tree', () => {
  const f = fixture()
  const dsh = join(f.resources, 'app.asar', 'dsh')
  mkdirSync(join(dsh, 'deep', 'x'), { recursive: true })
  writeFileSync(join(dsh, 'empty.bin'), '')
  writeFileSync(join(dsh, 'deep', 'x', 'y.txt'), 'yankee\n')
  exportHeadless({ resources: f.resources, output: f.output })
  expect(readFileSync(join(f.output, 'dsh', 'empty.bin'), 'utf8')).toBe('')
  expect(readFileSync(join(f.output, 'dsh', 'deep', 'x', 'y.txt'), 'utf8')).toBe('yankee\n')
})

it('refuses a destination that already holds entries and leaves it untouched', () => {
  const f = fixture()
  mkdirSync(f.output, { recursive: true })
  writeFileSync(join(f.output, 'keep.txt'), 'kept\n')
  expect(() => exportHeadless({ resources: f.resources, output: f.output })).toThrow('is not empty')
  expect(readFileSync(join(f.output, 'keep.txt'), 'utf8')).toBe('kept\n')
  expect(existsSync(`${f.output}.partial`)).toBe(false)
})

it('refuses a destination left by an interrupted run instead of overwriting it', () => {
  const f = fixture()
  mkdirSync(`${f.output}.partial`, { recursive: true })
  expect(() => exportHeadless({ resources: f.resources, output: f.output })).toThrow('remove it first')
  expect(existsSync(f.output)).toBe(false)
})

it('rejects an installation without the archived DSH tree', async () => {
  const f = fixture()
  await rm(join(f.resources, 'app.asar'), { recursive: true, force: true })
  expect(() => exportHeadless({ resources: f.resources, output: f.output })).toThrow('app.asar/dsh is missing')
  expect(existsSync(f.output)).toBe(false)
})

it('rejects a directory link back to the archive root and cleans up staging', () => {
  const f = fixture()
  const dsh = join(f.resources, 'app.asar', 'dsh')
  symlinkSync(dsh, join(dsh, 'loop'), 'junction')
  expect(() => exportHeadless(f)).toThrow('circular link')
  expect(existsSync(f.output)).toBe(false)
  expect(existsSync(`${f.output}.partial`)).toBe(false)
})
