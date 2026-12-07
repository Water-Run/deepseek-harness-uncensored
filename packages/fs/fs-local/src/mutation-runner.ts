/** 在已启用文件系统隔离的进程中执行一次写入或目录项变更。 */
import { link, unlink } from 'node:fs/promises'
import { text } from 'node:stream/consumers'
import type { FsTarget } from '@deepseek-ai/dsh-fs'
import { removeFile, writeFileAtomic } from './fsio.ts'

export type FileMutation =
  | {
    kind: 'publish'
    target: FsTarget
    content: string
    binary: boolean
    mode?: number | undefined
    options: { createIfAbsent?: boolean | undefined; existingDestination?: boolean | undefined }
  }
  | { kind: 'remove' | 'unlink'; target: FsTarget }
  | { kind: 'link'; target: FsTarget; source: FsTarget }

/**
 * 从父进程的专用管道读取一个已授权的操作。完成原子发布和清理后再发送回执。
 * @returns 回执写入标准输出后结束。
 */
export async function runFileMutation(): Promise<void> {
  const request = JSON.parse(await text(process.stdin)) as FileMutation
  const { target } = request
  try {
    switch (request.kind) {
      case 'publish':
        await writeFileAtomic(target.targetKey, request.binary ? Buffer.from(request.content, 'base64') : request.content,
          request.mode, undefined, undefined, { displayPath: target.displayPath,
            ...(request.options.createIfAbsent === undefined ? {} : { createIfAbsent: request.options.createIfAbsent }),
            ...(request.options.existingDestination === undefined ? {} : { existingDestination: request.options.existingDestination }),
          })
        break
      case 'remove': await removeFile(target.targetKey, target.displayPath); break
      case 'unlink': await unlink(target.targetKey); break
      case 'link': await link(request.source.targetKey, target.targetKey); break
    }
    process.stdout.write('{"ok":true}\n')
  } catch (error) {
    const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined
    const message = error instanceof Error ? error.message : String(error)
    process.stdout.write(JSON.stringify({ ok: false, code, message }) + '\n')
  }
}
