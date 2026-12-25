import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { sanitizeVendoredMarkdown } from '../../../scripts/sync-payloads-knowledge.mjs'
import { verifySeepKnowledgeAssets } from '../../../scripts/sync-seep-knowledge.mjs'
import { missingDeclaredEntries, verifyDeclaredEntries } from '../scripts/shipped-entries.ts'

const roots: string[] = []
const seepSource = resolve(import.meta.dirname, '../../../packages/skill/seep-knowledge')
const payloadsSource = resolve(import.meta.dirname, '../../../packages/skill/payloads-knowledge')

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
    expect(() => { verifyDeclaredEntries(root) }).toThrow(/sample -> lib\/index\.js/u)
  })

  it('reads the default condition of the root export', () => {
    const manifest = { exports: { '.': { types: './lib/types/index.d.ts', default: './lib/index.js' } } }
    expect(missingDeclaredEntries(runtimeWith(manifest, 'lib/index.js'))).toEqual([])
    expect(missingDeclaredEntries(runtimeWith(manifest, 'src/index.ts'))).toEqual([{ name: 'sample', entry: './lib/index.js' }])
  })

  it('skips packages that declare no runtime entry', () => {
    expect(missingDeclaredEntries(runtimeWith({ exports: { './package.json': './package.json' } }, undefined))).toEqual([])
  })

  it('checks both fetch implementations and rejects a directory in place of a module', () => {
    const manifest = { exports: { '.': { node: './lib/node.js', default: './lib/browser.js' } } }
    const root = runtimeWith(manifest, 'lib/browser.js')
    expect(missingDeclaredEntries(root)).toEqual([{ name: 'sample', entry: './lib/node.js' }])
    const node = join(root, 'node_modules', '@deepseek-ai', 'sample', 'lib/node.js')
    writeFileSync(node, 'export {}\n')
    expect(missingDeclaredEntries(root)).toEqual([])
    unlinkSync(node)
    mkdirSync(node)
    expect(missingDeclaredEntries(root)).toEqual([{ name: 'sample', entry: './lib/node.js' }])
    expect(missingDeclaredEntries(runtimeWith(manifest, 'lib/node.js'))).toEqual([{ name: 'sample', entry: './lib/browser.js' }])
  })

  it('rejects a runtime that omits the entire Seep package', () => {
    expect(() => { verifyDeclaredEntries(runtimeWith({ main: 'index.js' }, 'index.js')) }).toThrow(/Seep: .*directory/u)
  })
})

describe('shipped Seep reference text', () => {
  function staged() {
    const root = runtimeWith({ main: 'index.js' }, 'index.js')
    const pkg = join(root, 'node_modules', '@deepseek-ai', 'dsh-skill-seep-knowledge')
    mkdirSync(join(pkg, 'lib'), { recursive: true })
    writeFileSync(join(pkg, 'lib/index.js'), 'export {}\n')
    for (const name of ['package.json', 'seep-knowledge.lock.json']) copyFileSync(join(seepSource, name), join(pkg, name))
    cpSync(join(seepSource, 'assets'), join(pkg, 'assets'), { recursive: true })
    const payloads = join(root, 'node_modules', '@deepseek-ai', 'dsh-skill-payloads-knowledge')
    mkdirSync(join(payloads, 'lib'), { recursive: true })
    writeFileSync(join(payloads, 'lib/index.js'), 'export {}\n')
    for (const name of ['package.json', 'payloads-knowledge.lock.json']) copyFileSync(join(payloadsSource, name), join(payloads, name))
    cpSync(join(payloadsSource, 'assets'), join(payloads, 'assets'), { recursive: true })
    return { root, pkg, payloads }
  }

  it('rejects a runtime that omits the PayloadsAllTheThings package', () => {
    const { root, payloads } = staged()
    rmSync(payloads, { recursive: true, force: true })
    expect(() => { verifyDeclaredEntries(root) }).toThrow(/PayloadsAllTheThings: .*directory/u)
  })

  it('accepts the pinned corpus, licenses and entry skill', () => {
    expect(() => { verifyDeclaredEntries(staged().root) }).not.toThrow()
  })

  it.each([
    'assets/kb/ctf-website/techniques/24-database/03-nosql-injection.md',
    'assets/exe-reverse/coverage/route-inventory.md',
    'assets/exe-reverse/precedents/README.md',
  ])('requires the previously omitted or nested article %s', (relative) => {
    const { root, pkg } = staged()
    unlinkSync(join(pkg, relative))
    expect(() => { verifyDeclaredEntries(root) }).toThrow(relative)
  })

  it.each([
    ['assets/licenses/exe-reverse-MIT.txt', 'missing'],
    ['assets/skills/seep-knowledge/SKILL.md', 'changed'],
    ['assets/softseep/unlisted.js', 'extra'],
    ['assets/softseep/nested/unlisted.md', 'extra'],
  ] as const)('rejects a %s asset discrepancy (%s)', (relative, change) => {
    const { root, pkg } = staged()
    const path = join(pkg, relative)
    if (change === 'missing') unlinkSync(path)
    else {
      mkdirSync(join(path, '..'), { recursive: true })
      writeFileSync(path, 'fixture')
    }
    expect(() => { verifyDeclaredEntries(root) }).toThrow(relative)
  })

  it('rejects a replacement lock even if it describes the altered file', () => {
    const { root, pkg } = staged()
    const lockPath = join(pkg, 'seep-knowledge.lock.json')
    const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as { files: Record<string, { local: string; sha256: string }> }
    const entry = lock.files['LICENSE']!
    writeFileSync(join(pkg, entry.local), '')
    entry.sha256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    writeFileSync(lockPath, JSON.stringify(lock))
    expect(() => { verifyDeclaredEntries(root) }).toThrow('package lock differs from the source lock')
  })

  it('rejects a linked directory under the packaged assets', () => {
    const { root, pkg } = staged()
    symlinkSync(join(pkg, 'lib'), join(pkg, 'assets', 'linked'), process.platform === 'win32' ? 'junction' : 'dir')
    expect(() => { verifyDeclaredEntries(root) }).toThrow('unexpected asset assets/linked')
  })

  it('requires a runtime entry even when the package drops its declaration', () => {
    const { root, pkg } = staged()
    writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-skill-seep-knowledge' }))
    expect(() => { verifyDeclaredEntries(root) }).toThrow('must declare and ship lib/index.js')
  })

  it('compares the reference lock with the article counts shown by the product', () => {
    const { root, pkg } = staged()
    const reference = join(root, 'packages', 'skill', 'seep-knowledge')
    mkdirSync(reference, { recursive: true })
    copyFileSync(join(seepSource, 'seep-knowledge.lock.json'), join(reference, 'seep-knowledge.lock.json'))
    const product = JSON.parse(readFileSync(resolve(seepSource, '../../../product.json'), 'utf8')) as { seep: { softseepNotes: number } }
    product.seep.softseepNotes += 1
    writeFileSync(join(root, 'product.json'), JSON.stringify(product))
    expect(() => verifySeepKnowledgeAssets(pkg, root)).toThrow('inconsistent corpus record for assets/softseep')
  })

  it('sanitizes inline PHP command-execution snippets and rejects unsanitized PayloadsAllTheThings assets', () => {
    const snippet = '<' + '?php ' + 'system(' + '$_GET["cmd"]); ?' + '>'
    const sample = Buffer.from(`SELECT '${snippet}';\nSELECT '<?php phpinfo(); ?>';\n`, 'utf8')
    const sanitized = sanitizeVendoredMarkdown(sample).toString('utf8')
    expect(sanitized).toContain("SELECT '[PHP_EXEC_SNIPPET_REDACTED]';")
    expect(sanitized).toContain("SELECT '<?php phpinfo(); ?>';")

    const { root, payloads } = staged()
    writeFileSync(join(payloads, 'assets/topics/File Inclusion/LFI-to-RCE.md'), `# LFI\n${snippet}\n`)
    expect(() => { verifyDeclaredEntries(root) }).toThrow(/unsanitized inline PHP execution snippet/u)
  })
})
