/** Check payloads and Host boot with private native-cache and Harness directories. */
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { runtimeArchivePath } from '../../desktop-host/src/runtime-archive.ts'
import { desktopNodeEnvironment } from '../src/node-environment.ts'
import { desktopHostNode } from '../src/runtime-resources.ts'
import type { DesktopRuntimeDescriptor } from '../src/runtime-tree.ts'
import { scrubWindowsSigningEnvironment } from './windows-sign.mjs'
import { hostRuntimeDirectory, smokeDesktopRuntime } from './smoke-runtime.ts'
import { smokeHeadlessExport } from './smoke-headless-export.ts'
import { verifyRuntimeArchive } from './verify-runtime-archive.ts'
import { verifySnapshotMetadata } from './verify-snapshot-metadata.ts'

/**
 * Exercise real runtime files and Host composition, including an ASAR root when packaged.
 * @param root Prepared or archived dsh directory.
 * @param node Target Electron executable.
 * @param resourcesRuntime External runtime directory beside the archive.
 * @param descriptor Runtime descriptor already verified against the selected target, which may differ from the build host.
 * @returns Resolves after archive and payload checks, Host startup, Office conversion, packaged headless export and teardown.
 */
export async function smokePreparedRuntime(
  root: string, node: string, resourcesRuntime: string, descriptor: DesktopRuntimeDescriptor,
): Promise<void> {
  const cache = await mkdtemp(join(tmpdir(), 'desktop-native-smoke-'))
  const environment = { ...scrubWindowsSigningEnvironment(process.env), NODE_OPTIONS: '',
    NARB_NATIVE_CACHE_DIR: cache, NARB_DISABLE_NATIVE_CACHE: '0' }
  try {
    const archive = runtimeArchivePath(root)
    if (archive !== undefined) {
      await verifyRuntimeArchive(archive, descriptor)
      verifySnapshotMetadata(join(`${archive}.unpacked`, 'dsh'), cache)
      process.stdout.write('desktop runtime: Git snapshot trees passed for SHA-1 and SHA-256\n')
    }
    const { stdout } = await promisify(execFile)(node, [
      '--expose-internals', resolve(import.meta.dirname, '../tests/fixtures/runtime-payload-smoke.mjs'), root, resourcesRuntime,
    ], { timeout: 120_000, windowsHide: true,
      env: desktopNodeEnvironment(node, join(resourcesRuntime, 'bin'), environment) }).catch((error: unknown) => {
      if (error instanceof Error) {
        if ('stdout' in error && typeof error.stdout === 'string') process.stdout.write(error.stdout)
        if ('stderr' in error && typeof error.stderr === 'string') process.stderr.write(error.stderr)
        if ('killed' in error && 'signal' in error) {
          process.stderr.write(`runtime payload: killed=${String(error.killed)}, signal=${String(error.signal)}\n`)
        }
      }
      throw error
    })
    process.stdout.write(stdout)
    // On Linux the shell can read the archive, but only the standalone Host can safely load libvips.
    const hostNode = desktopHostNode(descriptor.platform, node, join(resourcesRuntime, 'primary-runtime'))
    const runtimeDir = hostRuntimeDirectory(root, descriptor.platform)
    await promisify(execFile)(hostNode, [
      resolve(import.meta.dirname, '../tests/fixtures/sharp-smoke.mjs'), runtimeDir,
    ], { timeout: 30_000, windowsHide: true, env: desktopNodeEnvironment(hostNode, join(resourcesRuntime, 'bin'), environment) })
    process.stdout.write('desktop runtime: sharp PNG round-trip passed on the Host executable\n')
    await smokeDesktopRuntime(runtimeDir, hostNode, descriptor, environment, resourcesRuntime)
    // Only the packaged layout keeps `dsh` inside `app.asar`, which the export must walk entry by entry.
    if (archive !== undefined) await smokeHeadlessExport(node, resourcesRuntime, descriptor, environment)
  } finally {
    await rm(cache, { recursive: true, force: true })
  }
}
