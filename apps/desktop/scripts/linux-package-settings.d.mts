/** Space-free directory name for arm64 system packages. */
export const LINUX_ARM64_DIRECTORY: 'DeepSeekHarnessUncensored'

/** Arch package dependencies for the runtime libraries shared with DEB and RPM. */
export const LINUX_PACMAN_DEPENDENCIES: readonly [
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

/** Compression used inside the Arch package. */
export const LINUX_PACMAN_COMPRESSION: 'zstd'

/**
 * List the installer formats one Linux architecture publishes.
 * RPM ships with x64 only; Debian, pacman, and the portable tar ship for both architectures.
 * @param arch Linux payload architecture.
 * @returns Formats electron-builder builds for this architecture.
 */
export function linuxPackageFormats(arch: string): readonly ('deb' | 'rpm' | 'pacman' | 'tar.gz')[]

/**
 * Validate Linux package preparation concurrency.
 * @param environment Loaded Linux packaging settings.
 * @returns Positive package worker count, defaulting to four.
 */
export function resolveLinuxPackageSettings(environment: NodeJS.ProcessEnv): { packConcurrency: number }
