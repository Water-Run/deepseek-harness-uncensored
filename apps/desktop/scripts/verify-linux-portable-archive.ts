/** Compare critical files in a final Linux portable archive with the assembled application. */
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { join, resolve } from 'node:path'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { list } from 'tar'

/** Packaged programs that must retain their execute bits. */
export const LINUX_LAUNCHERS: ReadonlySet<string> = new Set(['deepseek-harness-uncensored', 'resources/runtime/cli/bin/dsh-uncensored'])

/** Application files every Linux package must carry, relative to the application directory. */
export const LINUX_APPLICATION_FILES = [...LINUX_LAUNCHERS, 'resources/app.asar', 'resources/tray.png'] as const

/** Installation directory shared by the x64 DEB, RPM and pacman packages. */
export const LINUX_APPLICATION_DIRECTORY = 'opt/DeepSeek Harness Uncensored'

/** Icon sizes the Linux desktop entry and hicolor theme must provide. */
export const LINUX_ICON_SIZES = [16, 24, 32, 48, 64, 128, 256, 512] as const

/** Desktop entry and hicolor icons that desktop shells must be able to read. */
export const LINUX_PACKAGE_METADATA_FILES = [
  'usr/share/applications/deepseek-harness-uncensored.desktop',
  ...LINUX_ICON_SIZES.map(size => `usr/share/icons/hicolor/${size}x${size}/apps/deepseek-harness-uncensored.png`),
] as const

interface PortableFingerprint {
  readonly path: string
  readonly bytes: number
  readonly sha256: string
  readonly executable: boolean
}

interface LinuxArchiveEntry {
  readonly path: string
  readonly type: string
  readonly mode: number
  readonly size: number
}

interface LinuxArchiveRead {
  readonly files: readonly PortableFingerprint[]
  readonly controlFiles: ReadonlyMap<string, Buffer>
}

const MAX_CONTROL_FILE_BYTES = 16 * 1024 * 1024

function assertReadableEntry(label: string, entry: LinuxArchiveEntry): void {
  if (entry.type === 'Directory') {
    if ((entry.mode & 0o005) !== 0o005) {
      throw new Error(`${label}: directory is not readable by other users: ${entry.path}`)
    }
    return
  }
  if (entry.type !== 'File') return
  if ((entry.mode & 0o004) === 0) {
    throw new Error(`${label}: file is not readable by other users: ${entry.path}`)
  }
}

/**
 * Read the launchers, ASAR and tray icon plus requested root control files from a Linux archive.
 * @param source - Tar or gzip stream owned by the verifier.
 * @param label - Artifact description used in diagnostics.
 * @param applicationPrefix - Required application directory followed by a slash, or undefined for one portable root.
 * @param metadataPaths - System package paths that must be present and readable.
 * @param controlPaths - Root control files whose bytes are returned after bounded collection.
 * @returns Verified file fingerprints and the requested control-file bytes.
 */
export async function readLinuxArchive(
  source: Readable, label: string, applicationPrefix?: string, metadataPaths: readonly string[] = [],
  controlPaths: readonly string[] = [],
): Promise<LinuxArchiveRead> {
  const expected = new Set<string>(LINUX_APPLICATION_FILES)
  const expectedControls = new Set(controlPaths.map(path => path.replace(/^\.\//u, '').replace(/\/+$/u, '')))
  const controlFiles = new Map<string, Buffer>()
  const controlSizes = new Map<string, number>()
  let controlFailure: string | undefined
  const archiveEntries: LinuxArchiveEntry[] = []
  const records: { root: string; path: string; type: string; size: number; bytes: number; sha256: string; executable: boolean }[] = []
  await pipeline(source, list({ strict: true, onReadEntry(entry) {
    const name = entry.path.replace(/^\.\//u, '')
    archiveEntries.push({
      path: name.replace(/\/+$/u, ''), type: entry.type, mode: entry.mode ?? 0, size: entry.size ?? 0,
    })
    if (expectedControls.has(name)) {
      if (entry.type !== 'File' || (entry.size ?? 0) <= 0) throw new Error(`${label}: invalid control file ${name}`)
      if (controlFiles.has(name) || controlSizes.has(name)) throw new Error(`${label}: repeated control file ${name}`)
      if (entry.size > MAX_CONTROL_FILE_BYTES) throw new Error(`${label}: control file is too large: ${name}`)
      controlSizes.set(name, entry.size)
      const chunks: Buffer[] = []
      let bytes = 0
      entry.on('data', (chunk: Buffer) => { bytes += chunk.length; chunks.push(chunk) })
      entry.once('end', () => {
        if (bytes !== entry.size) {
          controlFailure ??= `${label}: truncated control file ${name}`
          return
        }
        controlFiles.set(name, Buffer.concat(chunks))
      })
    }
    const prefix = applicationPrefix ?? name.slice(0, name.indexOf('/') + 1)
    if (prefix === '' || !name.startsWith(prefix)) return
    const path = name.slice(prefix.length)
    if (!expected.has(path)) return
    const root = prefix.slice(0, -1)
    const hash = createHash('sha256')
    const record = { root, path, type: entry.type, size: entry.size, bytes: 0, sha256: '', executable: ((entry.mode ?? 0) & 0o111) !== 0 }
    records.push(record)
    entry.on('data', (chunk) => { record.bytes += chunk.length; hash.update(chunk) })
    entry.once('end', () => { record.sha256 = hash.digest('hex') })
  } }))
  if (records.length !== expected.size || new Set(records.map(record => record.path)).size !== expected.size) {
    throw new Error(`${label}: required application files are missing or repeated`)
  }
  const root = records[0]!.root
  if (root === '' || root === '.' || root === '..' || records.some(record => record.root !== root)) {
    throw new Error(`${label}: expected one application directory`)
  }
  for (const record of records) {
    if (record.type !== 'File' || record.bytes === 0 || record.bytes !== record.size || record.sha256 === '') {
      throw new Error(`${label}: invalid file ${record.path}`)
    }
    if (LINUX_LAUNCHERS.has(record.path) && !record.executable) {
      throw new Error(`${label}: executable permission missing for ${record.path}`)
    }
  }
  for (const entry of archiveEntries) {
    if (entry.path !== root && !entry.path.startsWith(`${root}/`) && !root.startsWith(`${entry.path}/`)) continue
    assertReadableEntry(label, entry)
    if (entry.type !== 'File') continue
    const relative = entry.path === root ? '' : entry.path.slice(root.length + 1)
    if (LINUX_LAUNCHERS.has(relative) && (entry.mode & 0o001) === 0) {
      throw new Error(`${label}: executable permission missing for ${relative}`)
    }
  }
  if (metadataPaths.length > 0) {
    const metadataFiles = new Set(metadataPaths.map(path => path.replace(/^\.\//u, '').replace(/\/+$/u, '')))
    const metadataDirectories = new Set<string>()
    for (const path of metadataFiles) {
      const parts = path.split('/')
      for (let index = 1; index < parts.length; index += 1) metadataDirectories.add(parts.slice(0, index).join('/'))
    }
    const found = new Set<string>()
    for (const entry of archiveEntries) {
      if (metadataFiles.has(entry.path)) {
        if (entry.type !== 'File' || entry.size <= 0) throw new Error(`${label}: invalid metadata file: ${entry.path}`)
        assertReadableEntry(label, entry)
        found.add(entry.path)
      }
      if (metadataDirectories.has(entry.path)) {
        if (entry.type !== 'Directory') throw new Error(`${label}: metadata parent is not a directory: ${entry.path}`)
        assertReadableEntry(label, entry)
      }
    }
    for (const path of metadataFiles) {
      if (!found.has(path)) throw new Error(`${label}: required metadata file missing: ${path}`)
    }
  }
  if (controlFailure !== undefined) throw new Error(controlFailure)
  for (const path of expectedControls) {
    if (!controlSizes.has(path)) throw new Error(`${label}: required control file missing: ${path}`)
    if (!controlFiles.has(path)) throw new Error(`${label}: invalid control file: ${path}`)
  }
  return {
    files: records.map(({ path, bytes, sha256, executable }) => ({ path, bytes, sha256, executable })),
    controlFiles,
  }
}

/**
 * Read the launchers, ASAR and tray icon from a Linux application payload.
 * @param source - Tar or gzip stream owned by the verifier.
 * @param label - Artifact description used in diagnostics.
 * @param applicationPrefix - Required application directory followed by a slash, or undefined for one portable root.
 * @param metadataPaths - System package paths that must be present and readable.
 * @returns Verified file fingerprints relative to the archive's application directory.
 */
export async function readLinuxArchiveFiles(
  source: Readable, label: string, applicationPrefix?: string, metadataPaths: readonly string[] = [],
): Promise<readonly PortableFingerprint[]> {
  return (await readLinuxArchive(source, label, applicationPrefix, metadataPaths)).files
}

/**
 * Read critical file fingerprints from a final Linux portable archive.
 * @param archive - Final Linux portable archive.
 * @returns Verified file fingerprints relative to the archive's application directory.
 */
export function readLinuxPortableFiles(archive: string): Promise<readonly PortableFingerprint[]> {
  return readLinuxArchiveFiles(createReadStream(archive), 'Linux portable archive')
}

/**
 * Compare archived file bytes with the assembled Linux application.
 * @param files - Verified fingerprints from the archive reader.
 * @param application - Assembled application directory used by the packager.
 * @param label - Artifact description used in diagnostics.
 * @returns Completion after all indexed files match.
 */
export async function compareLinuxArchiveFiles(files: readonly PortableFingerprint[], application: string, label: string): Promise<void> {
  for (const entry of files) {
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(join(application, ...entry.path.split('/')))) hash.update(chunk)
    if (hash.digest('hex') !== entry.sha256) throw new Error(`${label}: assembled file differs for ${entry.path}`)
  }
}

/**
 * Verify the final portable archive contains the same launchers, ASAR and tray icon as the assembled application.
 * @param archive - Final Linux portable archive.
 * @param application - Assembled application directory used by the packager.
 * @returns Completion after the critical files match.
 */
export async function verifyLinuxPortableArchive(archive: string, application: string): Promise<void> {
  await compareLinuxArchiveFiles(await readLinuxPortableFiles(archive), application, 'Linux portable archive')
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) {
  const [archive, application] = process.argv.slice(2)
  if (archive === undefined || application === undefined || process.argv.length !== 4) {
    throw new Error('Linux portable archive: expected archive filename and assembled application directory')
  }
  await verifyLinuxPortableArchive(resolve(archive), resolve(application))
}
