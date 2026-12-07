/** Package terminal launch scripts that reuse the installed Electron runtime. */

import { chmodSync, copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Copy the platform launcher into the application's public command directory.
 * @param destination - Physical runtime/cli directory prepared for the application.
 * @param platform - Target Desktop operating system.
 */
export function prepareDesktopCli(destination: string, platform: 'darwin' | 'win32' | 'linux'): void {
  const suffix = platform === 'win32' ? '.cmd' : ''
  const bin = join(destination, 'bin')
  mkdirSync(bin, { recursive: true })
  for (const [source, name] of [['dsh', 'dsh-uncensored'], ['export-headless', 'export-headless']] as const) {
    const command = join(bin, `${name}${suffix}`)
    copyFileSync(join(import.meta.dirname, '..', 'cli', `${source}${suffix}`), command)
    if (platform !== 'win32') chmodSync(command, 0o755)
  }
}
