/** Export a headless tree from the packaged application with its own entry, then run the CLI the export carries. */
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { lstat, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { displayProductVersion } from '@deepseek-ai/dsh-product-version/bootstrap'
import { desktopNodeEnvironment } from '../src/node-environment.ts'
import type { DesktopRuntimeDescriptor } from '../src/runtime-tree.ts'
import library from '../../../packages/client/ui-agent-preset/src/client/security-references.json' with { type: 'json' }

/** Entries that the launcher and the runtime read from every export. */
const REQUIRED = [
  'dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js',
  'dsh/node_modules/@deepseek-ai/dsh-skill-playbooks/assets/shared/security-references.json',
  'runtime/versions.json',
  'bin/dsh',
  'bin/dsh.cmd',
]

/**
 * Verify that the shipped guide actually contains the reviewed text after bundling and archive extraction.
 * @param script - Extracted preset client module, without its source map.
 * @returns Number of distinct topics checked.
 */
export function verifySecurityExcerpts(script: string): number {
  if (!script.includes(library.revision) || !script.includes('Copyright (c) 2019 Swissky')) {
    throw new Error('desktop runtime: missing Security library attribution')
  }
  for (const item of library.entries) {
    if (![item.blob, item.topic, item.excerpt, item.zh.title, item.zh.fix, item.zh.verify, item.en.fix, item.en.verify]
      .every(text => script.includes(text))) {
      throw new Error(`desktop runtime: incomplete Security library topic ${item.topic}`)
    }
  }
  return library.entries.length
}

/**
 * Export the packaged application's headless tree and run the CLI that the export carries.
 *
 * `export-headless` runs inside the packaged Electron, which serves `app.asar` through its ASAR wrapper; no
 * other check copies the archived tree entry by entry. The export and its private home share one temporary
 * directory that is removed afterwards, and the application directory is only read.
 * @param executable - Packaged application executable, started in Node mode.
 * @param resourcesRuntime - `runtime` directory beside `app.asar`.
 * @param descriptor - Runtime descriptor of the packaged target.
 * @param environment - Environment already scrubbed for packaged child processes.
 * @returns Resolves after the entry exits, the export holds real files only, and its CLI reports the release version.
 * @throws When the entry fails, the export is incomplete, or the exported CLI reports another version.
 */
export async function smokeHeadlessExport(
  executable: string, resourcesRuntime: string, descriptor: DesktopRuntimeDescriptor, environment: NodeJS.ProcessEnv,
): Promise<void> {
  const parent = await mkdtemp(join(tmpdir(), 'desktop-headless-export-smoke-'))
  try {
    const output = join(parent, 'export')
    const entry = join(resourcesRuntime, 'cli', 'export-headless.js')
    const { stdout } = await promisify(execFile)(executable, ['--expose-internals', entry, '--out', output], {
      timeout: 600_000, windowsHide: true, env: desktopNodeEnvironment(executable, undefined, environment),
    })
    if (!stdout.startsWith(`Exported a headless DSHU tree to ${resolve(output)}`)) {
      throw new Error(`desktop runtime: headless export reported "${stdout.trim()}"`)
    }
    const files = await realFiles(output)
    const missing = REQUIRED.filter(file => !files.has(file))
    if (missing.length > 0) throw new Error(`desktop runtime: headless export is missing ${missing.join(', ')}`)
    const client = join(output, 'dsh/node_modules/@deepseek-ai/dsh-client-ui-agent-preset/lib/client.js')
    const topics = verifySecurityExcerpts(await readFile(client, 'utf8'))
    const playbooksLibrary = join(output, 'dsh/node_modules/@deepseek-ai/dsh-skill-playbooks/assets/shared/security-references.json')
    const expectedLibraryBytes = await readFile(new URL('../../../packages/client/ui-agent-preset/src/client/security-references.json', import.meta.url))
    const actualDigest = createHash('sha256').update(await readFile(playbooksLibrary)).digest('hex')
    const expectedDigest = createHash('sha256').update(expectedLibraryBytes).digest('hex')
    if (actualDigest !== expectedDigest) {
      throw new Error(`desktop runtime: exported skill-playbooks security-references.json digest mismatch (${actualDigest} != ${expectedDigest})`)
    }
    process.stdout.write(`desktop runtime: verified ${topics} offline Security guide excerpts with bilingual notes\n`)
    const launcher = join(output, 'bin', 'dsh')
    if (descriptor.platform !== 'win32' && ((await lstat(launcher)).mode & 0o111) === 0) {
      throw new Error('desktop runtime: exported bin/dsh is not executable')
    }
    const home = join(parent, 'home')
    const windows = descriptor.platform === 'win32'
    const version = await promisify(execFile)(windows ? 'cmd.exe' : launcher,
      windows ? ['/d', '/c', 'bin\\dsh.cmd', '--version'] : ['--version'], {
        cwd: output, timeout: 120_000, windowsHide: true, env: { ...environment, DSH_UNCENSORED_HOME: home, DSH_HOME: home },
      })
    const expected = displayProductVersion(descriptor.release.version)
    if (version.stdout.trim() !== expected) throw new Error(`desktop runtime: exported CLI reports ${version.stdout.trim()} instead of ${expected}`)
    process.stdout.write(`desktop runtime: headless export of ${files.size} entries passed and its CLI reports ${expected}\n`)
  } finally {
    await rm(parent, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
  }
}

/**
 * List the entries below a directory as slash-separated relative paths.
 * @param root - Directory to walk.
 * @returns Every file and directory below `root`; a directory path ends with a slash.
 * @throws When an entry is a symbolic link, which an export must not carry.
 */
async function realFiles(root: string): Promise<Set<string>> {
  const files = new Set<string>()
  const walk = async (directory: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(directory)) {
      const path = join(directory, entry)
      const relative = `${prefix}${entry}`
      const stat = await lstat(path)
      if (stat.isSymbolicLink()) throw new Error(`desktop runtime: headless export kept a link at ${relative}`)
      const isDirectory = stat.isDirectory()
      files.add(isDirectory ? `${relative}/` : relative)
      if (isDirectory) await walk(path, `${relative}/`)
    }
  }
  await walk(root, '')
  return files
}
