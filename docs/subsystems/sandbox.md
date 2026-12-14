# Process Sandbox

English | [中文](sandbox.zh.md)

The process-sandbox seam of [dsh-sandbox](../../packages/sandbox/sandbox) wraps a same-world subprocess argv in a file-effect policy without coupling consumers to a platform runner. [dsh-sandbox-local](../../packages/sandbox/sandbox-local) supplies Linux bwrap/Landlock, macOS Seatbelt, and the Windows ACL restricted-token backend; [dsh-bash-sandbox](../../packages/shell/bash-sandbox) and [dsh-pwsh-sandbox](../../packages/shell/pwsh-sandbox) consume it. [dsh-sandbox-ssh](../../packages/ssh/sandbox-ssh/README.md) applies the same policy through a remote backend paired with the SSH filesystem and subprocess providers.

Source: [`packages/sandbox/sandbox/src/index.ts`](../../packages/sandbox/sandbox/src/index.ts)

## Modes and enforcement

`SandboxMode` governs filesystem effects only. `read-only` asks the backend to deny writes — the POSIX runners additionally grant the `/dev/null` sink their shells require, while the Windows ACL runner grants no explicit writable root and reports partial enforcement for its ambient ACL gaps; `workspace-write` permits writes under the workspace root, extra directories where supported, and the backend's promised temp area; `danger-full-access` bypasses confinement. Windows subprocesses ignore extra directory grants; the harness file tools enforce them independently. Network and process visibility are outside this vocabulary.

```ts type-equiv
/**
 * File-effect policy for confined processes. `read-only` permits only required
 * sinks such as `/dev/null`; `workspace-write` also permits the workspace,
 * explicit extra roots where supported, and backend-defined temp areas; `danger-full-access` bypasses confinement. Network
 * and process visibility are outside this vocabulary.
 */
type SandboxMode = 'read-only' | 'workspace-write' | 'danger-full-access'
```

Only the first two modes can be sent to a provider. A `danger-full-access` consumer spawns its original argv and does not call `ctx.sandbox`.

```ts type-equiv
/** A confining (non-`danger-full-access`) mode — the modes a {@link SandboxPolicy} can carry. */
type ConfinedSandboxMode = Exclude<SandboxMode, 'danger-full-access'>
```

Enforcement is a reported fact. `full` means the backend governs every file effect promised by the mode; `partial` means an active backend or older kernel ABI governs only a subset, so consumers that require the absolute promise must reject or surface that distinction. Older Landlock ABIs and the Windows ACL runner's hard-link, unconfined-read, and AppContainer-ACL boundaries are current partial cases.

```ts type-equiv
/**
 * Enforcement completeness for this host. `partial` means an active backend or
 * older kernel ABI cannot govern every promised file effect; callers requiring
 * an absolute boundary must not treat it as `full`.
 */
type SandboxEnforcement = 'full' | 'partial'
```

## Per-call policy

The complete execution policy is resolved and carried per capability call. It includes `danger-full-access` so a consumer can resolve policy once before deciding whether to bypass confinement. Normal tool calls derive `workspaceRoot` from the calling Session's current working directory; deployment configuration supplies the agentless fallback and shared additional write grants. Live Session registrations add effect-scoped directories to subsequent resolutions. The resolver preserves absolute execution-world spelling. Enforcing providers canonicalize the root where the files exist, so a cwd containing `symlink/..` identifies the directory where the paired subprocess provider actually runs.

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

`ctx.sandboxPolicy.resolve()` accepts the active session and, for an approved retry, an explicit mode. The service owns precedence and root fallback so bash and fs do not repeat it.

```ts type-equiv
/** Inputs that select the sandbox policy for one capability call. */
interface SandboxPolicyRequest {
  /** Calling Session whose current workspace root supplies the boundary. */
  session?: Session
  /** Explicit approved mode override, which outranks session policy. */
  mode?: SandboxMode
}
```

Only a confined execution reaches `ctx.sandbox`; its provider policy narrows the mode while retaining the same root. This permits concurrent sessions, consumers, and one-shot escalated retries to ask the same provider for different boundaries without mutating provider state.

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

## Wrapped argv and classification dialects

`RunnerFailureRule` combines evidence that a runner failed before executing the command. A consumer requires a nonzero exit, the optional allowed-exit-code gate, and a case-insensitive fatal signature within one remaining stderr line. Case-insensitive exact full-line informational exclusions are removed first, so a benign runner notice cannot prove failure by itself. The matched line remains available as error detail; classification does not rewrite stderr.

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

`ConfinedArgv` is what the consumer spawns. Besides the replacement argv, it carries the backend's enforcement fact and two orthogonal stderr classifiers. `denialSignatures` identify the confined command being blocked while the sandbox works correctly. `runnerFailureRules` identify the sandbox runner refusing or failing before it executes the command; consumers check these first and surface a sandbox infrastructure failure, never an ordinary task failure.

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

The [local provider](../../packages/sandbox/sandbox-local/README.md) owns operator configuration and maps its runner dialect into these rules. The [sandboxed bash consumer](../../packages/shell/bash-sandbox/README.md) owns spawn and result attribution.

## Provider and fail-closed errors

`await ctx.sandbox.confine(argv, policy, signal)` resolves policy paths and returns a `ConfinedArgv` from the execution world, or rejects with `SandboxUnavailableError` and code `SANDBOX_UNAVAILABLE` when no usable backend exists, or with `SandboxPreparationError` (`SANDBOX_PREPARATION_FAILED`, `SANDBOX_INVALID_TEMP_ROOT`) when the provider cannot prepare host state for the mode. The optional signal cancels resolution before launch. Consumers may also classify a failure while spawning or observing the returned argv; that attribution belongs to the consumer contract. Silent unconfined passthrough is never legal for a confined policy.

Provider selection, probing, caching, and backend-specific enforcement reports belong to the [local provider](../../packages/sandbox/sandbox-local/README.md).

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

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

Types: [MysqlAudit](../../packages/guard/target-protection/README.md) · [MysqlWriteResult](../../packages/guard/target-protection/README.md) · [TargetBinding](../../packages/guard/target-protection/README.md)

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

Types: [PostgresAudit](../../packages/guard/target-protection/README.md) · [PostgresTestResult](../../packages/guard/target-protection/README.md) · [PostgresWriteResult](../../packages/guard/target-protection/README.md) · [TargetBinding](../../packages/guard/target-protection/README.md)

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

Types: [Session](session.md)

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

Types: [SecurityProtectionStatus](../../packages/preset/agent-preset-registry/README.md)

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

Types: [CountryDatabaseStatus](../../packages/guard/target-protection/README.md)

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

Types: [Agent](core.md) · [DatabaseResourceBinding](../../packages/guard/target-protection/README.md) · [HttpFetchDestination](../../packages/web/web-fetch-http/README.md) · [LocalFileAdmission](../../packages/guard/target-protection/README.md) · [LocalTargetOperation](../../packages/guard/target-protection/README.md) · [NativeFileConstraints](../../packages/guard/target-protection/README.md) · [RemoteFilesystemBinding](../../packages/guard/target-protection/README.md) · [RemoteFilesystemPolicy](../../packages/guard/target-protection/README.md) · [SessionId](core.md) · [TargetAuditExecution](../../packages/guard/target-protection/README.md) · [TargetAuditHistory](../../packages/guard/target-protection/README.md) · [TargetBinding](../../packages/guard/target-protection/README.md) · [TargetConnectionResolution](../../packages/guard/target-protection/README.md) · [TargetDecision](../../packages/guard/target-protection/README.md) · [TargetEffect](../../packages/guard/target-protection/README.md) · [TargetHttpResolution](../../packages/guard/target-protection/README.md) · [TargetPreferences](../../packages/guard/target-protection/README.md) · [TargetRuleId](../../packages/guard/target-protection/README.md) · [TargetSnapshot](../../packages/guard/target-protection/README.md) · [TargetSshCoverage](../../packages/guard/target-protection/README.md)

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
