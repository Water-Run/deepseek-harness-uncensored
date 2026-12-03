/** Convert discovered package manifests into portable bundler workspace patterns. */
import { readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import ts from 'typescript'

/**
 * Keep filesystem separators from becoming escapes in workspace globs.
 * @param manifests - Repository-relative manifest paths returned by filesystem discovery.
 * @returns Package directory patterns using forward slashes on every host.
 */
export function workspacePackageGlobs(manifests: readonly string[]): string[] {
  return manifests.map(path => posix.dirname(path.replaceAll('\\', '/')))
}

/**
 * Identify private workspaces that expose only TypeScript declarations.
 * @param directory - Workspace package root.
 * @param manifest - Parsed manifest when the caller already has it.
 * @returns Whether this package has no runtime entry to bundle or publish.
 */
export function isPrivateDeclarationPackage(directory: string, manifest: { private?: boolean; exports?: Record<string, unknown> } =
  JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))): boolean {
  if (manifest.private !== true || !manifest.exports) return false
  const entries = Object.entries(manifest.exports).filter(([key]) => key !== './package.json')
  if (entries.length === 0 || !entries.every(([, entry]) =>
    entry !== null && typeof entry === 'object' && 'types' in entry
    && typeof entry.types === 'string' && Object.keys(entry).length === 1)) return false
  const config = ts.readConfigFile(join(directory, 'tsconfig.json'), ts.sys.readFile)
  return config.error === undefined && config.config?.compilerOptions?.emitDeclarationOnly === true
}
