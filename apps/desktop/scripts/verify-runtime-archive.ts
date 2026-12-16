/** Verify packaged Electron notices and the archived runtime's bytes and executable permissions. */
import { createHash } from 'node:crypto'
import { lstat, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readAsar, type Node } from 'app-builder-lib/out/asar/asar.js'
import type { DesktopRuntimeDescriptor } from '../src/runtime-tree.ts'

/**
 * Compare packaged Windows or Linux shell notices with the prepared Electron distribution.
 * @param distribution - Unpacked upstream Electron distribution used by the build.
 * @param application - Packaged application directory containing the copied notices.
 * @returns Resolves when both nonempty notices are preserved byte for byte.
 */
export async function verifyElectronNotices(distribution: string, application: string): Promise<void> {
  for (const [source, target] of [['LICENSE', 'LICENSE.electron.txt'], ['LICENSES.chromium.html', 'LICENSES.chromium.html']] as const) {
    const [expected, actual] = await Promise.all([readFile(join(distribution, source)), readFile(join(application, target))])
    if (expected.length === 0 || !actual.equals(expected)) throw new Error(`desktop package: Electron notice differs from distribution: ${target}`)
  }
}

/**
 * Compare the complete archived dsh tree with the sealed preparation inventory.
 * @param archivePath - Application ASAR file beside its unpacked directory.
 * @param expected - Verified preparation descriptor, including its complete file inventory.
 * @returns Resolves when bytes, file membership and meaningful executable permissions match.
 */
export async function verifyRuntimeArchive(archivePath: string, expected: DesktopRuntimeDescriptor): Promise<void> {
  const archive = await readAsar(archivePath)
  const descriptor = await archive.readFile(join('dsh', 'desktop-runtime.json'))
  if (!descriptor.equals(Buffer.from(`${JSON.stringify(expected, undefined, 2)}\n`))) {
    throw new Error('desktop runtime: archived descriptor differs from preparation')
  }
  const remaining = new Map(expected.files.map(file => [file.path, file]))
  if (remaining.size !== expected.files.length) throw new Error('desktop runtime: duplicate preparation path')
  const unpacked = new Set<string>()
  async function visit(node: Node, path: string): Promise<void> {
    if (node.link !== undefined) throw new Error(`desktop runtime: unexpected ASAR link ${path} -> ${node.link}`)
    if (node.files !== undefined) {
      for (const [name, child] of Object.entries(node.files)) await visit(child, path === '' ? name : `${path}/${name}`)
      return
    }
    const name = join('dsh', ...path.split('/'))
    if (expected.platform === 'linux' && node.unpacked !== true) {
      throw new Error(`desktop runtime: Linux Host requires an unpacked file: ${name}`)
    }
    const physical = node.unpacked === true ? await lstat(join(`${archivePath}.unpacked`, name)) : undefined
    if (physical !== undefined && !physical.isFile()) throw new Error(`desktop runtime: unexpected unpacked entry ${path}`)
    if (node.unpacked === true) unpacked.add(join(`${archivePath}.unpacked`, name))
    if (path === 'desktop-runtime.json') return
    const prepared = remaining.get(path)
    if (!prepared) throw new Error(`desktop runtime: ASAR integrity: unexpected file: ${path}`)
    const body = await archive.readFile(name)
    if (body.byteLength !== prepared.bytes) {
      throw new Error(`desktop runtime: ASAR integrity: size mismatch: ${path} (expected ${prepared.bytes}, got ${body.byteLength})`)
    }
    if (createHash('sha256').update(body).digest('hex') !== prepared.sha256) {
      throw new Error(`desktop runtime: ASAR integrity: SHA-256 mismatch: ${path}`)
    }
    // ASAR stores only owner-execute; group/other-only executable files fail the inventory comparison.
    const executable = process.platform !== 'win32' && (physical !== undefined
      ? (physical.mode & 0o111) !== 0
      : node.executable === true)
    if (executable !== prepared.executable) {
      throw new Error(`desktop runtime: ASAR integrity: executable permission mismatch: ${path}`)
    }
    remaining.delete(path)
  }
  await visit(archive.getFile('dsh', false), '')
  const entries = await readdir(join(`${archivePath}.unpacked`, 'dsh'), { recursive: true, withFileTypes: true })
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT' && unpacked.size === 0) return []
      throw error
    })
  for (const entry of entries) {
    if (entry.isDirectory()) continue
    const path = join(entry.parentPath, entry.name)
    if (!entry.isFile() || !unpacked.has(path)) throw new Error(`desktop runtime: unexpected unpacked entry ${path}`)
  }
  const missing = remaining.keys().next()
  if (!missing.done) throw new Error(`desktop runtime: ASAR integrity: missing file: ${missing.value}`)
}
