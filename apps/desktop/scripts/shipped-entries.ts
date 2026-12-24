/**
 * Verify that every shipped `@deepseek-ai` package declares a runtime entry that exists.
 *
 * A package publishes `main` or `exports['.']`, normally `lib/index.js` produced by the
 * bundle step, and the desktop runtime copies whatever the build emitted. A package whose
 * TypeScript project is missing from every aggregate, or whose tsconfig emits declarations
 * only, ships `src/` without `lib/`; the Host then logs `failed to import` for it and any
 * service it provides stays absent. Checking the copied tree catches that before packaging.
 */
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { verifySeepKnowledgeAssets } from '../../../scripts/sync-seep-knowledge.mjs'
import { verifyPayloadsKnowledgeAssets } from '../../../scripts/sync-payloads-knowledge.mjs'

/** Package whose entry is declared in the manifest. */
interface DeclaredEntry {
  readonly name: string
  readonly entry: string
}

/** Resolve the runtime entries of a package, including separate Node and browser implementations. */
function declaredEntries(manifest: Record<string, unknown>): string[] {
  const exportsField = manifest.exports
  if (typeof exportsField === 'string') return [exportsField]
  if (exportsField !== null && typeof exportsField === 'object') {
    const root = (exportsField as Record<string, unknown>)['.']
    if (typeof root === 'string') return [root]
    if (root !== null && typeof root === 'object') {
      const conditions = root as Record<string, unknown>
      const entries = [conditions.node, conditions.import, conditions.browser, conditions.default]
        .filter((path): path is string => typeof path === 'string')
      if (entries.length) return [...new Set(entries)]
    }
  }
  return typeof manifest.main === 'string' ? [manifest.main] : []
}

/**
 * List packages under a runtime's `node_modules/@deepseek-ai` whose declared entry is missing.
 * @param runtimeRoot - Prepared desktop runtime directory.
 * @returns Absolute package directories whose declared entry file does not exist.
 */
export function missingDeclaredEntries(runtimeRoot: string): readonly DeclaredEntry[] {
  const scope = join(runtimeRoot, 'node_modules', '@deepseek-ai')
  if (!existsSync(scope)) return []
  const missing: DeclaredEntry[] = []
  for (const name of readdirSync(scope).sort()) {
    const directory = join(scope, name)
    if (!statSync(directory).isDirectory()) continue
    const manifestPath = join(directory, 'package.json')
    if (!existsSync(manifestPath)) continue
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
    for (const entry of declaredEntries(manifest)) {
      if (!statSync(join(directory, entry), { throwIfNoEntry: false })?.isFile()) missing.push({ name, entry })
    }
  }
  return missing
}

/**
 * Verify the materialized runtime entries and the required Seep text package against the build checkout.
 * @param runtimeRoot - Prepared desktop runtime directory.
 */
export function verifyDeclaredEntries(runtimeRoot: string): void {
  const missing = missingDeclaredEntries(runtimeRoot)
  if (missing.length) {
    const detail = missing.map(item => `${item.name} -> ${item.entry}`).join(', ')
    throw new Error(`desktop runtime: declared entry missing for ${detail}`)
  }
  const seep = join(runtimeRoot, 'node_modules', '@deepseek-ai', 'dsh-skill-seep-knowledge')
  const result = verifySeepKnowledgeAssets(seep)
  const manifest = JSON.parse(readFileSync(join(seep, 'package.json'), 'utf8')) as Record<string, unknown>
  const entries = declaredEntries(manifest)
  if (entries.length !== 1 || entries[0]?.replace(/^\.\//u, '') !== 'lib/index.js'
    || !lstatSync(join(seep, 'lib'), { throwIfNoEntry: false })?.isDirectory()
    || !lstatSync(join(seep, 'lib/index.js'), { throwIfNoEntry: false })?.isFile()) {
    throw new Error('desktop runtime: Seep must declare and ship lib/index.js')
  }
  console.log(`desktop runtime: verified Seep ${result.commit}, ${result.files} upstream files and the entry skill`)
  const payloads = join(runtimeRoot, 'node_modules', '@deepseek-ai', 'dsh-skill-payloads-knowledge')
  const payloadsResult = verifyPayloadsKnowledgeAssets(payloads)
  const payloadsManifest = JSON.parse(readFileSync(join(payloads, 'package.json'), 'utf8')) as Record<string, unknown>
  const payloadsEntries = declaredEntries(payloadsManifest)
  if (payloadsEntries.length !== 1 || payloadsEntries[0]?.replace(/^\.\//u, '') !== 'lib/index.js'
    || !lstatSync(join(payloads, 'lib'), { throwIfNoEntry: false })?.isDirectory()
    || !lstatSync(join(payloads, 'lib/index.js'), { throwIfNoEntry: false })?.isFile()) {
    throw new Error('desktop runtime: PayloadsAllTheThings must declare and ship lib/index.js')
  }
  console.log(`desktop runtime: verified PayloadsAllTheThings ${payloadsResult.commit}, ${payloadsResult.files} upstream files and the entry skill`)
}
