/** Check that the shipped DSHU composition still mounts the rows the product is built on. */
import { globSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { EntryOptions } from '@deepseek-ai/cordis-plugin-loader'
import { loadOverlayPatches } from '../packages/boot/app-boot/src/index.ts'
import { bundlePatchPaths, composeEntries } from '../packages/boot/app-boot/src/profile.ts'
import type { DshBundleManifest } from '../packages/util/package-manifest/src/types.ts'

/** One row a shipped bundle must keep mounting, and the package it must load. */
export interface ProductRow {
  /** Bundle directory that owns the row. */
  bundle: 'packages/bundle/base' | 'packages/bundle/web-app'
  /** Loader entry id. */
  id: string
  /** Plugin package name the row loads. */
  name: string
}

/** Rows that carry the product's own behavior; a merge must not drop or disable them. */
export const PRODUCT_ROWS: readonly ProductRow[] = [
  { bundle: 'packages/bundle/base', id: 'uncensored-armor', name: '@deepseek-ai/dsh-uncensored-armor' },
  { bundle: 'packages/bundle/base', id: 'refusal-retry', name: '@deepseek-ai/dsh-refusal-retry' },
  { bundle: 'packages/bundle/base', id: 'prompt-appends', name: '@deepseek-ai/dsh-prompt-appends' },
  { bundle: 'packages/bundle/web-app', id: 'rea', name: '@deepseek-ai/dsh-rea' },
  { bundle: 'packages/bundle/web-app', id: 'seep-knowledge', name: '@deepseek-ai/dsh-skill-seep-knowledge' },
  { bundle: 'packages/bundle/web-app', id: 'payloads-knowledge', name: '@deepseek-ai/dsh-skill-payloads-knowledge' },
  { bundle: 'packages/bundle/web-app', id: 'skill-playbooks', name: '@deepseek-ai/dsh-skill-playbooks' },
]

/** What the composition check found for one row. */
export interface RowFinding {
  readonly row: string
  readonly problem: 'missing' | 'disabled' | 'renamed' | 'no-runtime-entry'
  readonly detail: string
}

/**
 * Compose one bundle's patch files exactly as the launcher does.
 * @param root - repository root.
 * @param bundle - bundle directory relative to {@link root}.
 * @returns The composed Loader entries.
 */
export function composeBundle(root: string, bundle: string): EntryOptions[] {
  const manifest = JSON.parse(readFileSync(join(root, bundle, 'package.json'), 'utf8')) as {
    dsh?: { bundle?: DshBundleManifest }
  }
  const declared = manifest.dsh?.bundle
  if (declared === undefined) throw new Error(`${bundle}: package declares no dsh.bundle.patch`)
  return composeEntries([bundlePatchPaths(bundle, declared).flatMap(file => loadOverlayPatches('verify-dshu-product-rows', resolve(root, file)))])
}

/** The fields a composed entry exposes to this check. */
interface ComposedEntry {
  readonly id?: string
  readonly name?: string
  readonly disabled?: unknown
  readonly config?: unknown
}

/**
 * Flatten a composed tree into every entry it mounts.
 *
 * A row may sit at the top of a bundle patch or inside the plugin list of a
 * mounted agent preset, and a preset may nest `cordis:group` entries whose own
 * `config` is another entry list. Both shapes are real mounts, so a row check
 * that only read the top level would report a mounted row as missing.
 * @param entries - composed Loader entries, at any depth.
 * @returns Every mounted entry, outermost first.
 */
export function flattenComposedEntries(entries: readonly EntryOptions[]): ComposedEntry[] {
  const flat: ComposedEntry[] = []
  const visit = (list: readonly unknown[]): void => {
    for (const item of list) {
      if (typeof item !== 'object' || item === null) continue
      const entry = item as ComposedEntry
      flat.push(entry)
      const config = entry.config
      if (Array.isArray(config)) {
        visit(config)
        continue
      }
      const plugins = typeof config === 'object' && config !== null ? (config as { plugins?: unknown }).plugins : undefined
      if (Array.isArray(plugins)) visit(plugins)
    }
  }
  visit(entries)
  return flat
}

/**
 * Find the rows a shipped composition must keep, and reject a dropped or disabled one.
 * @param entries - composed Loader entries of one bundle.
 * @param rows - rows expected in that bundle.
 * @returns One finding per row that is missing, renamed, or disabled.
 */
export function assessProductRows(entries: readonly EntryOptions[], rows: readonly ProductRow[]): RowFinding[] {
  const findings: RowFinding[] = []
  const composed = flattenComposedEntries(entries)
  for (const row of rows) {
    const byId = composed.find(entry => entry.id === row.id)
    const byName = composed.filter(entry => entry.name === row.name)
    if (byId === undefined && byName.length === 0) {
      findings.push({ row: row.id, problem: 'missing', detail: `${row.name} is not mounted in ${row.bundle}` })
      continue
    }
    const entry = byId ?? byName[0]
    if (entry === undefined) {
      findings.push({ row: row.id, problem: 'missing', detail: `${row.name} is not mounted in ${row.bundle}` })
      continue
    }
    if (entry.disabled === true) {
      findings.push({ row: row.id, problem: 'disabled', detail: `${row.name} is mounted disabled` })
      continue
    }
    if (entry.name !== row.name) {
      findings.push({ row: row.id, problem: 'renamed', detail: `${row.id} now loads ${String(entry.name)} instead of ${row.name}` })
    }
  }
  return findings
}

/**
 * Check that a plugin package ships a runtime entry, so a composed row can load it.
 * @param root - repository root.
 * @param name - workspace package name.
 * @returns A finding when the manifest exposes no runtime entry or omits its build output.
 */
export function assessRuntimeEntry(root: string, name: string): RowFinding[] {
  const manifestPath = globSync('packages/*/*/package.json', { cwd: root })
    .map(path => join(root, path))
    .find(path => (JSON.parse(readFileSync(path, 'utf8')) as { name?: string }).name === name)
  if (manifestPath === undefined) return [{ row: name, problem: 'no-runtime-entry', detail: 'package manifest not found' }]
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    exports?: Record<string, { default?: string } | string>
    files?: string[]
  }
  const root_ = manifest.exports?.['.']
  const entry = typeof root_ === 'string' ? root_ : root_?.default
  if (entry === undefined) {
    return [{ row: name, problem: 'no-runtime-entry', detail: `${dirname(manifestPath)} exposes no runtime entry for "."` }]
  }
  if (!(manifest.files ?? []).some(pattern => pattern.startsWith('lib/') && pattern.includes('.js'))) {
    return [{ row: name, problem: 'no-runtime-entry', detail: `${name} publishes no built JavaScript under lib/` }]
  }
  return []
}

if (import.meta.main) {
  const root = resolve(import.meta.dirname, '..')
  const findings: RowFinding[] = []
  for (const bundle of new Set(PRODUCT_ROWS.map(row => row.bundle))) {
    findings.push(...assessProductRows(composeBundle(root, bundle), PRODUCT_ROWS.filter(row => row.bundle === bundle)))
  }
  for (const name of new Set(PRODUCT_ROWS.map(row => row.name))) findings.push(...assessRuntimeEntry(root, name))
  console.log(JSON.stringify({ expected: PRODUCT_ROWS.map(row => `${row.bundle}#${row.id}`), findings }, null, 2))
  if (findings.length > 0) process.exitCode = 1
}
