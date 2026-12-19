/** Compare critical files in a Linux AppImage with the assembled application. */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { chmod, mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { compareLinuxArchiveFiles, LINUX_APPLICATION_FILES, LINUX_LAUNCHERS } from './verify-linux-portable-archive.ts'

const LABEL = 'Linux AppImage'
const ELF_MAGIC = Buffer.from([0x7f, 0x45, 0x4c, 0x46])
/** Extraction unpacks the whole payload; generous enough for cold caches and large ASAR archives. */
const EXTRACT_TIMEOUT_MS = 600_000
const EXTRACT_MAX_BUFFER_BYTES = 16 * 1024 * 1024

const run = promisify(execFile)

/** One application file read back from the extracted AppImage payload. */
interface AppImageFingerprint {
  readonly path: string
  readonly bytes: number
  readonly sha256: string
  readonly executable: boolean
}

/**
 * Read the first bytes of one file.
 * @param path - File to sample.
 * @param length - Byte count to read.
 * @returns The sampled buffer, shorter than requested only near end of file.
 */
async function readHead(path: string, length: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  for await (const chunk of createReadStream(path, { end: length - 1 })) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

/**
 * Hash every required application file inside the extracted payload.
 * @param payload - Extracted squashfs root directory.
 * @returns Fingerprints relative to the payload root, launchers checked for execute bits.
 */
async function readExtractedFiles(payload: string): Promise<readonly AppImageFingerprint[]> {
  const records: AppImageFingerprint[] = []
  for (const path of LINUX_APPLICATION_FILES) {
    const file = join(payload, ...path.split('/'))
    const info = await stat(file)
    if (!info.isFile() || info.size === 0) throw new Error(`${LABEL}: ${path} is missing or empty in the payload`)
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer)
    records.push({ path, bytes: info.size, sha256: hash.digest('hex'), executable: (info.mode & 0o111) !== 0 })
  }
  for (const record of records) {
    if (LINUX_LAUNCHERS.has(record.path) && !record.executable) {
      throw new Error(`${LABEL}: executable permission missing for ${record.path}`)
    }
  }
  return records
}

/**
 * Verify the AppImage's launchers, ASAR and tray icon match the assembled application.
 * The embedded runtime unpacks the image without FUSE, so the host needs no mount support.
 * @param archive - Final AppImage produced by Desktop packaging.
 * @param application - Assembled application directory used by the packager.
 * @returns Completion after all indexed files match.
 */
export async function verifyLinuxAppImageArchive(archive: string, application: string): Promise<void> {
  if (!(await readHead(archive, ELF_MAGIC.length)).equals(ELF_MAGIC)) {
    throw new Error(`${LABEL}: the image does not start with the ELF runtime signature`)
  }
  await chmod(archive, 0o755)
  const root = await mkdtemp(join(tmpdir(), 'dshu-appimage-verify-'))
  try {
    try {
      await run(archive, ['--appimage-extract'], { cwd: root, timeout: EXTRACT_TIMEOUT_MS, maxBuffer: EXTRACT_MAX_BUFFER_BYTES })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(`${LABEL}: packaging extracts the image with --appimage-extract. ${reason}`)
    }
    await compareLinuxArchiveFiles(await readExtractedFiles(join(root, 'squashfs-root')), application, LABEL)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) {
  const [archive, application] = process.argv.slice(2)
  if (archive === undefined || application === undefined || process.argv.length !== 4) {
    throw new Error(LABEL + ': expected image filename and assembled application directory')
  }
  await verifyLinuxAppImageArchive(resolve(archive), resolve(application))
}
