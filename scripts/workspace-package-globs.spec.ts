/** Windows manifest paths still select the packages whose artifacts Desktop bundles. */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, win32 } from 'node:path'
import { build } from 'tsdown'
import { expect, it, onTestFinished } from 'vitest'
import { bundleWorkspaces, hasHostBundleInput, isPrivateDeclarationPackage, workspacePackageGlobs } from './workspace-package-globs.ts'

it('selects nested IM workspaces and conditional fetch entries, excluding declaration-only output', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-conditional-deps-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  for (const [name, entry] of [
    ['vendor/im/adapter-qq', 'index.js'], ['vendor/fetch-file', 'node.js'],
    ['vendor/browser', 'browser.js'], ['packages/core/types', 'index.d.ts'],
  ] as const) {
    const directory = join(root, name)
    await mkdir(join(directory, 'lib/types'), { recursive: true })
    await writeFile(join(directory, 'package.json'), '{}')
    await writeFile(join(directory, 'lib/types', entry), 'export {}\n')
  }
  const selected = bundleWorkspaces(root).filter(dir => hasHostBundleInput(join(root, dir)))
  expect(selected.sort()).toEqual(['vendor/browser', 'vendor/fetch-file', 'vendor/im/adapter-qq'])
})

it('excludes a private declaration package only when both its exports and compiler have no runtime output', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-declaration-package-'))
  onTestFinished(() => rm(directory, { recursive: true, force: true }))
  const manifest = { private: true, exports: { '.': { types: './types.d.ts' }, './package.json': './package.json' } }
  await writeFile(join(directory, 'package.json'), JSON.stringify(manifest))
  await writeFile(join(directory, 'tsconfig.json'), JSON.stringify({ compilerOptions: { emitDeclarationOnly: true } }))
  expect(isPrivateDeclarationPackage(directory)).toBe(true)
  await writeFile(join(directory, 'package.json'), JSON.stringify({ ...manifest, private: false }))
  expect(isPrivateDeclarationPackage(directory)).toBe(false)
  await writeFile(join(directory, 'package.json'), JSON.stringify({ ...manifest, exports: { '.': { types: './types.d.ts', default: './index.js' } } }))
  expect(isPrivateDeclarationPackage(directory)).toBe(false)
  await writeFile(join(directory, 'package.json'), JSON.stringify(manifest))
  await writeFile(join(directory, 'tsconfig.json'), '{}')
  expect(isPrivateDeclarationPackage(directory)).toBe(false)
})

it('selects workspace packages from Windows and POSIX manifest paths', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'dsh-workspace-globs-'))
  onTestFinished(() => rm(cwd, { recursive: true, force: true }))
  const manifests = ['packages\\util\\atomic-write\\package.json', 'vendor/cordis/package.json']
  for (const [index, directory] of ['packages/util/atomic-write', 'vendor/cordis'].entries()) {
    await mkdir(join(cwd, directory, 'src'), { recursive: true })
    await writeFile(join(cwd, directory, 'package.json'), JSON.stringify({ name: `fixture-${index}`, type: 'module' }))
    await writeFile(join(cwd, directory, 'src/index.ts'), `export const value = ${index}\n`)
  }
  const options = { cwd, config: false as const, entry: ['src/index.ts'], write: false, dts: false, logLevel: 'silent' as const }
  const selected = await build({ ...options, workspace: workspacePackageGlobs(manifests) })
  expect(selected).toHaveLength(2)
  const unnormalized = await build({ ...options, workspace: manifests.map(path => win32.dirname(path)) })
  expect(unnormalized.map(bundle => bundle.config.name)).toEqual(['fixture-1'])
})
