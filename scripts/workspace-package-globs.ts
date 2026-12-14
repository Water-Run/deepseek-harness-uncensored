/** Convert discovered package manifests into portable bundler workspace patterns. */
import { existsSync, globSync, readFileSync } from 'node:fs'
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
 * Discover all package directories compiled by the workspace bundler.
 * @param root - Workspace root.
 * @returns Portable directory patterns including the nested IM workspaces.
 */
export function bundleWorkspaces(root: string): string[] {
  return workspacePackageGlobs(globSync(['vendor/*/package.json', 'vendor/im/*/package.json', 'packages/*/*/package.json'], { cwd: root }))
}

/**
 * Check the compiler inputs of the default Host bundle and packages with conditional entry points.
 * @param directory - Package root after Host compilation.
 * @returns Whether the package has an emitted entry for tsdown.
 */
export function hasHostBundleInput(directory: string): boolean {
  return ['index', 'startup', 'node', 'browser'].some(name => existsSync(join(directory, 'lib/types', name + '.js')))
}

/**
 * Identify private workspaces that expose only TypeScript declarations.
 * @param directory - Workspace package root.
 * @param manifest - Parsed manifest when the caller already has it.
 * @returns Whether this package has no runtime entry to bundle or publish.
 */
export function isPrivateDeclarationPackage(
  directory: string, manifest: { private?: boolean; exports?: Record<string, unknown> }
    = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')) as { private?: boolean; exports?: Record<string, unknown> },
): boolean {
  if (manifest.private !== true || !manifest.exports) return false
  const entries = Object.entries(manifest.exports).filter(([key]) => key !== './package.json')
  if (entries.length === 0 || !entries.every(([, entry]) =>
    entry !== null && typeof entry === 'object' && 'types' in entry
    && typeof entry.types === 'string' && Object.keys(entry).length === 1)) return false
  const config = ts.readConfigFile(join(directory, 'tsconfig.json'), file => ts.sys.readFile(file))
  const raw: unknown = config.config
  if (config.error || typeof raw !== 'object' || !raw || !('compilerOptions' in raw)) return false
  const options = raw.compilerOptions
  return typeof options === 'object' && options !== null && 'emitDeclarationOnly' in options && options.emitDeclarationOnly === true
}
