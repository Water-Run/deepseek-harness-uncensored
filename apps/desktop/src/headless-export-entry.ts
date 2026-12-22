/** Copy the installed application into a plain-Node tree that runs the CLI without Electron or the ASAR archive. */

import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Installed resource directory holding `app.asar` and `runtime`; this worker sits at `runtime/cli/`. */
const RESOURCES = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** The exported tree: `dsh/` and `runtime/` beside a `bin/` launcher, which is the layout the Desktop CLI reads. */
export interface HeadlessExport {
  /** Directory holding `app.asar` and `runtime` in the installed application. */
  resources: string
  /** Destination that receives `dsh/`, `runtime/` and `bin/`. */
  output: string
}

/** POSIX launcher: run the exported DSH CLI with the Node runtime the export carries. */
const POSIX_LAUNCHER = `#!/bin/sh
# Run the exported DSHU CLI with the Node runtime the export carries.
set -e
launcher=$0
while [ -L "$launcher" ]; do
  directory=$(CDPATH= cd -- "$(dirname -- "$launcher")" && pwd -P)
  target=$(readlink "$launcher")
  case "$target" in
    /*) launcher=$target ;;
    *) launcher=$directory/$target ;;
  esac
done
out=$(CDPATH= cd -- "$(dirname -- "$launcher")/.." && pwd -P)
DSH_HOME=\${DSH_UNCENSORED_HOME:-"$HOME/.dsh-uncensored"}
export DSH_HOME
exec "$out/runtime/primary-runtime/dependencies/node/bin/node" --expose-internals \\
  "$out/dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js" "$@"
`

/** Windows launcher: the same command through the payload's `node.exe`. */
const WINDOWS_LAUNCHER = `@echo off
setlocal DisableDelayedExpansion
if not defined DSH_UNCENSORED_HOME set "DSH_UNCENSORED_HOME=%USERPROFILE%\\.dsh-uncensored"
set "DSH_HOME=%DSH_UNCENSORED_HOME%"
"%~dp0..\\runtime\\primary-runtime\\dependencies\\node\\bin\\node.exe" --expose-internals "%~dp0..\\dsh\\node_modules\\@deepseek-ai\\dsh-desktop-host\\lib\\cli.js" %*
exit /b %errorlevel%
`

/**
 * Reject a destination the export cannot publish into.
 * @param output - Requested destination.
 * @throws When the path is not a directory or already holds entries.
 */
function assertFreeOutput(output: string): void {
  if (!existsSync(output)) return
  if (!statSync(output).isDirectory()) throw new Error(`headless export: ${output} exists and is not a directory`)
  if (readdirSync(output).length > 0) throw new Error(`headless export: ${output} is not empty; choose another destination`)
}

/**
 * Copy the packaged runtime and DSH tree into a self-contained directory.
 *
 * The destination is published only after both trees and the launcher are in place: work happens in
 * `<output>.partial`, which is removed on failure, so a failed export never leaves a half-usable tree behind.
 * @param request - Installed resources to read and the destination to fill.
 * @returns The destination that now holds the exported tree.
 * @throws When a source tree is missing, the destination is occupied, or a copy fails.
 */
export function exportHeadless({ resources, output }: HeadlessExport): string {
  const dsh = join(resources, 'app.asar', 'dsh')
  const runtime = join(resources, 'runtime')
  for (const [name, path] of [['app.asar/dsh', dsh], ['runtime', runtime]] as const) {
    if (!existsSync(path)) throw new Error(`headless export: ${name} is missing from ${resources}`)
  }
  assertFreeOutput(output)
  const staging = `${output}.partial`
  if (existsSync(staging)) throw new Error(`headless export: ${staging} was left by an earlier run; remove it first`)
  mkdirSync(dirname(staging), { recursive: true })
  mkdirSync(staging)
  try {
    copyTree(dsh, join(staging, 'dsh'))
    copyTree(runtime, join(staging, 'runtime'))
    const bin = join(staging, 'bin')
    mkdirSync(bin)
    writeFileSync(join(bin, 'dsh'), POSIX_LAUNCHER)
    chmodSync(join(bin, 'dsh'), 0o755)
    writeFileSync(join(bin, 'dsh.cmd'), WINDOWS_LAUNCHER)
    // The destination was verified free; an empty directory cannot survive a rename on Windows.
    if (existsSync(output)) rmdirSync(output)
    renameSync(staging, output)
  } catch (error) {
    rmSync(staging, { recursive: true, force: true })
    throw error
  }
  return output
}

/**
 * Electron can copy individual ASAR files but cannot use cpSync on archived directories.
 * Resolve links explicitly in both trees. Electron can retain interpreter links even
 * with dereference enabled when copying the runtime beside the archive.
 * @param source - Installed file, directory or link.
 * @param destination - New entry under the private staging directory.
 * @param ancestors - Directories and links on the active branch.
 * @throws When an entry is unreadable, unsupported or links to an ancestor.
 */
function copyTree(source: string, destination: string, ancestors = new Set<string>()): void {
  if (ancestors.has(source)) throw new Error(`headless export: circular link at ${source}`)
  const stat = lstatSync(source)
  if (stat.isSymbolicLink()) {
    ancestors.add(source)
    copyTree(realpathSync(source), destination, ancestors)
    ancestors.delete(source)
    return
  }
  if (stat.isFile()) {
    // On Windows, Electron stages a temporary file per archived copy. POSIX copies
    // preserve the executable bits of the installed interpreters and tools.
    if (process.platform === 'win32') writeFileSync(destination, readFileSync(source))
    else copyFileSync(source, destination)
    return
  }
  if (!stat.isDirectory()) throw new Error(`headless export: unsupported entry ${source}`)
  ancestors.add(source)
  mkdirSync(destination)
  for (const entry of readdirSync(source)) copyTree(join(source, entry), join(destination, entry), ancestors)
  ancestors.delete(source)
}

if (import.meta.main) {
  try {
    const at = process.argv.indexOf('--out')
    const requested = at === -1 ? undefined : process.argv[at + 1]
    if (requested === undefined || requested === '') throw new Error('headless export: pass --out <directory>')
    const output = exportHeadless({ resources: RESOURCES, output: resolve(requested) })
    process.stdout.write(`Exported a headless DSHU tree to ${output}\nRun ${join(output, 'bin', 'dsh')} --version\n`)
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  }
}
