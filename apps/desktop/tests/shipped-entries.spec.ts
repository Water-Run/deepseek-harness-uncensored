import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { missingDeclaredEntries, verifyDeclaredEntries } from '../scripts/shipped-entries.ts'

const roots: string[] = []

/** Build a runtime root with one scoped package and the files it declares. */
function runtimeWith(manifest: Record<string, unknown>, entryFile: string | undefined): string {
  const root = mkdtempSync(join(tmpdir(), 'dshu-entries-'))
  roots.push(root)
  const pkg = join(root, 'node_modules', '@deepseek-ai', 'sample')
  mkdirSync(pkg, { recursive: true })
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: '@deepseek-ai/sample', ...manifest }))
  if (entryFile !== undefined) {
    mkdirSync(join(pkg, entryFile, '..'), { recursive: true })
    writeFileSync(join(pkg, entryFile), 'export {}\n')
  }
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('shipped runtime entries', () => {
  it('accepts a package whose declared main exists', () => {
    expect(missingDeclaredEntries(runtimeWith({ main: 'lib/index.js' }, 'lib/index.js'))).toEqual([])
  })

  it('reports a package that shipped src without its declared entry', () => {
    const root = runtimeWith({ main: 'lib/index.js' }, 'src/index.ts')
    expect(missingDeclaredEntries(root)).toEqual([{ name: 'sample', entry: 'lib/index.js' }])
    expect(() => verifyDeclaredEntries(root)).toThrow(/sample -> lib\/index\.js/u)
  })

  it('reads the default condition of the root export', () => {
    const manifest = { exports: { '.': { types: './lib/types/index.d.ts', default: './lib/index.js' } } }
    expect(missingDeclaredEntries(runtimeWith(manifest, 'lib/index.js'))).toEqual([])
    expect(missingDeclaredEntries(runtimeWith(manifest, 'src/index.ts'))).toEqual([{ name: 'sample', entry: './lib/index.js' }])
  })

  it('skips packages that declare no runtime entry', () => {
    expect(missingDeclaredEntries(runtimeWith({ exports: { './package.json': './package.json' } }, undefined))).toEqual([])
  })
})
