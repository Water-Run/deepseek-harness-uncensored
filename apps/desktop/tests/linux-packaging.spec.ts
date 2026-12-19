/** Linux target identity, isolated packaging settings and user command feedback. */
import { spawnSync } from 'node:child_process'
import { chmod, lstat, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { parseDesktopPackageInvocation, resolveDesktopPackageTarget } from '../scripts/package-target.ts'
import { desktopTargetBuildPaths } from '../scripts/desktop-build-paths.mjs'
import { createElectronBuilderConfig } from '../scripts/electron-builder-config.mjs'
import { linuxPackageMode, normalizeLinuxPackageModes } from '../scripts/linux-package-permissions.mjs'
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
  expect(config.linux).toMatchObject({ executableName: 'deepseek-harness-uncensored', syncDesktopName: true, target: ['deb', 'rpm', 'AppImage', 'tar.gz'] })
  expect(config.deb.afterRemove).toMatch(/scripts[\\/]linux-after-remove\.sh$/u)
  expect(config.deb.fpm).toEqual(['--before-install', expect.stringMatching(/scripts[\\/]linux-deb-preinstall\.sh$/u)])
  expect(config.rpm.afterRemove).toMatch(/scripts[\\/]linux-after-remove\.sh$/u)
  expect(config.rpm.fpm).toEqual(['--rpm-posttrans', expect.stringMatching(/scripts[\\/]linux-rpm-posttrans\.sh$/u)])
  expect(config.protocols).toEqual([{ name: 'DeepSeek Harness Uncensored', schemes: ['dshu'] }])
  expect(config.publish).toEqual([{ provider: 'generic', url: 'https://github.com/Water-Run/deepseek-harness-uncensored/releases/latest/download/', channel: 'latest' }])
  // The Linux Host runs on the bundled Node, which reads plain files rather than the archive.
  expect(config.asarUnpack).toContain('**/dsh/**/*')
})

it.each(['x64', 'arm64'] as const)('packages the Linux hicolor icon set and status tray bitmap on %s', async (arch) => {
  const config = createElectronBuilderConfig({ DSH_DESKTOP_UNSIGNED: '1' }, 'linux', arch)
  const iconDirectory = config.linux.icon
  expect((await stat(iconDirectory)).isDirectory()).toBe(true)
  for (const size of [16, 24, 32, 48, 64, 128, 256, 512]) {
    const png = await readFile(join(iconDirectory, `${String(size)}x${String(size)}.png`))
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
  expect(linuxPackageFormats('x64')).toEqual(['deb', 'rpm', 'AppImage', 'tar.gz'])
  expect(linuxPackageFormats('arm64')).toEqual(['deb', 'tar.gz'])
  expect(() => linuxPackageFormats('ia32')).toThrow('unsupported Linux architecture')
})

it('narrows Linux formats to an environment-selected subset in canonical order', () => {
  expect(linuxPackageFormats('x64', { DSH_DESKTOP_LINUX_PACK_FORMATS: 'AppImage' })).toEqual(['AppImage'])
  expect(linuxPackageFormats('x64', { DSH_DESKTOP_LINUX_PACK_FORMATS: 'tar.gz, AppImage, deb' })).toEqual(['deb', 'AppImage', 'tar.gz'])
  expect(linuxPackageFormats('x64', { DSH_DESKTOP_LINUX_PACK_FORMATS: '' })).toEqual(['deb', 'rpm', 'AppImage', 'tar.gz'])
  expect(() => linuxPackageFormats('arm64', { DSH_DESKTOP_LINUX_PACK_FORMATS: 'rpm' })).toThrow('unsupported Linux package format "rpm"')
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

it('derives installed modes independently of the build host filesystem', () => {
  expect(linuxPackageMode(0o040700, true)).toBe(0o755)
  expect(linuxPackageMode(0o100600, false)).toBe(0o644)
  expect(linuxPackageMode(0o100700, false)).toBe(0o755)
  expect(linuxPackageMode(0o104700, false)).toBe(0o4755)
})

it.skipIf(process.platform === 'win32')('applies POSIX modes to the staged tree without following symlinks', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dshu-linux-modes-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const resources = join(root, 'resources')
  await mkdir(join(resources, 'nested'), { recursive: true, mode: 0o700 })
  await writeFile(join(resources, 'readme.txt'), 'x', { mode: 0o600 })
  await writeFile(join(resources, 'tool'), 'x', { mode: 0o700 })
  await writeFile(join(resources, 'setuid-tool'), 'x', { mode: 0o700 })
  await chmod(join(resources, 'setuid-tool'), 0o4700)
  await writeFile(join(resources, 'nested', 'data.bin'), 'x', { mode: 0o600 })
  await symlink('readme.txt', join(resources, 'link'))
  normalizeLinuxPackageModes(resources)
  expect((await stat(resources)).mode & 0o7777).toBe(0o755)
  expect((await stat(join(resources, 'readme.txt'))).mode & 0o7777).toBe(0o644)
  expect((await stat(join(resources, 'tool'))).mode & 0o7777).toBe(0o755)
  expect((await stat(join(resources, 'setuid-tool'))).mode & 0o7777).toBe(0o4755)
  expect((await stat(join(resources, 'nested'))).mode & 0o7777).toBe(0o755)
  expect((await stat(join(resources, 'nested', 'data.bin'))).mode & 0o7777).toBe(0o644)
  expect((await lstat(join(resources, 'link'))).isSymbolicLink()).toBe(true)
})

it('guards Linux command alternatives during upgrades and restores them for RPM transactions', async () => {
  const afterRemove = await readFile(new URL('../scripts/linux-after-remove.sh', import.meta.url), 'utf8')
  expect(afterRemove).toContain('case "$1" in')
  expect(afterRemove).toContain('upgrade|failed-upgrade|abort-install|abort-upgrade')
  expect(afterRemove).toContain("update-alternatives --remove '${executable}'")
  const posttrans = await readFile(new URL('../scripts/linux-rpm-posttrans.sh', import.meta.url), 'utf8')
  expect(posttrans).toContain("if [ ! -x '/opt/DeepSeek Harness Uncensored/deepseek-harness-uncensored' ]")
  expect(posttrans).toContain("update-alternatives --install '/usr/bin/deepseek-harness-uncensored'")
})

it.skipIf(process.platform === 'win32')('keeps alternatives across upgrades and restores them after an RPM transaction', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dshu-linux-scripts-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  const bin = join(root, 'bin')
  const log = join(root, 'calls.log')
  await mkdir(bin, { recursive: true })
  await writeFile(log, '')
  await writeFile(join(bin, 'update-alternatives'), '#!/bin/sh\nprintf \'%s\\n\' "$*" >> "$DSHU_ALT_LOG"\n', { mode: 0o755 })
  await chmod(join(bin, 'update-alternatives'), 0o755)
  await writeFile(join(bin, 'apparmor_status'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  await chmod(join(bin, 'apparmor_status'), 0o755)
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}`, DSHU_ALT_LOG: log }

  const afterRemove = (await readFile(join(import.meta.dirname, '../scripts/linux-after-remove.sh'), 'utf8'))
    .replaceAll('${executable}', 'deepseek-harness-uncensored')
    .replaceAll('${sanitizedProductName}', 'DeepSeek Harness Uncensored')
    .replace("APPARMOR_PROFILE_DEST='/etc/apparmor.d/deepseek-harness-uncensored'", `APPARMOR_PROFILE_DEST='${join(root, 'profile')}'`)
  const afterRemovePath = join(root, 'after-remove.sh')
  await writeFile(afterRemovePath, afterRemove)
  const callAfterRemove = async (arg: string): Promise<string> => {
    await writeFile(log, '')
    const result = spawnSync('bash', [afterRemovePath, arg], { env, encoding: 'utf8' })
    expect(result.status, result.stderr).toBe(0)
    return readFile(log, 'utf8')
  }
  for (const arg of ['upgrade', 'failed-upgrade', 'abort-install', 'abort-upgrade', '1']) {
    expect(await callAfterRemove(arg)).toBe('')
  }
  for (const arg of ['0', 'remove', 'purge']) {
    expect(await callAfterRemove(arg))
      .toBe('--remove deepseek-harness-uncensored /opt/DeepSeek Harness Uncensored/deepseek-harness-uncensored\n')
  }

  const target = join(root, 'opt', 'deepseek-harness-uncensored')
  const link = join(root, 'usr-bin', 'deepseek-harness-uncensored')
  const profile = join(root, 'apparmor-profile')
  const profileTarget = join(root, 'etc', 'profile')
  await mkdir(join(root, 'opt'), { recursive: true })
  await mkdir(join(root, 'usr-bin'), { recursive: true })
  await writeFile(target, 'executable', { mode: 0o755 })
  await chmod(target, 0o755)
  await writeFile(profile, 'profile')
  const posttrans = (await readFile(join(import.meta.dirname, '../scripts/linux-rpm-posttrans.sh'), 'utf8'))
    .replaceAll("'/opt/DeepSeek Harness Uncensored/deepseek-harness-uncensored'", `'${target}'`)
    .replaceAll("'/usr/bin/deepseek-harness-uncensored'", `'${link}'`)
    .replaceAll("'/opt/DeepSeek Harness Uncensored/resources/apparmor-profile'", `'${profile}'`)
    .replaceAll("'/etc/apparmor.d/deepseek-harness-uncensored'", `'${profileTarget}'`)
  const posttransPath = join(root, 'posttrans.sh')
  await writeFile(posttransPath, posttrans)
  await writeFile(log, '')
  const installed = spawnSync('bash', [posttransPath], { env, encoding: 'utf8' })
  expect(installed.status, installed.stderr).toBe(0)
  expect(await readFile(log, 'utf8')).toBe(`--install ${link} deepseek-harness-uncensored ${target} 100\n`)
  await rm(target)
  await writeFile(log, '')
  const absent = spawnSync('bash', [posttransPath], { env, encoding: 'utf8' })
  expect(absent.status, absent.stderr).toBe(0)
  expect(await readFile(log, 'utf8')).toBe('')
})
