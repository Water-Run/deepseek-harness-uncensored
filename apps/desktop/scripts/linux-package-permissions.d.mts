/**
 * Normalize a packaged Linux tree so accounts other than its owner can read it and traverse directories.
 * @param root - Existing file or directory to normalize.
 * @returns Nothing.
 */
export function normalizeLinuxPackageModes(root: string): void
