/**
 * Host-filesystem implementation of `ctx.fs`. Realpath-derived target identity makes aliases
 * share stale guards, and writes through a symlink update its target without replacing the link.
 * @module @deepseek-ai/dsh-fs-local
 */

import type { PatchHunk } from '@deepseek-ai/dsh-fs-patch'
import { Context } from '@deepseek-ai/cordis'
import { constants as bufferConstants } from 'node:buffer'
import { once } from 'node:events'
import { link, unlink } from 'node:fs/promises'
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'
import { watch } from 'chokidar'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import z from '@deepseek-ai/schemastery'
import { FileSystem, FsError, type FsVersion } from '@deepseek-ai/dsh-fs'
import type {
  FsDeleteOutcome,
  FsMoveOutcome,
  FsDirEntry,
  FsEditOutcome,
  FsEditRequest,
  FsInfo,
  FsPathInfo,
  FsTarget,
  FsWriteIntent,
  FsWriteBytesOutcome,
  FsWriteOutcome,
} from '@deepseek-ai/dsh-fs'
import { expandHomePrefix, localFileOperation, readByteWindow, streamWholeText } from './fsio.ts'
import { fileOperations, type FileOperationHooks, type SharedFileOperations } from '@deepseek-ai/dsh-util-file-operations'

export type { FileOperationHooks } from '@deepseek-ai/dsh-util-file-operations'

/** Configuration for the local filesystem backend. */
export interface Config {
  /** Base directory for relative paths. Defaults to `process.cwd()`. */
  cwd?: string
  /**
   * Exclusive UTF-8 byte limit on each overwrite-diff side, capped by the
   * runtime's safe allocation/decode maximum. Defaults to 10 MiB.
   */
  diffBasisMaxBytes?: number
}

type ResolvedConfig = Required<Config>
const DEFAULT_DIFF_BASIS_MAX_BYTES = 10 * 1024 * 1024
const MAX_DIFF_BASIS_BYTES = Math.min(
  bufferConstants.MAX_LENGTH,
  bufferConstants.MAX_STRING_LENGTH,
)

/**
 * The host-filesystem backend. Reads resolve relative paths from {@link Config.cwd}
 * (a resolution default, NOT a containment boundary — see the filesystem
 * capability-seam Agent Note); enforce
 * containment with a stricter backend or a `tools/execute` permission plugin.
 */
export class LocalFileSystem extends FileSystem {
  override async watch(target: FsTarget, changed: (error?: Error) => void, signal: AbortSignal): Promise<() => Promise<void>> {
    return this.watchLocal(target, (_entry, error) => { if (error === undefined) changed(); else changed(error) }, signal)
  }

  /**
   * Observe a local path while retaining the event path for provider checks.
   * @param target - Resolved watch target.
   * @param changed - Receives the affected absolute path, or the root path and an error.
   * @param signal - Cancels initialization.
   * @param followSymlinks - Whether to listen through links within a watched directory.
   * @returns Idempotent native watch release.
   */
  protected async watchLocal(
    target: FsTarget, changed: (entry: string, error?: Error) => void, signal: AbortSignal, followSymlinks = true,
  ): Promise<() => Promise<void>> {
    signal.throwIfAborted()
    const path = resolve(this.processPath(target))
    const directory = (await this.stat(target, signal))?.type === 'directory'
    signal.throwIfAborted()
    const root = directory ? path : dirname(path)
    const watcher = watch(root, {
      ignoreInitial: true, depth: 0, ...followSymlinks ? {} : { followSymlinks: false },
      ignored: entry => !directory && resolve(entry) !== root && resolve(entry) !== path,
    })
    watcher.on('all', (_event, entry) => {
      if (directory || resolve(entry) === path) changed(resolve(entry))
    })
    watcher.on('error', (error) => { changed(path, error instanceof Error ? error : new Error(String(error))) })
    try {
      await once(watcher, 'ready', { signal })
      return () => watcher.close()
    } catch (error) {
      await watcher.close()
      throw error
    }
  }

  static Config: z<Config> = z.object({
    cwd: z.string().default(process.cwd()),
    diffBasisMaxBytes: z.number().default(DEFAULT_DIFF_BASIS_MAX_BYTES),
  })

  /** Validated config (schemastery applied the defaults before construction). */
  readonly config: ResolvedConfig
  /** Native publication steps and test hooks passed to every file operation. */
  internals: FileOperationHooks & {
    beforeFileMutation?: () => void | Promise<void>
    unlinkFile?: (path: string) => Promise<void>
  } = {}
  /** Per-targetKey tail promise: serializes mutating ops so the read→guard→write
   * window can't interleave, making concurrent writes/edits deterministically
   * ordered (one wins, the rest see the new version and reject as stale). */
  private locks = new Map<string, Promise<unknown>>()
  /** The shared file operations on this machine. */
  private readonly files: SharedFileOperations

  constructor(ctx: Context, config: Config) {
    super(ctx)
    const resolved = config as ResolvedConfig
    if (!Number.isSafeInteger(resolved.diffBasisMaxBytes)
      || resolved.diffBasisMaxBytes <= 0
      || resolved.diffBasisMaxBytes > MAX_DIFF_BASIS_BYTES) {
      throw new Error(`fs-local: diffBasisMaxBytes must be a positive safe integer no greater than ${MAX_DIFF_BASIS_BYTES}`)
    }
    this.config = resolved
    this.files = this.operations()
  }

  /** Each mutation captures its own policy and targets even when different files are staged concurrently. */
  private operations(admission?: Pick<FileOperationHooks, 'authorizePublication' | 'authorizeRemoval'>): SharedFileOperations {
    const resolved = this.config
    return fileOperations((request, signal) => localFileOperation(request, signal, { ...this.internals, ...admission }), {
      keyOf: real => real, pathOf: target => target.targetKey, cwd: resolved.cwd, expandPath: expandHomePrefix,
      basisMaxBytes: resolved.diffBasisMaxBytes,
    })
  }

  /** Run one mutation under the same lock ordering as multi-target operations. */
  private withLock<T>(targetKey: string, op: () => Promise<T>): Promise<T> {
    return this.withLocks([targetKey], op)
  }

  /** Acquire distinct keys in lexical order and release inner locks before outer locks. */
  private withLocks<T>(keys: string[], op: () => Promise<T>): Promise<T> {
    const ordered = [...new Set(keys)].sort()
    const acquire = async (index: number): Promise<T> => {
      const key = ordered[index]
      if (key === undefined) return op()
      const prior = this.locks.get(key) ?? Promise.resolve()
      const run = prior.then(() => acquire(index + 1))
      const tail = run.then(() => undefined, () => undefined)
      this.locks.set(key, tail)
      try {
        return await run
      } finally {
        if (this.locks.get(key) === tail) this.locks.delete(key)
      }
    }
    return acquire(0)
  }

  /**
   * Revalidate provider-owned mutation policy inside the file lock and at atomic publication.
   * @param target - Exact destination whose canonical identity must remain authorized.
   * @param signal - Cancellation checked before staging or committing content.
   * @returns Completion when the destination remains permitted; rejection leaves final content unpublished.
   */
  protected authorizeMutation(target: FsTarget, signal?: AbortSignal): Promise<void> {
    void target
    if (signal?.aborted) throw new FsError('write aborted', 'FS_ABORTED')
    return Promise.resolve()
  }

  /**
   * Check both move endpoints before staging or publishing the destination.
   * @param source - File that the operation reads and removes.
   * @param destination - File that the operation publishes.
   * @param signal - Caller cancellation applies before staging starts.
   * @returns Completion when both endpoints permit the move.
   */
  protected async authorizeMove(source: FsTarget, destination: FsTarget, signal?: AbortSignal): Promise<void> {
    await this.authorizeMutation(source, signal)
    await this.authorizeMutation(destination, signal)
  }

  /**
   * Recheck every namespace target under the operation's policy while mutation locks are held.
   * @param targets - Source and, for rename, destination.
   * @param signal - Cancels before a native effect.
   * @param policy - Per-call sandbox policy; the bare local backend has no sandbox.
   * @returns Completion only while all targets remain authorized and resolve to the same paths.
   */
  protected async authorizeFileMutation(
    targets: readonly FsTarget[], signal?: AbortSignal, policy?: SandboxExecutionPolicy,
  ): Promise<void> {
    void policy
    for (const target of targets) {
      await this.authorizeMutation(target, signal)
      const fresh = await this.files.resolve(target.displayPath, { cwd: this.config.cwd })
      if (fresh.targetKey !== target.targetKey) throw new FsError('File path changed; resolve it again before retrying.', 'FS_STALE_VERSION')
      const entry = await this.files.lstat(target.displayPath)
      if (entry?.type === 'symlink') throw new FsError('File removal and renaming do not follow symbolic-link entries.', 'FS_NOT_REGULAR_FILE')
    }
    if (signal?.aborted) throw new FsError('file mutation aborted', 'FS_ABORTED')
  }

  private async checkedSource(target: FsTarget, expected: { version: FsVersion }): Promise<void> {
    const source = await this.files.lstat(target.targetKey)
    if (source === undefined || source.version !== expected.version) throw new FsError('Source file changed; inspect it before retrying.', 'FS_STALE_VERSION')
    if (source.type !== 'file') throw new FsError('Only regular files can be removed or renamed.', 'FS_NOT_REGULAR_FILE')
  }

  override async removeFile(
    target: FsTarget, expected: { version: FsVersion }, signal?: AbortSignal, sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<void> {
    return this.withLock(target.targetKey, async () => {
      await this.authorizeFileMutation([target], signal, sandboxPolicy)
      await this.checkedSource(target, expected)
      await this.internals.beforeFileMutation?.()
      await this.authorizeFileMutation([target], signal, sandboxPolicy)
      await this.checkedSource(target, expected)
      if (signal?.aborted) throw new FsError('file deletion aborted', 'FS_ABORTED')
      try { await (this.internals.unlinkFile ?? unlink)(target.targetKey) }
      catch (error) { throw this.fileMutationError(error) }
    })
  }

  override async renameFile(
    source: FsTarget, destination: FsTarget, expected: { version: FsVersion },
    signal?: AbortSignal, sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<void> {
    const keys = [...new Set([source.targetKey, destination.targetKey])].sort()
    const locked = (index: number): Promise<void> => {
      const key = keys[index]
      return key === undefined ? this.renameLocked(source, destination, expected, signal, sandboxPolicy)
        : this.withLock(key, () => locked(index + 1))
    }
    return locked(0)
  }

  private async renameLocked(
    source: FsTarget, destination: FsTarget, expected: { version: FsVersion },
    signal?: AbortSignal, policy?: SandboxExecutionPolicy,
  ): Promise<void> {
    const targets = [source, destination]
    await this.authorizeFileMutation(targets, signal, policy)
    await this.checkedSource(source, expected)
    await this.internals.beforeFileMutation?.()
    await this.authorizeFileMutation(targets, signal, policy)
    await this.checkedSource(source, expected)
    if (signal?.aborted) throw new FsError('file rename aborted', 'FS_ABORTED')
    try { await (this.internals.linkFile ?? link)(source.targetKey, destination.targetKey) }
    catch (error) { throw this.fileMutationError(error) }
    try {
      // Publication is irreversible for this call: never remove a destination another writer may own.
      const original = await this.files.lstat(source.targetKey), published = await this.files.lstat(destination.targetKey)
      if (original?.type !== 'file' || published?.type !== 'file' || original.version !== published.version) {
        throw new FsError('Source changed after destination publication.', 'FS_STALE_VERSION')
      }
      await (this.internals.unlinkFile ?? unlink)(source.targetKey)
    } catch (error) {
      throw new FsError(`Destination "${destination.displayPath}" was created but source "${source.displayPath}" removal did not complete. Inspect both paths before retrying.`, 'FS_PARTIAL_MUTATION', { cause: error })
    }
  }

  private fileMutationError(error: unknown): FsError {
    const code = error instanceof Error && 'code' in error ? error.code : undefined
    if (code === 'EEXIST') return new FsError('Destination already exists; choose an absent path.', 'FS_ALREADY_EXISTS', { cause: error })
    if (code === 'ENOENT') return new FsError('Source or destination parent is missing.', 'FS_NOT_FOUND', { cause: error })
    if (code === 'EACCES' || code === 'EPERM') return new FsError('File mutation was denied by the operating system.', 'FS_PERMISSION_DENIED', { cause: error })
    return new FsError('File mutation failed; cross-filesystem renames are not supported.', 'FS_IO_ERROR', { cause: error })
  }

  private withWrite<T>(target: FsTarget, signal: AbortSignal | undefined, run: (files: SharedFileOperations) => Promise<T>): Promise<T> {
    return this.withLock(target.targetKey, async () => {
      const admit = () => this.authorizeMutation(target, signal)
      await admit()
      return run(this.operations({ authorizePublication: admit, authorizeRemoval: admit }))
    })
  }

  override resolve(path: string, opts?: { cwd?: string; signal?: AbortSignal }): Promise<FsTarget> {
    return this.files.resolve(path, opts)
  }

  override processPath(target: FsTarget): string {
    return String(target.targetKey)
  }

  override processPathFromHostPath(hostPath: string): string | undefined {
    return isAbsolute(hostPath) ? resolve(hostPath) : undefined
  }

  override fileUrl(target: FsTarget): string {
    return pathToFileURL(this.processPath(target)).href
  }

  override contains(parent: FsTarget, child: FsTarget): boolean {
    const path = relative(this.processPath(parent), this.processPath(child))
    return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path))
  }

  override stat(target: FsTarget, signal?: AbortSignal): Promise<FsInfo | undefined> {
    return this.files.stat(target, signal)
  }

  override lstat(path: string, opts?: { cwd?: string }, signal?: AbortSignal): Promise<FsPathInfo | undefined> {
    return this.files.lstat(path, opts, signal)
  }

  override readText(target: FsTarget, signal?: AbortSignal): Promise<string> {
    return this.files.readText(target, signal)
  }

  override streamText(target: FsTarget, signal?: AbortSignal): Promise<AsyncIterable<string>> {
    return Promise.resolve(streamWholeText({ displayPath: target.displayPath, targetKey: target.targetKey }, signal))
  }

  override readBytes(target: FsTarget, signal: AbortSignal | undefined, maxBytes: number): Promise<Uint8Array> {
    return this.files.readBytes(target, signal, maxBytes)
  }

  override async readByteRange(target: FsTarget, range: { offset: number; length: number }, signal?: AbortSignal): Promise<Uint8Array> {
    return readByteWindow({ displayPath: target.displayPath, targetKey: target.targetKey }, range, signal)
  }

  override listDir(target: FsTarget, signal?: AbortSignal): Promise<FsDirEntry[]> {
    return this.files.listDir(target, signal)
  }

  override writeText(target: FsTarget, content: string, expected?: FsWriteIntent, signal?: AbortSignal): Promise<FsWriteOutcome> {
    return this.withWrite(target, signal, files => files.writeText(target, content, expected, signal))
  }

  override writeBytes(target: FsTarget, data: Uint8Array, expected?: FsWriteIntent, signal?: AbortSignal): Promise<FsWriteBytesOutcome> {
    return this.withWrite(target, signal, files => files.writeBytes(target, data, expected, signal))
  }

  override editText(
    target: FsTarget, edit: FsEditRequest, expected?: { version: FsVersion }, signal?: AbortSignal,
  ): Promise<FsEditOutcome> {
    return this.withWrite(target, signal, files => files.editText(target, edit, expected, signal))
  }

  override patchText(
    target: FsTarget, hunks: readonly PatchHunk[], expected?: { version: FsVersion }, signal?: AbortSignal,
  ): Promise<FsEditOutcome> {
    return this.withWrite(target, signal, files => files.patchText(target, hunks, expected, signal))
  }

  override deleteFile(target: FsTarget, expected?: { version: FsVersion }, signal?: AbortSignal): Promise<FsDeleteOutcome> {
    return this.withWrite(target, signal, files => files.deleteFile(target, expected, signal))
  }

  override async moveFile(
    source: FsTarget, destination: FsTarget, options: Parameters<FileSystem['moveFile']>[2], signal?: AbortSignal,
  ): Promise<FsMoveOutcome> {
    if (source.targetKey === destination.targetKey) {
      throw new FsError(`cannot move "${source.displayPath}" to itself`, 'FS_SAME_TARGET')
    }
    return this.withLocks([source.targetKey, destination.targetKey], async () => {
      await this.authorizeMove(source, destination, signal)
      const files = this.operations({
        authorizePublication: () => this.authorizeMove(source, destination),
        authorizeRemoval: () => this.authorizeMutation(source),
      })
      return files.moveFile(source, destination, options, signal)
    })
  }
}

export default LocalFileSystem
