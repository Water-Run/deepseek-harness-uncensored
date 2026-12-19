/**
 * List the installer formats one Linux architecture publishes.
 * RPM and the AppImage ship with the x64 release only; the arm64 release publishes the Debian package and the portable tar.
 * DSH_DESKTOP_LINUX_PACK_FORMATS narrows the list to a comma-separated subset kept in canonical order.
 * @param arch Linux payload architecture.
 * @param environment Packaging environment whose optional format subset is honored.
 * @returns Formats electron-builder builds for this architecture.
 */
export function linuxPackageFormats(arch: string, environment?: NodeJS.ProcessEnv): readonly ('deb' | 'rpm' | 'AppImage' | 'tar.gz')[]

/**
 * Validate Linux package preparation concurrency.
 * @param environment Loaded Linux packaging settings.
 * @returns Positive package worker count, defaulting to four.
 */
export function resolveLinuxPackageSettings(environment: NodeJS.ProcessEnv): { packConcurrency: number }
