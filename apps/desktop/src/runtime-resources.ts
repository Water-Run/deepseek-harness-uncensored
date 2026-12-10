/** Executables and directories of the bundled Desktop runtime, selected per platform. */

import { join } from 'node:path'

/** Launch paths the shell passes to the Host and to package operations. */
export interface DesktopRuntimeResources {
  /** Node executable that launches the Host process. */
  readonly node: string
  /** Directory holding the private `node` shell launcher package scripts use. */
  readonly nodeBin: string
  /** Bundled pnpm entry. */
  readonly pnpm: string
  /** Materialized dsh runtime directory. */
  readonly dsh: string
}

/** Facts about the current launch that decide its runtime paths. */
export interface DesktopRuntimeResourceFacts {
  /** Whether this launch runs from the repository instead of an installed application. */
  readonly development: boolean
  /** Platform the shell runs on. */
  readonly platform: NodeJS.Platform
  /** Electron executable of the running shell. */
  readonly execPath: string
  /** Packaged resources directory; read only when `development` is false. */
  readonly resourcesPath: string
  /** Application directory holding the development build. */
  readonly appPath: string
  /** Launch environment; development overrides and the package-manager entry read it. */
  readonly environment: NodeJS.ProcessEnv
}

/**
 * Select the executable that runs the Host child.
 *
 * A packaged Linux application must launch the Host with the bundled standalone
 * Node rather than Electron's Node mode. The Electron binary links the system
 * GLib, while sharp's libvips carries its own copy and exports the same GObject
 * symbols; the C library resolves libvips' calls to the system copy, whose type
 * system does not know libvips' classes, and image decoding crashes the process
 * inside the libuv worker pool (Water-Run/deepseek-harness-uncensored#49). The
 * bundled Node has no GTK/GLib dependency. Windows and macOS keep Electron's
 * Node mode.
 * @param platform - Platform the shell runs on.
 * @param executable - Electron executable of the running shell.
 * @param primaryRuntime - Bundled primary-runtime directory carrying the standalone Node.
 * @returns Absolute path of the executable that launches the Host.
 */
export function desktopHostNode(platform: NodeJS.Platform, executable: string, primaryRuntime: string): string {
  return platform === 'linux' ? join(primaryRuntime, 'dependencies', 'node', 'bin', 'node') : executable
}

/**
 * Resolve the bundled runtime paths of the current launch.
 *
 * On Linux the dsh runtime is unpacked beside the archive, because the bundled
 * Node that runs the Host reads plain files only; Electron still reaches the same
 * files through `app.asar`.
 * @param facts - Platform, installation state and directories of the current launch.
 * @returns Absolute launch paths for the Host, package scripts, pnpm and dsh.
 */
export function desktopRuntimeResources(facts: DesktopRuntimeResourceFacts): DesktopRuntimeResources {
  if (facts.development) {
    return {
      node: facts.execPath,
      nodeBin: join(facts.appPath, 'scripts', 'node-bin'),
      pnpm: facts.environment.DSH_DESKTOP_PNPM_ENTRY ?? join(facts.appPath, 'node_modules', 'pnpm', 'bin', 'pnpm.mjs'),
      dsh: facts.environment.DSH_DESKTOP_DSH_DIR ?? join(facts.appPath, '.desktop-build', 'development', 'project'),
    }
  }
  const primaryRuntime = join(facts.resourcesPath, 'runtime', 'primary-runtime')
  return {
    node: desktopHostNode(facts.platform, facts.execPath, primaryRuntime),
    nodeBin: join(facts.resourcesPath, 'runtime', 'bin'),
    pnpm: join(primaryRuntime, 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'),
    dsh: facts.platform === 'linux'
      ? join(facts.resourcesPath, 'app.asar.unpacked', 'dsh')
      : join(facts.appPath, 'dsh'),
  }
}
