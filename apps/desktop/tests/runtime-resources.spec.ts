/** Launch paths of the bundled Desktop runtime, including the Linux Host Node. */

import { describe, expect, it } from 'vitest'
import { desktopHostNode, desktopRuntimeResources } from '../src/runtime-resources.ts'

const resources = '/installation/resources'
const primaryRuntime = `${resources}/runtime/primary-runtime`

/** Split an absolute path so expectations hold with either separator. */
const segments = (path: string): string[] => path.split(/[\\/]/u)

function packaged(platform: 'linux' | 'win32' | 'darwin', environment: Record<string, string | undefined> = {}) {
  return desktopRuntimeResources({
    development: false,
    platform,
    execPath: '/installation/deepseek-harness-uncensored',
    resourcesPath: resources,
    appPath: `${resources}/app.asar`,
    environment,
  })
}

describe('desktopHostNode', () => {
  it('launches packaged Linux Hosts with the bundled standalone Node', () => {
    expect(segments(desktopHostNode('linux', '/installation/electron', primaryRuntime))).toEqual(
      ['', 'installation', 'resources', 'runtime', 'primary-runtime', 'dependencies', 'node', 'bin', 'node'],
    )
  })

  it.each(['win32', 'darwin'] as const)('keeps Electron Node mode for packaged %s', (platform) => {
    expect(desktopHostNode(platform, '/installation/electron', primaryRuntime)).toBe('/installation/electron')
  })
})

describe('desktopRuntimeResources', () => {
  it('uses bundled pnpm and the standalone Host Node in a packaged Linux build', () => {
    const paths = packaged('linux')
    expect(segments(paths.node)).toEqual(
      ['', 'installation', 'resources', 'runtime', 'primary-runtime', 'dependencies', 'node', 'bin', 'node'],
    )
    expect(segments(paths.nodeBin)).toEqual(['', 'installation', 'resources', 'runtime', 'bin'])
    expect(segments(paths.pnpm)).toEqual(
      ['', 'installation', 'resources', 'runtime', 'primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'],
    )
    expect(segments(paths.dsh)).toEqual(['', 'installation', 'resources', 'app.asar.unpacked', 'dsh'])
  })

  it.each(['win32', 'darwin'] as const)('launches packaged %s Hosts with Electron', (platform) => {
    expect(packaged(platform).node).toBe('/installation/deepseek-harness-uncensored')
    expect(segments(packaged(platform).dsh)).toEqual(['', 'installation', 'resources', 'app.asar', 'dsh'])
  })

  it('ignores packaged path overrides in the environment', () => {
    const paths = packaged('linux', {
      DSH_DESKTOP_PNPM_ENTRY: '/override/pnpm.mjs', DSH_DESKTOP_DSH_DIR: '/override/dsh',
    })
    expect(segments(paths.pnpm)).toEqual(
      ['', 'installation', 'resources', 'runtime', 'primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'],
    )
    expect(segments(paths.dsh)).toEqual(['', 'installation', 'resources', 'app.asar.unpacked', 'dsh'])
  })

  it('resolves a development launch from the repository with its own overrides', () => {
    const paths = desktopRuntimeResources({
      development: true,
      platform: 'linux',
      execPath: '/repository/node_modules/electron/dist/electron',
      resourcesPath: resources,
      appPath: '/repository/apps/desktop',
      environment: { DSH_DESKTOP_PNPM_ENTRY: '/override/pnpm.mjs', DSH_DESKTOP_DSH_DIR: '/override/dsh' },
    })
    expect(paths.node).toBe('/repository/node_modules/electron/dist/electron')
    expect(segments(paths.nodeBin)).toEqual(['', 'repository', 'apps', 'desktop', 'scripts', 'node-bin'])
    expect(paths.pnpm).toBe('/override/pnpm.mjs')
    expect(paths.dsh).toBe('/override/dsh')
  })

  it('falls back to the development workspace paths without overrides', () => {
    const paths = desktopRuntimeResources({
      development: true, platform: 'win32', execPath: '/electron.exe', resourcesPath: resources,
      appPath: '/repository/apps/desktop', environment: {},
    })
    expect(segments(paths.pnpm)).toEqual(['', 'repository', 'apps', 'desktop', 'node_modules', 'pnpm', 'bin', 'pnpm.mjs'])
    expect(segments(paths.dsh)).toEqual(['', 'repository', 'apps', 'desktop', '.desktop-build', 'development', 'project'])
  })
})
