/** Android runtime overlay composition and evaluation gate against the shipped web profile. */
import { createRequire } from 'node:module'
import { posix, resolve } from 'node:path'
import { Script } from 'node:vm'
import { composeEntries, loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const OVERLAY_PATH = resolve(import.meta.dirname, '../../../../../android/runtime/android.overlay.yml')

function readBundlePatches(pkgName: string) {
  const pkgJsonPath = require.resolve(`${pkgName}/package.json`)
  const manifest = require(pkgJsonPath) as { dsh?: { bundle?: { patch?: string | string[] } } }
  const raw = manifest.dsh?.bundle?.patch
  const files = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : []
  return files
    .filter(file => file !== './cua.patch.yml')
    .map(file => loadOverlayPatches(pkgName, resolve(pkgJsonPath, '..', file)))
}

function isJsExpr(value: unknown): value is { readonly __jsExpr: string } {
  return typeof value === 'object' && value !== null && typeof (value as Record<string, unknown>).__jsExpr === 'string'
}

describe('Android runtime overlay', () => {
  it('targets existing web-profile rows and evaluates every !!js config cleanly', () => {
    const webLayers = [
      ...readBundlePatches('@deepseek-ai/dsh-base'),
      ...readBundlePatches('@deepseek-ai/dsh-web-app'),
    ]
    const baseline = composeEntries(webLayers)
    const baselineIds = new Set(baseline.map(entry => entry.id))

    const overlay = loadOverlayPatches('android-overlay', OVERLAY_PATH)
    expect(overlay.length).toBeGreaterThan(0)
    for (const row of overlay) {
      if ('id' in row && typeof row.id === 'string') {
        expect(baselineIds.has(row.id), `android.overlay.yml targets missing web row "${row.id}"`).toBe(true)
      }
    }

    const composed = composeEntries([...webLayers, overlay])
    const byId = new Map(composed.map(entry => [entry.id, entry]))

    const connection = byId.get('connection')?.config as Record<string, unknown> | undefined
    expect(connection?.recovery).toMatchObject({ followBrowserNetwork: false })
    const trustedHosts = connection?.trustedHosts
    expect(isJsExpr(trustedHosts)).toBe(true)
    if (isJsExpr(trustedHosts)) {
      expect(() => new Script(`(${trustedHosts.__jsExpr})`)).not.toThrow()
    }

    const promptAppends = byId.get('prompt-appends')?.config as { presets?: string[]; environmentPrompt?: boolean } | undefined
    expect(promptAppends?.environmentPrompt).toBe(true)
    expect(promptAppends?.presets).toEqual(['safety/destructive-operations', 'runtime/android-proot'])

    const workspace = byId.get('workspace-controller')?.config as Record<string, unknown> | undefined
    const documentsDirectory = workspace?.documentsDirectory
    expect(isJsExpr(documentsDirectory)).toBe(true)
    if (isJsExpr(documentsDirectory)) {
      const script = new Script(`(${documentsDirectory.__jsExpr})`)
      const evaluate = (proc: { env: Record<string, string | undefined> }): unknown =>
        script.runInNewContext({ process: proc })
      const evaluated = evaluate({ env: { HOME: '/data/data/com.dshuai/files/home' } })
      expect(evaluated).toBe('/data/data/com.dshuai/files/home/work')
      expect(posix.isAbsolute(evaluated as string)).toBe(true)
      expect(evaluate({ env: {} })).toBeUndefined()
    }
  })
})
