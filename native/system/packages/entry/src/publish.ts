/** Exclusive publication of a completed staging file on its own filesystem. */
import { link } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { getSystemErrorName } from 'node:util'

interface AndroidBinding {
  publish(staged: string, destination: string): Promise<number>
}

/**
 * Publish a synced staging file without overwriting an existing destination.
 * A collision rejects with EEXIST. Android consumes the staging name on success.
 * The caller owns directory synchronization and cleanup of any remaining staging name.
 * @param staged - Private complete file on the destination filesystem.
 * @param destination - New path that must not already exist.
 * @returns Settlement of the atomic directory operation.
 */
export async function publishExclusive(staged: string, destination: string): Promise<void> {
  if (process.platform !== 'android') return link(staged, destination)
  const require = createRequire(import.meta.url)
  const manifest = require.resolve(`@deepseek-ai/node-addon-system-android-${process.arch}/package.json`)
  const binding = require(join(dirname(manifest), 'bin', 'publish.node')) as AndroidBinding
  const errno = await binding.publish(staged, destination)
  if (errno === 0) return
  const code = getSystemErrorName(-errno)
  throw Object.assign(new Error(`${code}: cannot publish ${destination}`), {
    code, errno: -errno, syscall: 'renameat2', path: staged, dest: destination,
  })
}
