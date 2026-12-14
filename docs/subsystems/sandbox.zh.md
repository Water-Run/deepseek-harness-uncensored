# 进程沙箱

[English](sandbox.md) | 中文

[dsh-sandbox](../../packages/sandbox/sandbox) 的进程沙箱 seam 将与配套子进程提供方共享执行环境的子进程 argv 包装在文件效果策略中，而不将消费方耦合到特定平台运行器。[dsh-sandbox-local](../../packages/sandbox/sandbox-local) 提供 Linux bwrap/Landlock、macOS Seatbelt 与 Windows ACL 受限令牌后端；[dsh-bash-sandbox](../../packages/shell/bash-sandbox) 和 [dsh-pwsh-sandbox](../../packages/shell/pwsh-sandbox) 是其消费方。[dsh-sandbox-ssh](../../packages/ssh/sandbox-ssh/README.zh.md) 通过与 SSH 文件系统及子进程提供方配套的远端后端执行同一策略。

源码：[`packages/sandbox/sandbox/src/index.ts`](../../packages/sandbox/sandbox/src/index.ts)

## 模式与强制执行

`SandboxMode` 仅管控文件系统效果。`read-only` 要求后端拒绝写入——POSIX runner 还会授予其 shell 所需的 `/dev/null` 接收器，而 Windows ACL runner 不授予任何显式可写根目录，并因环境 ACL 缺口报告部分强制执行；`workspace-write` 允许在工作区根目录、受支持的额外目录及后端承诺的临时区域下写入；`danger-full-access` 绕过隔离。Windows 子进程忽略额外目录授权；Harness 文件工具独立执行这些授权。网络与进程可见性不在此处的定义范围内。

```ts type-equiv
/**
 * File-effect policy for confined processes. `read-only` permits only required
 * sinks such as `/dev/null`; `workspace-write` also permits the workspace,
 * explicit extra roots where supported, and backend-defined temp areas; `danger-full-access` bypasses confinement. Network
 * and process visibility are outside this vocabulary.
 */
type SandboxMode = 'read-only' | 'workspace-write' | 'danger-full-access'
```

只有前两种模式可以发送给提供方。`danger-full-access` 的消费方直接 spawn 原始 argv，不调用 `ctx.sandbox`。

```ts type-equiv
/** A confining (non-`danger-full-access`) mode — the modes a {@link SandboxPolicy} can carry. */
type ConfinedSandboxMode = Exclude<SandboxMode, 'danger-full-access'>
```

强制执行完整性是后端报告的事实。`full` 表示后端管控了该模式承诺的所有文件效果；`partial` 表示活跃后端或较旧的内核 ABI 仅管控其中一个子集，因此要求绝对保证的消费方必须拒绝或向上暴露这一区别。当前的部分强制执行情形包括较旧的 Landlock ABI，以及 Windows ACL runner 的硬链接、读取不受限与 AppContainer ACL 边界。

```ts type-equiv
/**
 * Enforcement completeness for this host. `partial` means an active backend or
 * older kernel ABI cannot govern every promised file effect; callers requiring
 * an absolute boundary must not treat it as `full`.
 */
type SandboxEnforcement = 'full' | 'partial'
```

## 逐调用策略

完整执行策略会按每次能力调用解析并携带。它包括 `danger-full-access`，因此消费方可以只解析一次策略，再决定是否绕过约束。普通工具调用从调用会话的当前工作目录派生 `workspaceRoot`；部署配置提供无 agent 调用的回退值和共享的额外写入授权。存活 Session 的注册为后续解析添加 effect 生命周期内的目录授权。解析器保留执行环境中的绝对路径写法。执行限制的提供方在文件实际存在的位置规范化根目录，因此包含 `symlink/..` 的 cwd 会标识配套子进程提供方实际运行的目录。

```ts type-equiv
/**
 * The complete file-effect policy resolved for one capability call. The root
 * is carried even under modes that do not consume it so callers can resolve
 * policy once before choosing the enforcement path.
 */
interface SandboxExecutionPolicy {
  /** The file-effect mode this execution runs under. */
  mode: SandboxMode
  /** Absolute root directory `workspace-write` may write under. */
  workspaceRoot: string
  /**
   * Extra physical absolute directories `workspace-write` may also write under.
   * Absence means none. The enforcing host rejects missing, non-directory, and
   * symlinked entries on each call. Remote paths are checked on the remote host.
   * Windows process confinement ignores these; harness filesystem operations honor them.
   * These grant nothing under `read-only` or `danger-full-access`.
   */
  additionalWritableRoots?: readonly string[]
  /**
   * Opaque identity of the calling session (the branded `dsh-session`
   * SessionId). Backends key per-session state off it (e.g. windows-acl gives
   * each live session/workspace pair a random private temp directory and SID,
   * while the workspace SID and standing grant remain per-workspace); absent
   * for agentless calls, which fall back to per-call backend state.
   */
  sessionId?: SessionId
}
```

`ctx.sandboxPolicy.resolve()` 接收活跃会话；对于已批准的重试，还接收显式模式。该服务拥有优先级与 root 回退规则，使 bash 和 fs 不必重复实现。

```ts type-equiv
/** Inputs that select the sandbox policy for one capability call. */
interface SandboxPolicyRequest {
  /** Calling Session whose current workspace root supplies the boundary. */
  session?: Session
  /** Explicit approved mode override, which outranks session policy. */
  mode?: SandboxMode
}
```

只有受约束的执行会到达 `ctx.sandbox`；传给提供方的策略在保留同一 root 的同时收窄模式。这使并发会话、消费方与一次性提权重试可以向同一提供方请求不同边界，而无需改变提供方状态。

```ts type-equiv
/**
 * What one confined execution is allowed to touch — carried PER CALL, not
 * fixed on the provider: two consumers may confine under different policies
 * at the same instant (bash under `read-only` while a confined child agent
 * needs its state directory writable), and an approved escalated retry is a
 * new call with a wider policy. Defaulting/resolution is an explicit step at
 * the consumer boundary; the provider treats the policy as fully specified.
 */
interface SandboxPolicy extends SandboxExecutionPolicy {
  /** The file-effect mode this execution runs under. */
  mode: ConfinedSandboxMode
}
```

<a id="wrapped-argv-and-classification-dialects"></a>

## 包装后的 argv 与分类方言

`RunnerFailureRule` 汇集用于判定 runner 在执行命令前失败的证据。消费方要求进程以非零状态退出，并同时满足可选的允许退出码门控，以及余下某一 stderr 行中不区分大小写的致命签名。系统会先按不区分大小写的整行精确匹配移除信息性排除项，因此无害的 runner 通知本身不能证明失败。匹配到的行仍可用作错误详情；分类过程不会重写 stderr。

```ts type-equiv
/**
 * Evidence that identifies a sandbox runner failing before it executes the
 * wrapped command. A consumer first applies {@link allowedExitCodes} when
 * present, removes {@link informationalLines} by case-insensitive exact line
 * equality, then matches {@link fatalSignatures} case-insensitively within
 * each remaining stderr line. Exit status alone never proves runner failure.
 */
interface RunnerFailureRule {
  /** Nonzero process exit codes on which this rule may match; omitted permits any nonzero exit. */
  allowedExitCodes?: readonly number[]
  /** Non-empty substrings identifying a fatal runner diagnostic on one stderr line. */
  fatalSignatures: readonly string[]
  /** Benign stderr lines excluded by exact full-line equality before fatal matching. */
  informationalLines?: readonly string[]
}
```

`ConfinedArgv` 是消费方实际 spawn 的内容。除了替换后的 argv，它还携带后端的强制执行事实和两种正交的 stderr 分类器。`denialSignatures` 用于识别沙箱正常工作时受限命令被阻止的情况。`runnerFailureRules` 用于识别沙箱 runner 在执行命令之前拒绝或失败的情况；消费方应先检查后者，将其作为沙箱基础设施故障上报，而非普通任务失败。

```ts type-equiv
/**
 * A {@link SandboxProvider.confine} result: the argv to spawn in place of
 * the caller's own, plus the enforcement completeness the selected backend
 * achieves for it.
 */
interface ConfinedArgv {
  /** The wrapped argv (runner, profile, separator, then the caller's argv). */
  argv: string[]
  /** How completely the selected backend enforces the policy's file effects. */
  enforcement: SandboxEnforcement
  /**
   * The selected backend's denial DIALECT: the case-insensitive stderr
   * substrings a file effect denied by THIS backend produces (EROFS text
   * under bwrap's read-only binds, EACCES under Landlock, EPERM under
   * Seatbelt). A consumer that infers denials from a failed run's stderr
   * matches against exactly these rather than a cross-backend union — the
   * union claims denials a given backend never produces.
   */
  denialSignatures: readonly string[]
  /**
   * Structured runner-failure evidence rules. Consumers require a matching
   * fatal stderr line (after informational exclusions) and any rule-specific
   * exit-code gate before checking denial signatures: runner failure means the
   * command never ran, while denial means confinement worked and blocked it.
   */
  runnerFailureRules: readonly RunnerFailureRule[]
}
```

[本地提供方](../../packages/sandbox/sandbox-local/README.zh.md)拥有运维配置，并将其 runner 方言映射到这些规则。[沙箱化 bash 消费方](../../packages/shell/bash-sandbox/README.zh.md)拥有 spawn 与结果归因。

## 提供方与 fail-closed 错误

`await ctx.sandbox.confine(argv, policy, signal)` 在执行环境中解析策略路径并返回 `ConfinedArgv`，没有可用后端时以 `SandboxUnavailableError`（错误码 `SANDBOX_UNAVAILABLE`）拒绝，提供方无法为该模式准备主机状态时以 `SandboxPreparationError`（`SANDBOX_PREPARATION_FAILED`、`SANDBOX_INVALID_TEMP_ROOT`）拒绝。可选信号可在启动前取消解析。消费方也可以在 spawn 或观察所返回的 argv 时对失败进行分类；该归因属于消费方约定。对于受限策略，静默的无隔离透传永远不合法。

提供方选择、探测、缓存和后端特定的强制执行报告归[本地提供方](../../packages/sandbox/sandbox-local/README.zh.md)所有。

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.zh.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxmysqlaudit--mysqlauditservice"></a>

### `ctx.mysqlAudit` — `MysqlAuditService`

Fixed audits and explicit test writes over verified TLS, with endpoint admission and revocation.

```ts cordis-catalog
/**
 * List owner-configured bindings available for catalogue audits.
 * @returns Binding names without endpoint or credential data.
 */
names(): string[]

/** List configured databases for rule drafts without opening a connection.
 * @returns Detached endpoint selectors without credentials or connection options.
 */
bindingTargets(): TargetBinding[]

/**
 * List bindings configured for structured test writes.
 * @returns Names of bindings with at least one writable test table.
 */
testWriteNames(): string[]

/**
 * Audit one bound database using executor-owned catalogue statements.
 * @param name - Configured binding name.
 * @param signal - Request cancellation.
 * @returns Verified identity and bounded table metadata.
 */
inspect(name: string, signal: AbortSignal): Promise<MysqlAudit>

/**
 * Apply one structured mutation after test target, grant and table checks.
 * @param name - Configured test binding.
 * @param input - JSON mutation with values and an equality filter for update or delete.
 * @param signal - Request cancellation.
 * @returns Result after MySQL confirms the commit.
 */
async writeTest(name: string, input: unknown, signal: AbortSignal): Promise<MysqlWriteResult>
```

Types: [MysqlAudit](../../packages/guard/target-protection/README.zh.md) · [MysqlWriteResult](../../packages/guard/target-protection/README.zh.md) · [TargetBinding](../../packages/guard/target-protection/README.zh.md)

Source: [`packages/guard/target-protection/src/mysql.ts`](../../packages/guard/target-protection/src/mysql.ts)

<a id="ctxpostgresaudit--postgresauditservice"></a>

### `ctx.postgresAudit` — `PostgresAuditService`

Optional database provider with fixed SQL, mandatory TLS, name verification and revocation.

```ts cordis-catalog
/**
 * Return owner binding names.
 * @returns Names without endpoint or credential details.
 */
names(): string[]

/** List configured databases for rule drafts without opening a connection.
 * @returns Detached endpoint selectors without credentials or connection options.
 */
bindingTargets(): TargetBinding[]

/**
 * List configured test bindings for tool registration. Target rules are checked at dispatch.
 * @returns Names whose owners opted into test SQL.
 */
testSqlNames(): string[]

/**
 * List configured shared test bindings for tool registration.
 * @returns Names whose owners enabled structured writes for specific test tables.
 */
sharedWriteNames(): string[]

/**
 * Inspect the selected database using only fixed built-in catalogue queries.
 * @param name - Owner-configured binding name, never a connection string.
 * @param signal - Caller cancellation and deadline.
 * @returns Verified identity, table metadata and selected security settings; no arbitrary SQL is accepted.
 */
inspect(name: string, signal: AbortSignal): Promise<PostgresAudit>

/**
 * Execute and commit one statement against an owner-isolated test database.
 * @param name - Configured test binding.
 * @param sql - One statement, with optional $1-style placeholders.
 * @param parameters - JSON values passed separately to the PostgreSQL driver.
 * @param signal - Cancellation and deadline.
 * @returns A result after PostgreSQL confirms the commit. A lost commit acknowledgement is reported separately.
 */
async executeTestSql(name: string, sql: string, parameters: unknown, signal: AbortSignal): Promise<PostgresTestResult>

/**
 * Apply one bounded mutation to an explicitly allowed table in an exact test database.
 * @param name - Configured PostgreSQL binding name.
 * @param input - Schema and structured mutation from the tool request.
 * @param signal - Caller cancellation and deadline.
 * @returns Affected rows after PostgreSQL acknowledges the commit.
 */
async writeSharedTest(name: string, input: unknown, signal: AbortSignal): Promise<PostgresWriteResult>
```

Types: [PostgresAudit](../../packages/guard/target-protection/README.zh.md) · [PostgresTestResult](../../packages/guard/target-protection/README.zh.md) · [PostgresWriteResult](../../packages/guard/target-protection/README.zh.md) · [TargetBinding](../../packages/guard/target-protection/README.zh.md)

Source: [`packages/guard/target-protection/src/postgres.ts`](../../packages/guard/target-protection/src/postgres.ts)

<a id="ctxsandbox--sandboxprovider-abstract-seam"></a>

### `ctx.sandbox` — `SandboxProvider` (abstract seam)

Abstract process-sandbox service. confine must return enforcing argv or fail closed at wrap or runner-execution time; silent unconfined passthrough is forbidden. Functional probes arbitrate multi-runner chains and may be skipped for a sole candidate, whose own refusal remains the fail-closed end.

```ts cordis-catalog
/**
 * Wrap `argv` so it executes confined under `policy` on this host; the
 * caller spawns the returned argv in place of its own.
 * @param argv - the exact argv the caller is about to spawn (program plus
 *   arguments), NOT a shell string — a shell-shaped consumer passes
 *   `['bash', '-c', command]`.
 * @param policy - the file-effect policy this execution runs under,
 *   carried per call (see {@link SandboxPolicy}).
 * @param signal - cancellation while the provider resolves the policy and runner.
 * @returns the argv to spawn instead, plus the enforcement completeness
 *   the selected backend achieves for it.
 */
abstract confine(argv: readonly string[], policy: SandboxPolicy, signal?: AbortSignal): Promise<ConfinedArgv>
```

Source: [`packages/sandbox/sandbox/src/index.ts`](../../packages/sandbox/sandbox/src/index.ts)

<a id="ctxsandboxpolicy--sandboxpolicyservice"></a>

### `ctx.sandboxPolicy` — `SandboxPolicyService`

The sandbox-policy service (`ctx.sandboxPolicy`). Owns the deployment default mode, fallback workspace root, session-scoped directory grants, and request-time policy section. Tool layers call resolve for each execution so a session's mode and current workspace root travel together to every enforcing capability.

```ts cordis-catalog
/**
 * Resolve the complete policy for one capability call. An approved explicit
 * mode outranks the session's last `sandbox/mode` event, which outranks the
 * deployment default. A session's working directory is its workspace-write
 * boundary, so a Host move of the Session moves the boundary; the configured
 * root is the fallback for agentless calls and, without the working-directory
 * service, sessions without a header directory. Configured extra roots and
 * this Session's active registrations are snapshotted together; existing
 * operations and processes keep their policy.
 * @param request - optional session and approved mode override.
 * @returns the fully resolved per-call mode and absolute workspace root.
 * @throws `SandboxInvalidRootError` (`SANDBOX_INVALID_ROOT`) when the session's directory is
 *   relative or contains a NUL byte.
 */
resolve(request: SandboxPolicyRequest = {}): SandboxExecutionPolicy

/**
 * Permit writes under one directory in this Session's future workspace-write
 * operations. The calling context owns the effect; disposal removes only this
 * registration. Other grants to the directory remain effective. Existing
 * operations and persistent processes retain their resolved permissions.
 * Grants are runtime-only and must be registered again after resume or fork.
 * On Windows, only harness file tools honor extra grants; process permissions stay unchanged.
 * @param session - exact live Session receiving the grant; other Sessions and agentless calls are unaffected.
 * @param directory - absolute execution-world path; execution rejects missing, non-directory, or symlinked paths.
 * @returns the exact Cordis effect disposer for this registration.
 * @throws when the directory is relative or contains a NUL byte.
 */
registerWritableRoot(session: Session, directory: string): () => void

/**
 * Read the session override without applying the deployment default.
 * @param session - session whose log supplies the override.
 * @returns the last logged mode, or `undefined` without one.
 */
overrideOf(session: Session): SandboxMode | undefined
```

Types: [Session](session.zh.md)

Source: [`packages/sandbox/sandbox-policy/src/index.ts`](../../packages/sandbox/sandbox-policy/src/index.ts)

<a id="ctxsecurityprotection--securityprotectionprovider"></a>

### `ctx.securityProtection` — `SecurityProtectionProvider`

Optional protection backend a deployment may compose.

Without a configured provider, the acknowledgement reports protection as unavailable. A provider must emit `security-protection/changed` after a status change.

```ts cordis-catalog
/**
 * Read backend-enforced protection availability.
 * @returns Current runtime status; a thrown read is reported as unavailable.
 */
read(): SecurityProtectionStatus
```

Types: [SecurityProtectionStatus](../../packages/preset/agent-preset-registry/README.zh.md)

Source: [`packages/preset/agent-preset-registry/src/types.ts`](../../packages/preset/agent-preset-registry/src/types.ts)

<a id="ctxtargetcountrydata--targetcountrydata"></a>

### `ctx.targetCountryData` — `TargetCountryData`

Country data is independent of the durable target-rule owner and never supplies a permissive fallback.

```ts cordis-catalog
/**
 * Report whether the Host can check for a managed DB-IP update.
 * @returns Whether this active provider has an owner-managed DB-IP cache.
 */
canUpdate(): boolean

/**
 * Acquire a newer official dataset and atomically replace the managed cache after validation.
 * @param caller - Owner request cancellation.
 * @returns Status of the currently accepted database, including when it is already current.
 */
async update(caller: AbortSignal): Promise<CountryDatabaseStatus>

/**
 * Read current freshness and attribution for management and audit.
 * @returns The actual local source status; a disposed provider throws.
 */
status(): CountryDatabaseStatus

/**
 * Identify the local source that guarded file executors must preserve.
 * @returns The configured or bundled source and, when present, the managed cache directory.
 */
sourcePaths(): readonly string[]

/**
 * Classify actual pinned addresses without a remote geolocation request.
 * @param addresses - Every address the transport may connect to.
 * @returns CN, outside or unknown; disposal and expired data return unknown.
 */
mainland(addresses: readonly string[]): 'yes' | 'no' | 'unknown'
```

Types: [CountryDatabaseStatus](../../packages/guard/target-protection/README.zh.md)

Source: [`packages/guard/target-protection/src/country-provider.ts`](../../packages/guard/target-protection/src/country-provider.ts)

<a id="ctxtargetprotection--targetprotection"></a>

### `ctx.targetProtection` — `TargetProtection`

Root owner; the HTTP consumer requires this service and cannot fall back after its removal.

```ts cordis-catalog
/**
 * Retain one verified SSH connection in the owner's coverage summary.
 * @param pathRules - Whether the helper accepted remote path protection.
 * @param target - Verified endpoint for owner rule import, without credentials.
 * @returns Idempotent removal, owned by the connection and called when it stops accepting requests.
 */
registerSshCoverage(pathRules: boolean, target?: { hostname: string; port: number }): () => void

/**
 * Read verified SSH coverage retained by this policy owner.
 * @returns Connection counts, including the subset with remote path rules.
 */
sshCoverage(): TargetSshCoverage

/** List active verified SSH endpoints for rule drafts.
 * @returns One detached selector per distinct hostname and port.
 */
sshTargets(): TargetBinding[]

/**
 * Read a live initiating Agent for Host callbacks, including Worker message handlers.
 * Explicit audit scopes can suppress inherited identity but cannot establish an Agent.
 * @returns The exact registered Agent, or undefined for Host and audit-only calls.
 * @throws When the inherited Agent or its Session has been withdrawn or replaced.
 */
currentExecutionAgent(): Agent | undefined

/**
 * Capture the current audit Session before work enters a background preparation queue.
 * @returns Its ID, or null when audit recording or conversation attribution is absent.
 */
currentAuditSessionId(): SessionId | null

/**
 * Bind trusted listener ownership for admission logging, without granting target access.
 * An enabled audit refuses a missing or replaced Session before running the operation.
 * @param sessionId - Owner-established Session identity; undefined clears inherited attribution for Host checks.
 * @returns A request runner retaining the exact Session and checking its membership on each invocation.
 */
bindAuditSession(sessionId: SessionId | undefined): TargetAuditExecution

/**
 * Read audit write availability without loading stored decisions.
 * @returns Off for unconfigured auditing, or the current writer state.
 */
auditWriteState(): TargetAuditHistory['state']

/**
 * Read the local protection admission log without exposing raw targets or the fingerprint key.
 * @returns The audit state and up to 100 newest accepted records.
 * @throws When the stored records cannot be read or validated.
 */
auditHistory(): TargetAuditHistory

/**
 * Record a guarded remote file request after its validated result or refusal, retaining its exact audit owner through cleanup.
 * Connection admission must still succeed and persist before I/O; resource IDs must come from verified helper matches.
 * @param identity - Executor-selected SSH destination and requested file identities; only their keyed fingerprint is stored.
 * @param effect - Effect selected by the structured protocol method.
 * @param signal - Request cancellation.
 * @param execute - Guarded executor observing the supplied lifetime and reporting resources matched by its verified helper.
 * @returns The validated result; executor failures retain their original identity and never imply rollback.
 * @throws TARGET_AUDIT_UNCONFIRMED if the executor returned but its final audit acknowledgement failed; verify files before retrying.
 */
auditRemoteFile<T>(identity: readonly (string | number | undefined)[], effect: 'observe' | 'mutate', signal: AbortSignal, execute: (signal: AbortSignal, reportMatches: (ids: readonly TargetRuleId[]) => void) => Promise<T>): Promise<T>

/**
 * Admit only executions whose effects are bounded by a structured adapter. Arbitrary code cannot establish a target set.
 * @returns Denial while any production or mainland rule is active; otherwise permission.
 * @throws When initialization, durable settings or the service lifetime is unavailable.
 */
checkUnconfined(): TargetDecision

/**
 * Check a host-local operation against current path rules and protected owner files.
 * @param path - Absolute path supplied by the local executing provider.
 * @param operation - Actual operation implemented by that provider.
 * @param signal - Operation lifetime, including policy-change cancellation.
 * @returns The checked canonical path, current revision and decision; unavailable identity rejects.
 */
checkLocalFile(path: string, operation: LocalTargetOperation, signal: AbortSignal): Promise<LocalFileAdmission>

/**
 * Recheck an already-admitted local operation while its stream continues. The opening decision remains the
 * stream's single admission record; a later refusal is recorded and returned, and a closed conversation or a
 * failed audit writer stops the operation.
 * @param path - Absolute path the opening admission returned.
 * @param operation - The admitted operation.
 * @param signal - Stream lifetime, including policy-change cancellation.
 * @returns The current revision and decision for the same file.
 * @throws When the service lifetime ended, the conversation closed or the audit writer failed.
 */
async continueLocalFile(path: string, operation: LocalTargetOperation, signal: AbortSignal): Promise<LocalFileAdmission>

/**
 * Read current committed settings; shutdown never supplies empty defaults.
 * @returns The latest durable revision and rule values.
 */
async snapshot(): Promise<TargetSnapshot>

/**
 * Read the active registry for synchronous runtime status consumers.
 * @returns The committed preferences and revision; unavailable before readiness or after withdrawal.
 */
currentSnapshot(): TargetSnapshot

/**
 * Read the file restrictions a native executor must expand before launch.
 * @returns One committed rule revision and immutable owner/production paths, without runtime grants.
 */
async nativeFileConstraints(): Promise<NativeFileConstraints>

/**
 * Save owner-selected preferences after a revision check.
 * @param preferences - Complete normalized rules.
 * @param expectedRevision - The caller's previously read revision.
 * @param signal - Optional cancellation checked before any durable commit.
 * @returns Committed successor settings.
 */
async configure(preferences: TargetPreferences, expectedRevision: number, signal?: AbortSignal): Promise<TargetSnapshot>

/**
 * Capture cancellation for one operation using the current policy and country-data generation.
 * @returns A signal aborted on local configuration change, country-source replacement or shutdown.
 */
executionSignal(): AbortSignal

/**
 * Retain rule resources for an executing adapter until its native I/O and cleanup have settled.
 * @returns An idempotent release function; obtain it before starting I/O and release it in finally.
 * @throws When protection is closing and cannot admit another operation.
 */
retainExecution(): () => void

/**
 * Retain the checked revision and prevent policy writers during a final executor commit.
 * @param revision - Revision returned by completed target checks.
 * @returns Idempotent release, required after native execution and cleanup settle.
 */
retainSnapshot(revision: number): () => void

/**
 * Retain a native command's immutable policy until its entire process range and transport have closed.
 * @param revision - Revision used to construct the command's native policy.
 * @param stop - Idempotent cancellation; rejection without a physical-closure acknowledgement disables new admission.
 * @returns Idempotent release. Call only after physical shutdown is confirmed, including startup failure cleanup.
 */
retainNativeExecution(revision: number, stop: () => Promise<void>): () => void

/**
 * Check the actual HTTP destination. Ordinary GET is treated as an unverified effect.
 * @param destination - Authority and pinned-address facts from the HTTP transport.
 * @param signal - Request cancellation and deadline.
 * @param resolution - Name evidence produced by the actual address-pinning resolver, when available.
 * @returns Stable rule decision; unavailable stores reject rather than granting permission.
 */
checkHttp(destination: HttpFetchDestination, signal: AbortSignal, resolution?: TargetHttpResolution): Promise<TargetDecision>

/**
 * Resolve names and addresses together, retaining the shared public-address and NAT64 protections.
 * @param hostname - URL hostname to resolve.
 * @param signal - Request cancellation and deadline.
 * @returns Bound DNS evidence and the exact validated address set for connection pinning.
 */
resolveHttpTarget(hostname: string, signal: AbortSignal): Promise<TargetHttpResolution>

/**
 * Resolve an owner-configured endpoint in the current client's network, without relaxing anonymous HTTP SSRF checks.
 * @param hostname - Explicit deployment target; never an arbitrary fetch URL.
 * @param signal - Connection cancellation and deadline.
 * @returns Names and literal addresses that the connection consumer must authorize and pin.
 */
resolveConnectionTarget(hostname: string, signal: AbortSignal): Promise<TargetConnectionResolution>

/**
 * Check a pinned connection or an operation on its authenticated peer.
 * @param hostname - Original configured host.
 * @param port - Known service port; omission requires decisions without a verified port scope.
 * @param resolution - Actual pinned address evidence; omission performs only pre-resolution checks.
 * @param scope - Whether effects stay on one port, use a native database protocol, or may access the peer filesystem.
 * @param effect - Effect guaranteed by the protocol executor, not supplied by the model.
 * @param signal - Operation cancellation and deadline.
 * @param database - Executor-selected protocol database, verified before application queries; omission leaves database scope unknown.
 * @param foldDatabaseCase - Treat database names that differ only in case as possible aliases.
 * @param databaseResources - Associations for database scope; path-only production resources without a known endpoint remain unverified.
 * @returns A current rule decision; unavailable identity and registry failures never authorize fallback.
 * @throws TARGET_IDENTITY_UNVERIFIED when an associated resource is missing or is a domain resource.
 */
checkConnection( hostname: string, port: number | undefined, resolution: TargetConnectionResolution | undefined, scope: 'endpoint' | 'filesystem' | 'database', effect: TargetEffect, signal: AbortSignal, database?: string, foldDatabaseCase: boolean = false, databaseResources?: readonly DatabaseResourceBinding[], ): Promise<TargetDecision>

/**
 * Bind central path resources to one verified SSH executor without changing ordinary connection admission.
 * @param binding - Destination and mapped resource IDs selected by the owner; retain its revision before calling.
 * @returns A prepared policy. Call activate only after the digest-verified helper acknowledges its exact path rules.
 * @throws When a resource is not an active production path, the revision changed or an owner is unavailable.
 */
bindRemoteFilesystem(binding: RemoteFilesystemBinding): RemoteFilesystemPolicy
```

Types: [Agent](core.zh.md) · [DatabaseResourceBinding](../../packages/guard/target-protection/README.zh.md) · [HttpFetchDestination](../../packages/web/web-fetch-http/README.zh.md) · [LocalFileAdmission](../../packages/guard/target-protection/README.zh.md) · [LocalTargetOperation](../../packages/guard/target-protection/README.zh.md) · [NativeFileConstraints](../../packages/guard/target-protection/README.zh.md) · [RemoteFilesystemBinding](../../packages/guard/target-protection/README.zh.md) · [RemoteFilesystemPolicy](../../packages/guard/target-protection/README.zh.md) · [SessionId](core.zh.md) · [TargetAuditExecution](../../packages/guard/target-protection/README.zh.md) · [TargetAuditHistory](../../packages/guard/target-protection/README.zh.md) · [TargetBinding](../../packages/guard/target-protection/README.zh.md) · [TargetConnectionResolution](../../packages/guard/target-protection/README.zh.md) · [TargetDecision](../../packages/guard/target-protection/README.zh.md) · [TargetEffect](../../packages/guard/target-protection/README.zh.md) · [TargetHttpResolution](../../packages/guard/target-protection/README.zh.md) · [TargetPreferences](../../packages/guard/target-protection/README.zh.md) · [TargetRuleId](../../packages/guard/target-protection/README.zh.md) · [TargetSnapshot](../../packages/guard/target-protection/README.zh.md) · [TargetSshCoverage](../../packages/guard/target-protection/README.zh.md)

Source: [`packages/guard/target-protection/src/index.ts`](../../packages/guard/target-protection/src/index.ts)

<a id="security-protection-events"></a>

### `security-protection/*` events

<a id="security-protectionchanged--emit"></a>

#### `security-protection/changed` — emit

The protection provider's runtime status or revision changed.

```ts cordis-catalog
/**
 * The protection provider's runtime status or revision changed.
 * @mode emit
 */
'security-protection/changed'(): void
```

Source: [`packages/preset/agent-preset-registry/src/types.ts`](../../packages/preset/agent-preset-registry/src/types.ts)

<a id="target-country-events"></a>

### `target-country/*` events

<a id="target-countrychanged--emit"></a>

#### `target-country/changed` — emit

Invalidate operations using a country-data generation when it activates or is withdrawn.

```ts cordis-catalog
/**
 * Invalidate operations using a country-data generation when it activates or is withdrawn.
 * @mode emit
 */
'target-country/changed'(): void
```

Source: [`packages/guard/target-protection/src/country-provider.ts`](../../packages/guard/target-protection/src/country-provider.ts)

<a id="target-protection-events"></a>

### `target-protection/*` events

<a id="target-protectionchanged--emit"></a>

#### `target-protection/changed` — emit

Notify status consumers after a rule revision is committed.

```ts cordis-catalog
/**
 * Notify status consumers after a rule revision is committed.
 * @mode emit
 */
'target-protection/changed'(): void
```

Source: [`packages/guard/target-protection/src/index.ts`](../../packages/guard/target-protection/src/index.ts)

<a id="target-protectionexecution-changed--emit"></a>

#### `target-protection/execution-changed` — emit

Notify owner settings when execution coverage or audit write availability changes.

```ts cordis-catalog
/**
 * Notify owner settings when execution coverage or audit write availability changes.
 * @mode emit
 */
'target-protection/execution-changed'(): void
```

Source: [`packages/guard/target-protection/src/types.ts`](../../packages/guard/target-protection/src/types.ts)

<a id="target-protectionstatus-changed--emit"></a>

#### `target-protection/status-changed` — emit

Invalidate a previously read owner settings snapshot without sending its contents.

```ts cordis-catalog
/**
 * Invalidate a previously read owner settings snapshot without sending its contents.
 * @mode emit
 */
'target-protection/status-changed'(): void
```

Source: [`packages/guard/target-protection/src/types.ts`](../../packages/guard/target-protection/src/types.ts)
<!-- END GENERATED cordis-surface -->
