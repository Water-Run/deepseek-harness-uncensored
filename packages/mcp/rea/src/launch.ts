/** Resolve owner overrides or the REA runtime shipped with this installation. @module */
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { ReaOptions } from './types.ts'

/** Physical defaults supplied by the application carrier. */
export interface ReaLaunchDefaults {
  /** Node executable compatible with the pinned REA release. */
  nodePath: string
  /** Resolve the installed upstream entry only when no owner override exists. */
  cliPath: () => string
  /** Kuna executable supplied by the carrier; undefined when the carrier ships none. */
  kunaPath?: string
}

/** Engines one connection exposes to REA. */
export interface ReaEngines {
  /** Concrete provider id sent to REA; undefined lets REA select among the engines it receives. */
  provider: Exclude<ReaOptions['provider'], 'auto'> | undefined
  /** Whether the Kuna executable, when one is available, is offered to REA. */
  kuna: boolean
}

/**
 * Translate the installed package path to files visible to ordinary Node outside Electron.
 * @param manifest - Absolute installed rea-agents/package.json path.
 * @returns Its physical CLI entry; Desktop unpacks the complete dependency closure.
 */
export function bundledReaEntry(manifest: string): string {
  return join(dirname(manifest), 'scripts', 'rea.mjs').replace(/([\\/])app\.asar([\\/])/u, '$1app.asar.unpacked$2')
}

/** Default carrier runtime: environment paths supplied by Desktop, or this Node process and the installed npm package. */
function carrierDefaults(): ReaLaunchDefaults {
  const kunaPath = process.env.DSH_REA_KUNA_PATH
  return {
    nodePath: process.env.DSH_REA_NODE_PATH || process.execPath,
    cliPath: () => bundledReaEntry(createRequire(import.meta.url).resolve('rea-agents/package.json')),
    ...(kunaPath ? { kunaPath } : {}),
  }
}

/**
 * Decide which engines a connection exposes to REA.
 * REA's automatic selection refuses a target that two usable engines support, so `auto` exposes the configured
 * Ghidra or IDA engine, or else Kuna, and never both.
 * @param options - Complete launch preferences.
 * @returns Provider override and Kuna exposure for the connection environment.
 */
export function resolveReaEngines(options: ReaOptions): ReaEngines {
  if (options.provider === 'kuna') return { provider: 'kuna', kuna: true }
  if (options.provider !== 'auto') return { provider: options.provider, kuna: false }
  return options.ghidraPath.trim() !== '' || options.idaConfig.trim() !== ''
    ? { provider: undefined, kuna: false }
    : { provider: undefined, kuna: true }
}

/**
 * Resolve empty path preferences without writing installation-specific paths into user settings.
 * @param options - Persisted owner preferences.
 * @param defaults - Application runtime, or this Node process and installed npm package for source launches.
 * @returns Complete launch preferences passed to the connection owner.
 * @throws When Kuna is the selected provider and no executable is available.
 */
export function resolveReaLaunch(options: ReaOptions, defaults: ReaLaunchDefaults = carrierDefaults()): ReaOptions {
  const kunaPath = options.kunaPath.trim() || defaults.kunaPath?.trim() || ''
  if (options.provider === 'kuna' && kunaPath === '') {
    throw new Error('Kuna is selected as the analysis engine, but no Kuna executable is available. '
      + 'Set "Kuna executable" in Reverse settings or select another engine.')
  }
  return { ...options, nodePath: options.nodePath.trim() || defaults.nodePath,
    cliPath: options.cliPath.trim() || defaults.cliPath(), kunaPath }
}
