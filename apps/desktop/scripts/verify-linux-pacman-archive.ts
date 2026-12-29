/** Compare critical files and package control data in a Linux pacman package with the assembled application. */
import { createReadStream } from 'node:fs'
import { open } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PassThrough } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createZstdDecompress, gunzipSync } from 'node:zlib'
import {
  LINUX_ARM64_DIRECTORY,
  LINUX_PACMAN_DEPENDENCIES,
} from './linux-package-settings.mjs'
import {
  compareLinuxArchiveFiles,
  LINUX_APPLICATION_DIRECTORY,
  LINUX_PACKAGE_METADATA_FILES,
  readLinuxArchive,
} from './verify-linux-portable-archive.ts'

const LABEL = 'Linux pacman package'
const PACKAGE_NAME = 'deepseek-harness-uncensored'
const CONTROL_FILES = ['.PKGINFO', '.INSTALL', '.MTREE'] as const
const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
const MAX_MTREE_BYTES = 128 * 1024 * 1024

type LinuxPackageArch = 'arm64' | 'x64'

interface PacmanPayloadFingerprint {
  readonly path: string
  readonly bytes: number
  readonly sha256: string
  readonly executable: boolean
}

function expectedPacmanArch(arch: LinuxPackageArch): string {
  return arch === 'x64' ? 'x86_64' : 'aarch64'
}

async function assertZstdCompressed(archive: string): Promise<void> {
  const file = await open(archive, 'r')
  try {
    const header = Buffer.alloc(ZSTD_MAGIC.length)
    const { bytesRead } = await file.read(header, 0, header.length, 0)
    if (bytesRead !== header.length || !header.equals(ZSTD_MAGIC)) {
      throw new Error(`${LABEL}: package is not zstd-compressed`)
    }
  } finally {
    await file.close()
  }
}

function parseFields(content: Buffer): Map<string, string[]> {
  const fields = new Map<string, string[]>()
  for (const [index, line] of content.toString('utf8').split(/\r?\n/u).entries()) {
    if (line === '' || line.startsWith('#')) continue
    const match = /^([a-z]+) = (.*)$/u.exec(line)
    if (match === null) throw new Error(`${LABEL}: invalid .PKGINFO line ${String(index + 1)}`)
    const [, key, value] = match
    const values = fields.get(key!)
    if (values === undefined) fields.set(key!, [value!])
    else values.push(value!)
  }
  return fields
}

function singleField(fields: ReadonlyMap<string, readonly string[]>, key: string): string {
  const values = fields.get(key)
  if (values === undefined) throw new Error(`${LABEL}: .PKGINFO is missing ${key}`)
  if (values.length !== 1) throw new Error(`${LABEL}: .PKGINFO repeats ${key}`)
  return values[0]!
}

function validatePackageInfo(content: Buffer, arch: LinuxPackageArch): void {
  const fields = parseFields(content)
  const name = singleField(fields, 'pkgname')
  if (name !== PACKAGE_NAME) throw new Error(`${LABEL}: package is named ${JSON.stringify(name)} instead of ${PACKAGE_NAME}`)
  const packageArch = singleField(fields, 'arch')
  const wantedArch = expectedPacmanArch(arch)
  if (packageArch !== wantedArch) {
    throw new Error(`${LABEL}: package architecture is ${JSON.stringify(packageArch)} instead of ${wantedArch}`)
  }
  const version = singleField(fields, 'pkgver')
  if (!/^\S+-\d+$/u.test(version)) throw new Error(`${LABEL}: invalid pacman version ${JSON.stringify(version)}`)
  if (!/^[1-9]\d*$/u.test(singleField(fields, 'size'))) throw new Error(`${LABEL}: invalid package size`)
  for (const key of ['pkgdesc', 'builddate', 'packager', 'url', 'license']) {
    if (singleField(fields, key).trim() === '') throw new Error(`${LABEL}: empty ${key} in .PKGINFO`)
  }
  const dependencies = fields.get('depend') ?? []
  if (new Set(dependencies).size !== dependencies.length) throw new Error(`${LABEL}: repeated dependency in .PKGINFO`)
  const missing = LINUX_PACMAN_DEPENDENCIES.filter(dependency => !dependencies.includes(dependency))
  if (missing.length > 0) throw new Error(`${LABEL}: .PKGINFO is missing dependencies: ${missing.join(', ')}`)
}

function validateInstallScript(content: Buffer): void {
  const script = content.toString('utf8')
  for (const hook of ['post_install', 'post_remove']) {
    if (!new RegExp(`^${hook}\\(\\) \\{$`, 'mu').test(script)) {
      throw new Error(`${LABEL}: .INSTALL is missing ${hook}`)
    }
  }
}

function validateMtree(content: Buffer): void {
  if (content.length < 2 || content[0] !== 0x1f || content[1] !== 0x8b) {
    throw new Error(`${LABEL}: .MTREE is not gzip-compressed`)
  }
  let text: string
  try {
    text = gunzipSync(content, { maxOutputLength: MAX_MTREE_BYTES }).toString('utf8')
  } catch (error) {
    throw new Error(`${LABEL}: cannot decode .MTREE: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (!text.startsWith('#mtree\n')) throw new Error(`${LABEL}: .MTREE has no mtree header`)
  for (const entry of ['./.PKGINFO ', './.INSTALL ']) {
    if (!text.includes(entry)) throw new Error(`${LABEL}: .MTREE omits ${entry.trim()}`)
  }
}

/**
 * Read critical file fingerprints and package control data from a Linux pacman package.
 * @param archive - Pacman package produced by Desktop packaging.
 * @param arch - Target architecture of the assembled application.
 * @returns Verified file fingerprints relative to the package's application directory.
 */
export async function readLinuxPacmanFiles(
  archive: string,
  arch: LinuxPackageArch,
): Promise<readonly PacmanPayloadFingerprint[]> {
  await assertZstdCompressed(archive)
  const prefix = arch === 'arm64' ? `opt/${LINUX_ARM64_DIRECTORY}/` : `${LINUX_APPLICATION_DIRECTORY}/`
  const decoded = new PassThrough()
  const decompression = pipeline(createReadStream(archive), createZstdDecompress(), decoded)
  try {
    const [result] = await Promise.all([
      readLinuxArchive(decoded, LABEL, prefix, LINUX_PACKAGE_METADATA_FILES, CONTROL_FILES),
      decompression,
    ])
    validatePackageInfo(result.controlFiles.get('.PKGINFO')!, arch)
    validateInstallScript(result.controlFiles.get('.INSTALL')!)
    validateMtree(result.controlFiles.get('.MTREE')!)
    return result.files
  } catch (error) {
    decoded.destroy()
    await decompression.catch(() => undefined)
    throw error
  }
}

/**
 * Verify the pacman package's launchers, ASAR, tray icon, desktop metadata and control files.
 * @param archive - Final pacman package.
 * @param application - Assembled application directory used by the packager.
 * @param arch - Target architecture of the assembled application.
 * @returns Completion after all indexed files and control data are valid.
 */
export async function verifyLinuxPacmanArchive(archive: string, application: string, arch: LinuxPackageArch): Promise<void> {
  const files = await readLinuxPacmanFiles(archive, arch)
  await compareLinuxArchiveFiles(files, application, LABEL)
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) {
  const [archive, application] = process.argv.slice(2)
  if (archive === undefined || application === undefined || process.argv.length !== 4) {
    throw new Error(LABEL + ': expected package filename and assembled application directory')
  }
  const arch = process.env.DSH_DESKTOP_TARGET_ARCH ?? process.arch
  if (arch !== 'x64' && arch !== 'arm64') throw new Error(`${LABEL}: unsupported architecture ${arch}`)
  await verifyLinuxPacmanArchive(resolve(archive), resolve(application), arch)
}
