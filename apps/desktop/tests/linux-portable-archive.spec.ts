import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { create } from 'tar'
import { expect, it } from 'vitest'
import { verifyLinuxDebianArchive } from '../scripts/verify-linux-debian-archive.ts'
import { LINUX_PACKAGE_METADATA_FILES, verifyLinuxPortableArchive } from '../scripts/verify-linux-portable-archive.ts'

const files = {
  'deepseek-harness-uncensored': 'owned executable',
  'resources/app.asar': 'packaged application',
  'resources/tray.png': 'packaged tray',
  'resources/runtime/cli/bin/dsh-uncensored': 'owned launcher',
}

interface ArchiveOptions {
  readonly metadata?: boolean
  readonly modeFor?: (path: string, isDirectory: boolean) => number | undefined
}

async function withArchive(
  launchMode: number,
  consume: (archive: string, application: string) => Promise<void>,
  directory = 'portable application',
  options: ArchiveOptions = {},
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), 'dshu-portable-archive-'))
  const application = join(root, directory)
  const archive = join(root, 'portable.tar.gz')
  const metadataFiles = new Set(LINUX_PACKAGE_METADATA_FILES)
  try {
    for (const [path, bytes] of Object.entries(files)) {
      const destination = join(application, path)
      await mkdir(dirname(destination), { recursive: true })
      await writeFile(destination, bytes)
    }
    if (options.metadata === true) {
      for (const path of LINUX_PACKAGE_METADATA_FILES) {
        const destination = join(root, path)
        await mkdir(dirname(destination), { recursive: true })
        await writeFile(destination, 'metadata')
      }
    }
    await create({ cwd: root, file: archive, gzip: true, onWriteEntry(entry) {
      if (entry.stat?.isFile()) {
        const fallback = metadataFiles.has(entry.path) ? 0o644
          : entry.path.endsWith('/bin/dsh-uncensored') ? launchMode
            : entry.path.endsWith('tray.png') ? 0o644 : 0o755
        const mode = options.modeFor?.(entry.path, false) ?? fallback
        entry.stat.mode = (entry.stat.mode & ~0o777) | mode
      } else if (entry.stat?.isDirectory()) {
        const mode = options.modeFor?.(entry.path, true) ?? 0o755
        entry.stat.mode = (entry.stat.mode & ~0o777) | mode
      }
    } }, options.metadata === true ? [directory, 'usr'] : [directory])
    await consume(archive, application)
  } finally { await rm(root, { recursive: true, force: true }) }
}

it('compares the archived bytes with the assembled application, including same-size changes', async () => {
  await withArchive(0o755, async (archive, application) => {
    await expect(verifyLinuxPortableArchive(archive, application)).resolves.toBeUndefined()
    await writeFile(join(application, 'resources/app.asar'), files['resources/app.asar'].toUpperCase())
    await expect(verifyLinuxPortableArchive(archive, application)).rejects.toThrow('assembled file differs for resources/app.asar')
  })
})

it('rejects a portable CLI launcher that loses its executable mode', async () => {
  await withArchive(0o644, async (archive, application) => {
    await expect(verifyLinuxPortableArchive(archive, application)).rejects.toThrow('executable permission missing for resources/runtime/cli')
  })
})

it('rejects a CLI launcher executable only by the package owner', async () => {
  await withArchive(0o744, async (archive, application) => {
    await expect(verifyLinuxPortableArchive(archive, application)).rejects.toThrow('executable permission missing')
  })
})

it('rejects a portable file that other accounts cannot read', async () => {
  await withArchive(0o755, async (archive, application) => {
    await expect(verifyLinuxPortableArchive(archive, application))
      .rejects.toThrow('file is not readable by other users: portable application/resources/app.asar')
  }, 'portable application', { modeFor: path => path.endsWith('/resources/app.asar') ? 0o600 : undefined })
})

it('rejects a portable directory that other accounts cannot traverse', async () => {
  await withArchive(0o755, async (archive, application) => {
    await expect(verifyLinuxPortableArchive(archive, application))
      .rejects.toThrow('directory is not readable by other users: portable application')
  }, 'portable application', {
    modeFor: (path, isDirectory) => isDirectory && path.replace(/\/+$/u, '') === 'portable application' ? 0o700 : undefined,
  })
})

it('rejects a tray bitmap that differs from the assembled application', async () => {
  await withArchive(0o755, async (archive, application) => {
    await writeFile(join(application, 'resources/tray.png'), 'replaced tray')
    await expect(verifyLinuxPortableArchive(archive, application)).rejects.toThrow('assembled file differs for resources/tray.png')
  })
})

function debianMember(name: string, content: Buffer): Buffer {
  const header = name.padEnd(16) + '0'.padEnd(12) + '0'.padEnd(6) + '0'.padEnd(6)
    + '100644'.padEnd(8) + String(content.length).padEnd(10) + '\x60\n'
  return Buffer.concat([Buffer.from(header), content, content.length % 2 === 0 ? Buffer.alloc(0) : Buffer.from('\n')])
}

async function writeDeb(archive: string): Promise<string> {
  const deb = join(dirname(archive), 'package.deb')
  const bytes = Buffer.concat([Buffer.from('!<arch>\n'), debianMember('debian-binary', Buffer.from('2.0\n')),
    debianMember('control.tar.gz', Buffer.from('x')), debianMember('data.tar.gz/', await readFile(archive))])
  await writeFile(deb, bytes)
  return deb
}

it('selects the Debian data member after an odd-sized member and rejects a truncated payload', async () => {
  await withArchive(0o755, async (archive, application) => {
    const deb = await writeDeb(archive)
    await expect(verifyLinuxDebianArchive(deb, application, 'x64')).resolves.toBeUndefined()
    await expect(verifyLinuxDebianArchive(deb, application, 'arm64')).rejects.toThrow()
    await expect(verifyLinuxDebianArchive(deb, application, 'ia32')).rejects.toThrow('unsupported architecture')
    const bytes = await readFile(deb)
    await writeFile(deb, bytes.subarray(0, -5))
    await expect(verifyLinuxDebianArchive(deb, application, 'x64')).rejects.toThrow('member exceeds the package size')
  }, 'opt/DeepSeek Harness Uncensored', { metadata: true })
})

it('requires the arm64 Debian launcher and sandbox root without spaces', async () => {
  await withArchive(0o755, async (archive, application) => {
    const deb = await writeDeb(archive)
    await expect(verifyLinuxDebianArchive(deb, application, 'arm64')).resolves.toBeUndefined()
    await expect(verifyLinuxDebianArchive(deb, application, 'x64')).rejects.toThrow()
  }, 'opt/DeepSeekHarnessUncensored', { metadata: true })
})

it('rejects Debian metadata that other accounts cannot read', async () => {
  await withArchive(0o755, async (archive, application) => {
    await expect(verifyLinuxDebianArchive(await writeDeb(archive), application, 'x64'))
      .rejects.toThrow('file is not readable by other users: usr/share/applications/deepseek-harness-uncensored.desktop')
  }, 'opt/DeepSeek Harness Uncensored', {
    metadata: true,
    modeFor: path => path.endsWith('.desktop') ? 0o600 : undefined,
  })
})
