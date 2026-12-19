/** Resolve Linux packaging worker concurrency and installer formats. */

/** Full installer format list each Linux architecture publishes before workflow narrowing. */
const ARCH_FORMATS = {
  x64: ['deb', 'rpm', 'AppImage', 'tar.gz'],
  arm64: ['deb', 'tar.gz'],
}

/**
 * List the installer formats one Linux architecture publishes.
 * RPM and the AppImage ship with the x64 release only; the arm64 release publishes the Debian package and the portable tar.
 * DSH_DESKTOP_LINUX_PACK_FORMATS narrows the list to a comma-separated subset kept in canonical order; an AppImage-only build sets it to "AppImage".
 * @param {string} arch Linux payload architecture.
 * @param {NodeJS.ProcessEnv} [environment] Packaging environment whose optional format subset is honored.
 * @returns {readonly ('deb' | 'rpm' | 'AppImage' | 'tar.gz')[]} Formats electron-builder builds for this architecture.
 */
export function linuxPackageFormats(arch, environment = {}) {
  const formats = ARCH_FORMATS[arch]
  if (formats === undefined) throw new Error(`desktop package: unsupported Linux architecture ${String(arch)}`)
  const requested = environment.DSH_DESKTOP_LINUX_PACK_FORMATS?.split(',').map(name => name.trim()).filter(name => name !== '')
  if (requested === undefined || requested.length === 0) return formats
  for (const name of requested) {
    if (!formats.includes(name)) throw new Error(`desktop package: unsupported Linux package format ${JSON.stringify(name)} for ${arch}`)
  }
  return formats.filter(format => requested.includes(format))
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
