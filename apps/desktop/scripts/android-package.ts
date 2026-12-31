/** Reject Android packages that installed copies could never update from. */
import { open } from 'node:fs/promises'

const END_OF_DIRECTORY = 0x06054b50
const BLOCK_MAGIC = 'APK Sig Block 42'
/** Common name in every certificate the Android SDK generates for local builds. */
const DEBUG_COMMON_NAME = 'Android Debug'

/**
 * Require an APK Signature Scheme block that does not carry the SDK's debug certificate. Android accepts an update only
 * from the key of the installed copy, so a published debug build would strand everyone who installed it. The signature
 * itself is verified by `apksigner` while packaging.
 * @param path - Package to inspect.
 * @param bytes - Its size.
 */
export async function verifyAndroidSigning(path: string, bytes: number): Promise<void> {
  const file = await open(path, 'r')
  try {
    const read = async (start: number, length: number): Promise<Buffer> => {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, start)
      if (bytesRead !== length) throw new Error('is truncated')
      return buffer
    }
    if (bytes < 26 || (await read(0, 4)).toString('latin1') !== 'PK\x03\x04') throw new Error('does not start with the ZIP signature')
    // The end record is followed only by a comment of at most 65535 bytes.
    const tailSize = Math.min(bytes, 65_557)
    const tail = await read(bytes - tailSize, tailSize)
    let end = tail.length - 22
    while (end >= 0 && tail.readUInt32LE(end) !== END_OF_DIRECTORY) end--
    if (end < 0) throw new Error('has no ZIP end record')
    const directory = tail.readUInt32LE(end + 16)
    const footer = directory >= 24 && directory <= bytes ? await read(directory - 24, 24) : Buffer.alloc(24)
    if (footer.toString('latin1', 8) !== BLOCK_MAGIC) throw new Error('has no APK signing block; build it with the release key')
    const size = Number(footer.readBigUInt64LE(0))
    if (size < 24 || size > directory) throw new Error('has a malformed APK signing block')
    if ((await read(directory - size, size)).includes(DEBUG_COMMON_NAME)) {
      throw new Error('is signed with the Android debug key; build it with the release key')
    }
  } finally { await file.close() }
}
