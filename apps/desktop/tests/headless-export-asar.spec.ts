/** Electron serves `app.asar` through its ASAR wrapper, whose `cpSync` copies single files only; the export walks the archive itself. */

import { spawnSync } from 'node:child_process'
import { existsSync, lstatSync, symlinkSync } from 'node:fs'
import type { WriteStream } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { finished } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const builderRequire = createRequire(require.resolve('app-builder-lib/package.json'))
const { createPackageWithOptions } = builderRequire('@electron/asar') as {
  createPackageWithOptions: (source: string, destination: string, options: object) => Promise<WriteStream>
}
// Desktop's downloaded Electron binary is not installed by ordinary workspace dependency setup.
const electronInstalled = existsSync(join(dirname(require.resolve('electron')), 'path.txt'))
const entry = fileURLToPath(new URL('../src/headless-export-entry.ts', import.meta.url))
const runner = fileURLToPath(new URL('./fixtures/headless-export-runner.mjs', import.meta.url))
const payloadNode = join('runtime', 'primary-runtime', 'dependencies', 'node', 'bin', process.platform === 'win32' ? 'node.exe' : 'node')

it.skipIf(!electronInstalled)('exports the archived DSH tree through Electron', { timeout: 120_000 }, async () => {
  const electron = require('electron') as string
  const root = await mkdtemp(join(tmpdir(), 'dsh-headless-asar-'))
  try {
    const source = join(root, 'source')
    const cli = join(source, 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')
    await mkdir(dirname(cli), { recursive: true })
    await writeFile(join(source, 'dsh', 'package.json'), '{"type":"module"}\n')
    await writeFile(cli, 'process.stdout.write("exported cli")\n')
    await writeFile(join(source, 'dsh', 'empty.txt'), '')
    await mkdir(join(source, 'dsh', 'native'), { recursive: true })
    await writeFile(join(source, 'dsh', 'native', 'addon.node'), 'native payload\n')
    // A link stored in the archive, on hosts allowed to create one.
    let linked = true
    try {
      symlinkSync('package.json', join(source, 'dsh', 'linked.json'))
      symlinkSync('linked.json', join(source, 'dsh', 'indirect.json'))
      symlinkSync('native', join(source, 'dsh', 'linked-native'), 'dir')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EPERM' && (error as NodeJS.ErrnoException).code !== 'EACCES') throw error
      linked = false
    }
    // The install path carries a space and non-ASCII text, as user directories do.
    const resources = join(root, '安装 目录', 'resources')
    await mkdir(resources, { recursive: true })
    await finished(await createPackageWithOptions(source, join(resources, 'app.asar'), { unpack: '**/*.node' }))
    await mkdir(dirname(join(resources, payloadNode)), { recursive: true })
    await writeFile(join(resources, payloadNode), '')
    const runtime = join(resources, 'runtime')
    symlinkSync(join(runtime, 'primary-runtime'), join(runtime, 'interpreter'), 'junction')
    const output = join(root, 'export')
    const result = spawnSync(electron, ['--expose-internals', runner, entry, resources, output], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 60_000, windowsHide: true,
    })
    expect(result.error).toBeUndefined()
    expect(result.signal).toBeNull()
    expect(result.status, result.stderr).toBe(0)
    const dsh = join(output, 'dsh')
    expect(await readFile(join(dsh, 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js'), 'utf8')).toContain('exported cli')
    // Packed, empty, unpacked and linked entries all leave the archive as real files.
    expect(await readFile(join(dsh, 'package.json'), 'utf8')).toBe('{"type":"module"}\n')
    expect(await readFile(join(dsh, 'empty.txt'), 'utf8')).toBe('')
    expect(await readFile(join(dsh, 'native', 'addon.node'), 'utf8')).toBe('native payload\n')
    if (linked) {
      for (const name of ['linked.json', 'indirect.json', 'linked-native']) expect(lstatSync(join(dsh, name)).isSymbolicLink()).toBe(false)
      expect(await readFile(join(dsh, 'indirect.json'), 'utf8')).toBe('{"type":"module"}\n')
      expect(await readFile(join(dsh, 'linked-native', 'addon.node'), 'utf8')).toBe('native payload\n')
    }
    expect(existsSync(join(output, payloadNode))).toBe(true)
    const interpreter = join(output, 'runtime', 'interpreter')
    expect(lstatSync(interpreter).isDirectory()).toBe(true)
    expect(existsSync(join(interpreter, 'dependencies', 'node', 'bin'))).toBe(true)
    expect(existsSync(`${output}.partial`)).toBe(false)
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  }
})
