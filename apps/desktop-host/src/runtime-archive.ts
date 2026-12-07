/** Locate the Electron archive containing a prepared Desktop runtime and name the REA executables inside its payload. */
import { basename, dirname, join } from 'node:path'

/**
 * Locate the archive containing a packaged runtime.
 * @param runtimeDir - Prepared or ASAR-contained runtime directory.
 * @returns Parent archive path, or undefined for a prepared directory.
 */
export function runtimeArchivePath(runtimeDir: string): string | undefined {
  const parent = dirname(runtimeDir)
  return basename(parent) === 'app.asar' ? parent : undefined
}

/**
 * Resolve the primary-runtime executables that the bundled REA uses.
 * @param primaryRuntime - Prepared primary-runtime payload directory.
 * @returns Environment variables naming this platform's Node and Kuna executables.
 */
export function reaRuntimeEnvironment(primaryRuntime: string): { DSH_REA_NODE_PATH: string; DSH_REA_KUNA_PATH: string } {
  const executable = process.platform === 'win32'
  return {
    DSH_REA_NODE_PATH: join(primaryRuntime, 'dependencies', 'node', 'bin', executable ? 'node.exe' : 'node'),
    DSH_REA_KUNA_PATH: join(primaryRuntime, 'dependencies', 'kuna', 'bin', executable ? 'kuna.exe' : 'kuna'),
  }
}
