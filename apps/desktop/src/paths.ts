/** Filesystem ownership for the Electron-managed desktop installation. */

import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'

/**
 * Read the optional Windows setup marker. Older installations use version-only onboarding.
 * @param resources - Installed application's resources directory.
 * @returns A local installation key, or undefined if the marker is missing or unusable.
 */
export function readWelcomeInstallation(resources: string): string | undefined {
  const file = join(resources, 'dshu-welcome.id')
  try {
    const info = lstatSync(file, { throwIfNoEntry: false })
    if (!info?.isFile() || info.size !== 38) return undefined
    const value = readFileSync(file, 'ascii')
    return /^\{[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\}$/iu.test(value) ? value.slice(1, -1) : undefined
  } catch (error) {
    console.warn('Could not read the installation welcome marker', error)
    return undefined
  }
}

/** Stable desktop installation paths under the shared Harness home. */
export interface DesktopPaths {
  readonly profile: string
  readonly lock: string
}

/**
 * Resolve every Electron-owned path without changing the shared data roots.
 * @param dshHome - Harness home shared with npm-installed dsh.
 * @returns immutable desktop path set.
 */
export function resolveDesktopPaths(dshHome: string = resolveDshHome()): DesktopPaths {
  return {
    profile: join(dshHome, 'profiles', 'desktop'),
    lock: join(dshHome, 'profiles', 'desktop', 'lock'),
  }
}
