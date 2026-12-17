/** Verify the ad-hoc Computer Use helper in an unsigned macOS Desktop runtime. */
import { join } from 'node:path'
import { readCuaApplication } from '../../../scripts/cua-helper/payload.ts'

/**
 * @param root - Materialized Desktop runtime containing node_modules.
 * @param arch - Installer target architecture.
 * @throws If the provider is missing its helper receipt or the selected application is invalid.
 */
export function verifyMacOSCuaHelper(root: string, arch: 'arm64' | 'x64'): void {
  const directory = join(root, 'node_modules/@deepseek-ai/dsh-cua-macos/native/bin', `darwin-${arch}`)
  try {
    readCuaApplication(directory)
  } catch (cause) {
    throw new Error(`desktop runtime: macOS Computer Use helper is missing or invalid at ${directory}`, { cause })
  }
}
