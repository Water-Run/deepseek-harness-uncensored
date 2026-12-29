/** Resolve Linux packaging worker concurrency and installer formats. */

/** FPM uses this product filename in the sandbox helper's absolute launch path. */
export const LINUX_ARM64_DIRECTORY = 'DeepSeekHarnessUncensored'

/** Arch package dependencies for the same runtime libraries declared by the DEB and RPM packages. */
export const LINUX_PACMAN_DEPENDENCIES = [
  'gtk3',
  'libnotify',
  'nss',
  'libxss',
  'libxtst',
  'xdg-utils',
  'at-spi2-core',
  'util-linux-libs',
  'libsecret',
  'alsa-lib',
  'mesa',
]

/** Compression used inside the Arch package, matching current `pacman` distributions. */
export const LINUX_PACMAN_COMPRESSION = 'zstd'

/**
 * List the installer formats one Linux architecture publishes.
 * RPM ships with x64 only; Debian, pacman, and the portable tar ship for both architectures.
 * @param {string} arch Linux payload architecture.
 * @returns {readonly ('deb' | 'rpm' | 'pacman' | 'tar.gz')[]} Formats electron-builder builds for this architecture.
 */
export function linuxPackageFormats(arch) {
  if (arch === 'x64') return ['deb', 'rpm', 'pacman', 'tar.gz']
  if (arch === 'arm64') return ['deb', 'pacman', 'tar.gz']
  throw new Error(`desktop package: unsupported Linux architecture ${String(arch)}`)
}

/**
 * Validate the package preparation limit without platform signing settings.
 * @param {NodeJS.ProcessEnv} environment Loaded Linux packaging settings.
 * @returns {{packConcurrency: number}} Package workers, defaulting to four.
 */
export function resolveLinuxPackageSettings(environment) {
  const value = environment.DSH_DESKTOP_LINUX_PACK_CONCURRENCY ?? '4'
  if (!/^[1-9]\d*$/u.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('desktop package: DSH_DESKTOP_LINUX_PACK_CONCURRENCY must be a positive integer')
  }
  return { packConcurrency: Number(value) }
}
