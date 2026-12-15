/** Linux package file modes that must remain readable after installation. */
import { chmodSync, lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Normalize a packaged Linux tree so accounts other than its owner can read it and traverse directories.
 * Executable files and special mode bits are preserved; symbolic links are left unchanged.
 * @param {string} root - Existing file or directory to normalize.
 * @returns {void}
 */
export function normalizeLinuxPackageModes(root) {
  const visit = path => {
    const info = lstatSync(path)
    if (info.isSymbolicLink()) return
    const special = info.mode & 0o7000
    if (info.isDirectory()) {
      chmodSync(path, special | 0o755)
      for (const entry of readdirSync(path)) visit(join(path, entry))
      return
    }
    if (info.isFile()) {
      chmodSync(path, special | ((info.mode & 0o111) === 0 ? 0o644 : 0o755))
    }
  }
  visit(root)
}
