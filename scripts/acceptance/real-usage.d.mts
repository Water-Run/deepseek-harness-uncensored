/** Public results of the standalone installed-application acceptance checks. */
import type { SpawnSyncReturns } from 'node:child_process'

/**
 * Resolve an installed desktop runtime.
 * @param app - Directory containing the application.
 * @param platform - Target operating system.
 * @returns CLI executable and installation paths.
 */
export function resolveLayout(app: string, platform: NodeJS.Platform): {
  executable: string
  entry: string
  runtimeRoot: string
  asar: string
  electron: boolean
}

/**
 * Check the choices the installed Host exposes to new conversations.
 * @param presets - Received roster.
 * @returns Whether every primary mode is selectable in the expected order.
 */
export function selectableModes(presets: unknown): boolean

/**
 * Inspect a model turn from the headless JSON stream.
 * @param result - Completed child process.
 * @param expected - Exact answer to the sample.
 * @returns Whether exactly one successful turn supplied the answer.
 */
export function answered(result: Pick<SpawnSyncReturns<string>, 'stdout' | 'signal' | 'status' | 'error'>, expected: string): boolean

/**
 * Calculate the release result from all required checks.
 * @param checks - Reported outcomes.
 * @returns Display text and exit status.
 */
export function summarize(checks: readonly string[]): { message: string; exitCode: number }
