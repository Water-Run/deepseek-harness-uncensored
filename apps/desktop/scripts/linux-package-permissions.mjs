/** Linux package file modes that must remain readable after installation. */
import { chmodSync, lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Resolve the installed access bits, keeping executable files executable.
 * @param {number} mode - Original POSIX mode.
 * @param {boolean} directory - Whether the entry needs traversal.
 * @returns {number} Permission and special bits for the staging copy.
 */
export function linuxPackageMode(mode, directory) {
  return (mode & 0o7000) | (directory || (mode & 0o111) !== 0 ? 0o755 : 0o644)
}

/**
 * Normalize a packaged Linux tree so accounts other than its owner can read it and traverse directories.
 * Executable files and special mode bits are preserved; symbolic links are left unchanged.
 * @param {string} root - Existing file or directory to normalize.
 * @returns {void}
 */
export function normalizeLinuxPackageModes(root) {
  const visit = path => {
    const info = lstatSync(path)
    if (!info.isDirectory() && !info.isFile()) return
    const mode = linuxPackageMode(info.mode, info.isDirectory())
    if ((info.mode & 0o7777) !== mode) chmodSync(path, mode)
    if (info.isDirectory()) for (const entry of readdirSync(path)) visit(join(path, entry))
  }
  visit(root)
}
