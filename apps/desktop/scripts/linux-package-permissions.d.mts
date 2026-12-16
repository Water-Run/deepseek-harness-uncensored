/**
 * Resolve permissions for an installed file or directory.
 * @param mode - Original POSIX mode.
 * @param directory - Whether the entry needs traversal.
 * @returns Permission and special bits for the staging copy.
 */
export function linuxPackageMode(mode: number, directory: boolean): number

/**
 * Normalize a packaged Linux tree so accounts other than its owner can read it and traverse directories.
 * @param root - Existing file or directory to normalize.
 * @returns Nothing.
 */
export function normalizeLinuxPackageModes(root: string): void
