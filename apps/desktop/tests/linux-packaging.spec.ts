/** Linux target identity, isolated packaging settings and user command feedback. */
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { parseDesktopPackageInvocation, resolveDesktopPackageTarget } from '../scripts/package-target.ts'
import { desktopTargetBuildPaths } from '../scripts/desktop-build-paths.mjs'
import { createElectronBuilderConfig } from '../scripts/electron-builder-config.mjs'
import { loadDesktopPackageEnvironment, localUnsignedPackageEnvironment, validateDesktopPackageEnvironment } from '../scripts/desktop-package-environment.mjs'
import { linuxPackageFormats, resolveLinuxPackageSettings } from '../scripts/linux-package-settings.mjs'
import { presentCommandManagement } from '../src/command-management.ts'
import { en, zh } from '../src/locale.ts'

it('selects a native Linux x64 target with independent outputs and product identity', () => {
  expect(resolveDesktopPackageTarget('linux-x64', 'linux', 'x64')).toMatchObject({
    platform: 'linux', arch: 'x64', builderPlatform: '--linux', builderArch: '--x64',
  })
  expect(parseDesktopPackageInvocation(['--unsigned', '--dir'], 'linux', 'x64')).toMatchObject({
    target: { name: 'linux-x64' }, unsigned: true, directory: true,
  })
  expect(() => parseDesktopPackageInvocation(['--skip-notarization'], 'linux', 'x64')).toThrow('macOS')
  expect(desktopTargetBuildPaths('linux-x64').runtime).not.toBe(desktopTargetBuildPaths('win-x64').runtime)
  const config = createElectronBuilderConfig({ DSH_DESKTOP_UNSIGNED: '1' }, 'linux', 'x64')
  expect(config.appId).toBe('com.deepseek.dsh.uncensored')
  expect(config.linux).toMatchObject({ executableName: 'deepseek-harness-uncensored', syncDesktopName: true, target: ['deb', 'rpm', 'tar.gz'] })
  expect(config.protocols).toEqual([{ name: 'DeepSeek Harness Uncensored', schemes: ['dshu'] }])
  expect(config.publish).toEqual([{ provider: 'generic', url: 'https://github.com/Water-Run/deepseek-harness-uncensored/releases/latest/download/', channel: 'latest' }])
  // The Linux Host runs on the bundled Node, which reads plain files rather than the archive.
  expect(config.asarUnpack).toContain('**/dsh/**/*')
})

it('packages the Linux hicolor icon set and status tray bitmap', async () => {
  const { createElectronBuilderConfig } = await import('../scripts/electron-builder-config.mjs')
  const config = createElectronBuilderConfig({ DSH_DESKTOP_UNSIGNED: '1' }, 'linux', 'x64')
  const iconDirectory = config.linux.icon
  expect((await stat(iconDirectory)).isDirectory()).toBe(true)
  for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) {
    const png = await readFile(join(iconDirectory, `${size}x${size}.png`))
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size])
  }
  const tray = config.extraResources.find(resource => resource.to === 'tray.png')
  expect(tray?.from).toMatch(/resources[\\/]tray-linux\.png$/u)
  expect(await readFile(tray!.from)).toEqual(await readFile(new URL('../resources/tray-linux.png', import.meta.url)))
  expect(config.extraResources.find(resource => resource.to === 'tray.ico')).toBeUndefined()
  const windows = createElectronBuilderConfig({ DSH_DESKTOP_UNSIGNED: '1' }, 'win32', 'x64')
  const windowsTray = windows.extraResources.find(resource => resource.to === 'tray.ico')
  expect(await readFile(windowsTray!.from)).toEqual(await readFile(new URL('../resources/tray-windows.ico', import.meta.url)))
  expect(windows.extraResources.find(resource => resource.to === 'tray.png')).toBeUndefined()
})

it('selects a native Linux arm64 target that publishes the Debian package without RPM', () => {
  expect(resolveDesktopPackageTarget('linux-arm64', 'linux', 'arm64')).toMatchObject({
    platform: 'linux', arch: 'arm64', builderPlatform: '--linux', builderArch: '--arm64',
  })
  expect(parseDesktopPackageInvocation([], 'linux', 'arm64')).toMatchObject({ target: { name: 'linux-arm64' } })
  expect(desktopTargetBuildPaths('linux-arm64').runtime).not.toBe(desktopTargetBuildPaths('linux-x64').runtime)
  const config = createElectronBuilderConfig({ DSH_DESKTOP_UNSIGNED: '1' }, 'linux', 'arm64')
  expect(config.linux).toMatchObject({ target: ['deb', 'tar.gz'] })
  expect(linuxPackageFormats('x64')).toEqual(['deb', 'rpm', 'tar.gz'])
  expect(linuxPackageFormats('arm64')).toEqual(['deb', 'tar.gz'])
  expect(() => linuxPackageFormats('ia32')).toThrow('unsupported Linux architecture')
})

it('reads Linux settings without borrowing Apple or Windows signing configuration', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dshu-linux-settings-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, '.env.linux'), 'DSH_DESKTOP_APP_ID=com.deepseek.dsh.uncensored\nDSH_DESKTOP_LINUX_PACK_CONCURRENCY=2\n')
  const settings = loadDesktopPackageEnvironment('linux', {
    APPLE_ID: 'must-not-propagate', DSH_DESKTOP_WINDOWS_TOKEN_PIN: 'must-not-propagate', PATH: 'tool-path',
  }, root)
  expect(settings).toEqual({ DSH_DESKTOP_APP_ID: 'com.deepseek.dsh.uncensored', DSH_DESKTOP_LINUX_PACK_CONCURRENCY: '2', PATH: 'tool-path' })
  expect(() => {
    validateDesktopPackageEnvironment(settings, { platform: 'linux', arch: 'x64' })
  }).not.toThrow()
  await writeFile(join(root, '.env.linux'), 'CSC_LINK=wrong-platform\n')
  expect(() => loadDesktopPackageEnvironment('linux', {}, root)).toThrow('unsupported setting CSC_LINK')
})

it('retains the local Linux worker limit while excluding release credentials', () => {
  const environment = localUnsignedPackageEnvironment({ DSH_DESKTOP_LINUX_PACK_CONCURRENCY: '2',
    APPLE_ID: 'excluded', DSH_DESKTOP_WINDOWS_TOKEN_PIN: 'excluded' })
  expect(resolveLinuxPackageSettings(environment)).toEqual({ packConcurrency: 2 })
  expect(environment.APPLE_ID).toBeUndefined()
  expect(environment.DSH_DESKTOP_WINDOWS_TOKEN_PIN).toBeUndefined()
})

it.each(['0', '-1', '1.5', '', '9007199254740992'])('rejects an invalid Linux worker limit %s', (value) => {
  expect(() => resolveLinuxPackageSettings({ DSH_DESKTOP_LINUX_PACK_CONCURRENCY: value })).toThrow('positive integer')
})

it.each([en, zh])('reports an installed user command missing from the Linux shell PATH', (messages) => {
  const dialog = presentCommandManagement({ managed: true, available: true, destination: '/home/example/.local/bin/dsh-uncensored' }, messages, 'linux')
  expect(dialog.type).toBe('warning')
  expect(dialog.detail).toContain('/home/example/.local/bin')
  expect(dialog.detail).toContain('PATH')
})
