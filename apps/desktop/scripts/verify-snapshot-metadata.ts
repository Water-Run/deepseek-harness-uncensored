/** Exercise the physical Git metadata shipped beside app.asar. */
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { devNull } from 'node:os'
import { join } from 'node:path'

/**
 * Write an empty tree for each supported object format using the packaged Git directory.
 * @param runtime - Physical dsh directory under app.asar.unpacked.
 * @param scratch - Fresh smoke-test directory that owns all indexes and objects.
 */
export function verifySnapshotMetadata(runtime: string, scratch: string): void {
  const metadata = join(runtime, 'node_modules', '@deepseek-ai', 'dsh-workspace-changes', 'snapshot-metadata')
  for (const format of ['sha1', 'sha256'] as const) {
    const objects = join(scratch, `objects-${format}`)
    mkdirSync(objects)
    const tree = execFileSync('git', ['-c', 'core.fsmonitor=false', 'write-tree'], {
      cwd: scratch, encoding: 'utf8', timeout: 15_000, windowsHide: true, stdio: 'pipe',
      env: {
        ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/iu.test(key))),
        LC_ALL: 'C', GIT_DIR: join(metadata, format), GIT_INDEX_FILE: join(scratch, `index-${format}`),
        GIT_OBJECT_DIRECTORY: objects, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : devNull,
      },
    }).trim()
    if (tree !== createHash(format).update('tree 0\0').digest('hex')) {
      throw new Error(`desktop runtime: Git snapshot metadata did not produce a ${format} tree`)
    }
  }
}
