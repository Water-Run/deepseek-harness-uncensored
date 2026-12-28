/** Verify macOS afterSign ad-hoc re-signing, designated requirements, and entitlement gates. */

import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { createElectronBuilderConfig } from '../scripts/electron-builder-config.mjs'
import { resolveMacOSAppUpdateFeed, writeMacOSAppUpdateConfig } from '../scripts/macos-app-update-config.mjs'

vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(),
  spawnSync: vi.fn(),
}))

afterEach(() => { vi.resetAllMocks() })

const ENTITLEMENTS_XML = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<plist version="1.0"><dict>',
  '<key>com.apple.security.cs.allow-jit</key><true/>',
  '<key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>',
  '<key>com.apple.security.cs.disable-library-validation</key><true/>',
  '<key>com.apple.security.device.audio-input</key><true/>',
  '</dict></plist>',
].join('\n')

function ok(stdout = '', stderr = '') {
  return { pid: 1, output: [null, stdout, stderr], stdout, stderr, status: 0, signal: null }
}

async function createPackagedMacContext(config: ReturnType<typeof createElectronBuilderConfig>) {
  const appOutDir = await mkdtemp(join(tmpdir(), 'dshu-macos-aftersign-'))
  onTestFinished(() => rm(appOutDir, { recursive: true, force: true }))
  const productFilename = 'DeepSeek Harness Uncensored'
  const appPath = resolve(appOutDir, `${productFilename}.app`)
  const resourcesDir = join(appPath, 'Contents', 'Resources')
  const updaterCacheDirName = 'deepseek-harness-uncensored-updater'
  await mkdir(resourcesDir, { recursive: true })
  await writeMacOSAppUpdateConfig(resourcesDir, resolveMacOSAppUpdateFeed(config.publish), updaterCacheDirName)
  const context = {
    electronPlatformName: 'darwin',
    appOutDir,
    packager: {
      appInfo: { productFilename, updaterCacheDirName },
      config: { publish: config.publish },
    },
  } as Parameters<typeof config.afterSign>[0]
  return { appPath, context }
}

describe('macOS afterSign ad-hoc and entitlement checks', () => {
  it('re-signs unsigned macOS builds with a stable identifier requirement and verifies entitlements', async () => {
    const appId = 'com.deepseek.dsh.uncensored'
    const config = createElectronBuilderConfig({ DSH_DESKTOP_APP_ID: appId, DSH_DESKTOP_UNSIGNED: '1' }, 'darwin', 'arm64')
    const { appPath, context } = await createPackagedMacContext(config)
    vi.mocked(spawnSync)
      .mockReturnValueOnce(ok())
      .mockReturnValueOnce(ok())
      .mockReturnValueOnce(ok())
      .mockReturnValueOnce(ok('', `Identifier=${appId}\nCodeDirectory v=20500 flags=0x10002(adhoc,runtime)\nSignature=adhoc\n`))
      .mockReturnValueOnce(ok(`designated => identifier "${appId}"\n`, `Executable=${appPath}\n`))
      .mockReturnValueOnce(ok(ENTITLEMENTS_XML, `Executable=${appPath}\n`))

    await expect(config.afterSign(context)).resolves.toBeUndefined()

    expect(vi.mocked(spawnSync).mock.calls.map(call => call.slice(0, 2))).toEqual([
      ['/usr/bin/codesign', [
        '--force', '--sign', '-', '--options', 'runtime',
        '--entitlements', config.mac.entitlements,
        '--requirements', `=designated => identifier "${appId}"`,
        appPath,
      ]],
      ['/usr/bin/codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath]],
      ['/usr/bin/codesign', ['--verify', '--strict', '-R', `=identifier "${appId}"`, appPath]],
      ['/usr/bin/codesign', ['--display', '--verbose=4', appPath]],
      ['/usr/bin/codesign', ['--display', '--requirements', '-', appPath]],
      ['/usr/bin/codesign', ['--display', '--entitlements', '-', '--xml', appPath]],
    ])
  })

  it('rejects unsigned macOS builds whose designated requirement falls back to cdhash', async () => {
    const appId = 'com.deepseek.dsh.uncensored'
    const config = createElectronBuilderConfig({ DSH_DESKTOP_APP_ID: appId, DSH_DESKTOP_UNSIGNED: '1' }, 'darwin', 'arm64')
    const { appPath, context } = await createPackagedMacContext(config)
    vi.mocked(spawnSync)
      .mockReturnValueOnce(ok())
      .mockReturnValueOnce(ok())
      .mockReturnValueOnce(ok())
      .mockReturnValueOnce(ok('', `Identifier=${appId}\nCodeDirectory v=20500 flags=0x10002(adhoc,runtime)\nSignature=adhoc\n`))
      .mockReturnValueOnce(ok('designated => cdhash H"94b4c75558ab773cdbab5367a6a13c92bf9f0db8"\n', `Executable=${appPath}\n`))

    await expect(config.afterSign(context)).rejects.toThrow(/designated requirement must be identifier/u)
  })

  it('rejects unsigned macOS builds missing JIT or unsigned executable memory entitlements', async () => {
    const appId = 'com.deepseek.dsh.uncensored'
    const config = createElectronBuilderConfig({ DSH_DESKTOP_APP_ID: appId, DSH_DESKTOP_UNSIGNED: '1' }, 'darwin', 'arm64')
    const { appPath, context } = await createPackagedMacContext(config)
    vi.mocked(spawnSync)
      .mockReturnValueOnce(ok())
      .mockReturnValueOnce(ok())
      .mockReturnValueOnce(ok())
      .mockReturnValueOnce(ok('', `Identifier=${appId}\nCodeDirectory v=20500 flags=0x10002(adhoc,runtime)\nSignature=adhoc\n`))
      .mockReturnValueOnce(ok(`designated => identifier "${appId}"\n`, `Executable=${appPath}\n`))
      .mockReturnValueOnce(ok('<plist version="1.0"><dict></dict></plist>', `Executable=${appPath}\n`))

    const missingEntitlements = /com\.apple\.security\.cs\.allow-jit.*com\.apple\.security\.cs\.allow-unsigned-executable-memory/u
    await expect(config.afterSign(context)).rejects.toThrow(missingEntitlements)
  })

  it('also verifies required entitlements after Developer ID signing', async () => {
    const signingIdentity = 'Example Company (TEAMID1234)'
    const teamId = 'TEAMID1234'
    const config = createElectronBuilderConfig({
      DSH_DESKTOP_APP_ID: 'com.example.desktop',
      DSH_DESKTOP_MACOS_SIGNING_IDENTITY: signingIdentity,
      DSH_DESKTOP_MACOS_TEAM_ID: teamId,
      DSH_DESKTOP_MACOS_SKIP_NOTARIZATION: '1',
    }, 'darwin', 'arm64')
    const { appPath, context } = await createPackagedMacContext(config)
    vi.mocked(spawnSync)
      .mockReturnValueOnce(ok())
      .mockReturnValueOnce(ok('', `Authority=Developer ID Application: ${signingIdentity}\nTeamIdentifier=${teamId}\n`))
      .mockReturnValueOnce(ok(ENTITLEMENTS_XML, `Executable=${appPath}\n`))

    await expect(config.afterSign(context)).resolves.toBeUndefined()
    expect(vi.mocked(spawnSync).mock.calls.map(call => call.slice(0, 2))).toEqual([
      ['/usr/bin/codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath]],
      ['/usr/bin/codesign', ['--display', '--verbose=4', appPath]],
      ['/usr/bin/codesign', ['--display', '--entitlements', '-', '--xml', appPath]],
    ])
  })
})
