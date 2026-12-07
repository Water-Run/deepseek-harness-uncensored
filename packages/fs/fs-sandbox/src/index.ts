/**
 * `SandboxedFileSystem`: the sandbox-enforcing implementation of the
 * `@deepseek-ai/dsh-fs` Service Definition. It extends `LocalFileSystem` so all
 * text-storage mechanics — resolve, stat, read/stream, list, the atomic
 * write and the read-match-write edit critical section — are the local
 * implementation's, verbatim; this package adds only the per-call POLICY fence
 * on content and namespace mutations. Reads pass through untouched: every mode permits
 * reading.
 *
 * 写入端先验证规范路径。工作区模式的实际写入和目录项变更在受操作系统
 * 限制的子进程里执行。并发替换上级目录时，系统仍会限制写入范围。
 *
 * Per-call policy: `read-only` denies every mutation; `workspace-write` allows
 * a mutation only when the target canonicalizes under the policy's workspace
 * root, an explicit additional writable root, or a platform temp area from the
 * shared `writableRoots` policy; `danger-full-access` delegates unfenced. A
 * denial throws the structured `FS_SANDBOX_DENIED`.
 *
 * @module @deepseek-ai/dsh-fs-sandbox
 */

import { Context } from '@deepseek-ai/cordis'
import { dirname, parse } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LocalFileSystem } from '@deepseek-ai/dsh-fs-local'
import type { Config as LocalConfig, FileMutation } from '@deepseek-ai/dsh-fs-local'
import { FS_ERROR_CODES, FsError } from '@deepseek-ai/dsh-fs'
import type { FsDeleteOutcome, FsMoveOutcome, FsEditOutcome, FsEditRequest, FsTarget, FsVersion, FsWriteBytesOutcome, FsWriteIntent, FsWriteOutcome } from '@deepseek-ai/dsh-fs'
import { writableRoots } from '@deepseek-ai/dsh-sandbox'
import type { SandboxExecutionPolicy, SandboxMode } from '@deepseek-ai/dsh-sandbox'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type {} from '@deepseek-ai/dsh-subprocess'
import { isPathUnder } from './containment.ts'

/**
 * Plugin config: the local backend's knobs verbatim (`cwd` resolution default
 * and `diffBasisMaxBytes` overwrite-presentation bound). The sandbox default
 * (mode + `workspace-write` fallback root) is NOT here — `ctx.sandboxPolicy`
 * resolves each calling session for every enforcing capability.
 */
export type Config = LocalConfig

/**
 * Sandbox-enforcing filesystem backend. Registers as `ctx.fs` (loading it
 * INSTEAD OF `dsh-fs-local`, together with a `ctx.sandboxPolicy`, is the whole
 * swap — the model-facing tools are untouched). Its configured default mode is
 * the capability fact exposed by {@link sandboxMode}; `dsh-tool-fs` resolves
 * each session's mode and cwd into a policy for every mutation, while an
 * approved escalation may stamp a strictly wider mode for one call.
 */
export class SandboxedFileSystem extends LocalFileSystem {
  static inject = ['sandboxPolicy']

  private readonly defaultMode: SandboxMode
  constructor(ctx: Context, config: Config) {
    super(ctx, config)
    this.defaultMode = ctx.sandboxPolicy.defaultMode
  }

  /** The deployment default mode — the capability fact the tool layer reads to advertise escalation. */
  override get sandboxMode(): SandboxMode {
    return this.defaultMode
  }

  protected override async publishFile(
    target: FsTarget, content: string | Uint8Array, mode: number | undefined, signal: AbortSignal | undefined,
    options: { createIfAbsent?: boolean | undefined; existingDestination?: boolean | undefined },
    authorize?: () => Promise<void>, policy?: SandboxExecutionPolicy,
  ): Promise<void> {
    const execution = policy ?? this.ctx.sandboxPolicy.resolve()
    if (execution.mode !== 'workspace-write') return super.publishFile(target, content, mode, signal, options, authorize, execution)
    await authorize?.()
    return this.runMutation({
      kind: 'publish', target, mode, options,
      content: typeof content === 'string' ? content : Buffer.from(content).toString('base64'),
      binary: typeof content !== 'string',
    }, execution, signal)
  }

  protected override removeContent(target: FsTarget, signal?: AbortSignal, policy?: SandboxExecutionPolicy): Promise<void> {
    const execution = policy ?? this.ctx.sandboxPolicy.resolve()
    return execution.mode === 'workspace-write'
      ? this.runMutation({ kind: 'remove', target }, execution, signal)
      : super.removeContent(target, signal, execution)
  }

  protected override linkPath(source: FsTarget, target: FsTarget, signal?: AbortSignal, policy?: SandboxExecutionPolicy): Promise<void> {
    const execution = policy ?? this.ctx.sandboxPolicy.resolve()
    return execution.mode === 'workspace-write'
      ? this.runMutation({ kind: 'link', target, source }, execution, signal)
      : super.linkPath(source, target, signal, execution)
  }

  protected override unlinkPath(target: FsTarget, signal?: AbortSignal, policy?: SandboxExecutionPolicy): Promise<void> {
    const execution = policy ?? this.ctx.sandboxPolicy.resolve()
    return execution.mode === 'workspace-write'
      ? this.runMutation({ kind: 'unlink', target }, execution, signal)
      : super.unlinkPath(target, signal, execution)
  }

  private async runMutation(mutation: FileMutation, policy: SandboxExecutionPolicy, signal?: AbortSignal): Promise<void> {
    signal?.throwIfAborted()
    const checked = await this.checkedTarget(mutation.target, policy)
    if (checked.targetKey !== mutation.target.targetKey) {
      throw new FsError('File path changed; resolve it again before retrying.', 'FS_STALE_VERSION')
    }
    let root = policy.workspaceRoot
    if (process.platform === 'win32') {
      for (const candidate of writableRoots(policy)) {
        if (!(await isPathUnder(checked.targetKey, candidate))) continue
        root = candidate
        break
      }
      if (root === parse(root).root) root = dirname(checked.targetKey)
      if (root === parse(root).root) {
        throw new FsError('Workspace-write cannot apply a Windows sandbox grant to an entire volume.', 'FS_SANDBOX_DENIED')
      }
    }
    const runtime = mutationRuntime()
    const sandbox = this.ctx.get('sandbox')
    const subprocess = this.ctx.get('subprocess')
    if (sandbox === undefined || subprocess === undefined) {
      throw new FsError('Workspace-write file operations require sandbox and subprocess providers.', 'FS_SANDBOX_DENIED')
    }
    const { argv } = await sandbox.confine(runtime.argv, {
      mode: 'workspace-write', workspaceRoot: root,
      ...policy.additionalWritableRoots === undefined ? {} : { additionalWritableRoots: policy.additionalWritableRoots },
      ...policy.sessionId === undefined || root !== policy.workspaceRoot ? {} : { sessionId: policy.sessionId },
    }, signal)
    signal?.throwIfAborted()
    // 子进程可能已提交文件，启动后等它结束再报告结果。
    const handle = subprocess.spawn({
      argv, cwd: this.config.cwd, envBase: 'minimal', env: runtime.env,
      stdio: { stdin: { data: JSON.stringify(mutation) }, stdout: { maxBytes: 64 * 1024 }, stderr: { maxBytes: 4096 } },
      graceMs: 2000,
    })
    const outcome = await handle.done.finally(() => handle.waitForExit())
    const output = handle.collected.stdout?.readFrom(0)
    if (outcome.exitCode !== 0 || output === undefined || output.lossy) {
      throw new FsError('The confined file operation did not confirm its result. Inspect the path before retrying.', 'FS_IO_ERROR')
    }
    let reply: unknown
    try {
      reply = JSON.parse(output.text)
    } catch (error) {
      throw new FsError('The confined file operation returned an invalid result. Inspect the path before retrying.', 'FS_IO_ERROR', { cause: error })
    }
    if (typeof reply === 'object' && reply !== null && 'ok' in reply) {
      if (reply.ok === true) return
      if (reply.ok === false && 'message' in reply && typeof reply.message === 'string') {
        const code = 'code' in reply ? reply.code : undefined
        const fsCode = FS_ERROR_CODES.find(value => value === code)
        if (fsCode !== undefined) throw new FsError(reply.message, fsCode)
        throw Object.assign(new Error(reply.message), { code })
      }
    }
    throw new FsError('The confined file operation returned an invalid result. Inspect the path before retrying.', 'FS_IO_ERROR')
  }

  protected override async authorizeFileMutation(
    targets: readonly FsTarget[], signal?: AbortSignal, policy?: SandboxExecutionPolicy,
  ): Promise<void> {
    for (const target of targets) {
      const checked = await this.checkedTarget(target, policy)
      if (checked.targetKey !== target.targetKey) throw new FsError('File path changed; resolve it again before retrying.', 'FS_STALE_VERSION')
    }
    await super.authorizeFileMutation(targets, signal, policy)
  }

  /**
   * Fence the write by the per-call policy, then delegate to the inherited
   * atomic write. See {@link checkedTarget}.
   * @param target - the resolved target to write.
   * @param content - the full new file content.
   * @param expected - the write intent guarding the write; omit for unconditional.
   * @param signal - aborts before atomic publication takes effect.
   * @param sandboxPolicy - the per-call mode and workspace root; omit to use
   *   the deployment fallback.
   * @returns the write outcome from the inherited backend.
   */
  override async writeText(
    target: FsTarget,
    content: string,
    expected?: FsWriteIntent,
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsWriteOutcome> {
    return super.writeText(await this.checkedTarget(target, sandboxPolicy), content, expected, signal, sandboxPolicy)
  }

  /**
   * Fence the byte write by the per-call policy, then delegate to the inherited
   * atomic write. See {@link checkedTarget}.
   * @param target - the resolved target to write.
   * @param data - the exact bytes to store.
   * @param expected - the write intent guarding the write; omit for unconditional.
   * @param signal - aborts before atomic publication takes effect.
   * @param sandboxPolicy - the per-call mode and workspace root; omit to use
   *   the deployment fallback.
   * @returns the write outcome from the inherited backend.
   */
  override async writeBytes(
    target: FsTarget,
    data: Uint8Array,
    expected?: FsWriteIntent,
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsWriteBytesOutcome> {
    return super.writeBytes(await this.checkedTarget(target, sandboxPolicy), data, expected, signal, sandboxPolicy)
  }

  /**
   * Fence the edit by the per-call policy, then delegate to the inherited
   * atomic edit. See {@link checkedTarget}.
   * @param target - the resolved target to edit.
   * @param edit - the literal search/replace request.
   * @param expected - the version guard; omit for an unconditional edit.
   * @param signal - aborts before atomic publication takes effect.
   * @param sandboxPolicy - the per-call mode and workspace root; omit to use
   *   the deployment fallback.
   * @returns the edit outcome from the inherited backend.
   */
  override async editText(
    target: FsTarget,
    edit: FsEditRequest,
    expected?: { version: FsVersion },
    signal?: AbortSignal,
    sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsEditOutcome> {
    return super.editText(await this.checkedTarget(target, sandboxPolicy), edit, expected, signal, sandboxPolicy)
  }

  /**
   * Fence the mutation before delegating to the local provider.
   * @param sandboxPolicy - per-call mode and workspace root; omit for the deployment fallback.
   */
  override async patchText(
    target: FsTarget, hunks: Parameters<LocalFileSystem['patchText']>[1], expected?: { version: FsVersion },
    signal?: AbortSignal, sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsEditOutcome> {
    return super.patchText(await this.checkedTarget(target, sandboxPolicy), hunks, expected, signal, sandboxPolicy)
  }

  /**
   * Fence the mutation before delegating to the local provider.
   * @param sandboxPolicy - per-call mode and workspace root; omit for the deployment fallback.
   */
  override async deleteFile(
    target: FsTarget, expected?: { version: FsVersion }, signal?: AbortSignal, sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsDeleteOutcome> {
    return super.deleteFile(await this.checkedTarget(target, sandboxPolicy), expected, signal, sandboxPolicy)
  }

  /**
   * Fence the mutation before delegating to the local provider.
   * @param sandboxPolicy - per-call mode and workspace root; omit for the deployment fallback.
   */
  override async moveFile(
    source: FsTarget, destination: FsTarget, options: Parameters<LocalFileSystem['moveFile']>[2],
    signal?: AbortSignal, sandboxPolicy?: SandboxExecutionPolicy,
  ): Promise<FsMoveOutcome> {
    const checkedSource = await this.checkedTarget(source, sandboxPolicy)
    const checkedDestination = await this.checkedTarget(destination, sandboxPolicy)
    return super.moveFile(checkedSource, checkedDestination, options, signal, sandboxPolicy)
  }

  /**
   * Enforce the per-call policy against `target` and return the EXACT target the
   * mutation must use, so the checked identity is the mutated one (no
   * check-here-write-there TOCTOU). `read-only` denies; `workspace-write`
   * re-canonicalizes NOW (`resolve` realpaths the deepest existing ancestor,
   * reflecting a concurrently swapped symlink), requires containment under a
   * writable root, and returns THAT fresh target; `danger-full-access` returns
   * the caller's target unfenced. Throws the structured `FS_SANDBOX_DENIED` on
   * refusal — the tool layer maps it to the model-facing `[sandbox: …]` marker
   * and the escalation hint.
   */
  private async checkedTarget(target: FsTarget, sandboxPolicy?: SandboxExecutionPolicy): Promise<FsTarget> {
    const policy = sandboxPolicy ?? this.ctx.sandboxPolicy.resolve()
    const { mode } = policy
    if (mode === 'danger-full-access') return target
    if (mode === 'read-only') {
      throw new FsError(`cannot write "${target.displayPath}": file access denied under read-only mode`, 'FS_SANDBOX_DENIED')
    }
    // workspace-write: containment on the FRESH canonical path (catches a
    // symlink ancestor swapped since the tool resolved this target), and the
    // mutation delegates with THIS fresh target — never the stale one.
    const fresh = await this.resolve(target.displayPath)
    let contained = false
    for (const root of writableRoots(policy)) {
      if (await isPathUnder(fresh.targetKey, root)) {
        contained = true
        break
      }
    }
    if (!contained) {
      throw new FsError(`cannot write "${target.displayPath}": file access denied under workspace-write mode`, 'FS_SANDBOX_DENIED')
    }
    return fresh
  }
}

function mutationRuntime(): { argv: string[]; env: Record<string, string> } {
  if ('pkg' in process) return { argv: [process.execPath], env: { DSH_FS_MUTATION_RUNNER: '1' } }
  const source = import.meta.url.endsWith('.ts')
  const moduleUrl = import.meta.resolve(source ? '@deepseek-ai/dsh-fs-local/src/index.ts' : '@deepseek-ai/dsh-fs-local')
  const program = `import { runFileMutation } from ${JSON.stringify(moduleUrl)}; await runFileMutation();`
  return {
    argv: [process.execPath, ...source ? ['--import', import.meta.resolve('tsx/esm')] : [], '--input-type=module', '--eval', program],
    env: {
      ...source ? { TSX_TSCONFIG_PATH: fileURLToPath(new URL('../../../../tsconfig.base.json', import.meta.url)) } : {},
      ...process.versions.electron === undefined ? {} : { ELECTRON_RUN_AS_NODE: '1' },
    },
  }
}

export default SandboxedFileSystem
