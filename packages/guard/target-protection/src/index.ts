/** Durable target rules and network admission; no model assessment grants permission. @module */
import { Context, Service } from '@deepseek-ai/cordis'
import schema from '@deepseek-ai/schemastery'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-tools'
import type { ProxyExecutionScope } from '@deepseek-ai/dsh-security-proxy-local'
import { AsyncLocalStorage } from 'node:async_hooks'
import { isIP } from 'node:net'
import { resolve } from 'node:path'
import { deadline, TimeoutReason } from '@deepseek-ai/dsh-timeout'
import { resolvePublicAddresses, resolveConnectionAddresses } from '@deepseek-ai/dsh-web-fetch-http'
import type { HttpFetchDestination, PublicAddress, ResolvedSocketAddress } from '@deepseek-ai/dsh-web-fetch-http'
import { canonicalTargetHost, TargetRules, expandTargetRules, parseTargetPreferences } from './rules.ts'
import { TargetStore } from './store.ts'
import { TargetProtectionError, TargetAuditError } from './errors.ts'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import type {} from './country-provider.ts'
import { resolveTargetDns, systemHostsFile, type TargetDnsResolution } from './dns-resolution.ts'
import { parseDnsServer } from './dns-transport.ts'
import { canonicalLocalPath, resolveLocalPathIdentity, localPathContains, localIdentityPaths, localDatabaseCompanionPaths } from './file-identity.ts'
import { decideLocalTarget, type LocalTargetOperation } from './file-rules.ts'
import type { NetworkTarget, TargetDecision, TargetDenialCode, TargetEffect, TargetPreferences, TargetSnapshot, TargetSshCoverage, TargetBinding, TargetRuleId } from './types.ts'
import { projectDatabaseResources, type DatabaseResourceBinding } from './database-resources.ts'
import { TARGET_REFUSAL_REASONS } from './network-decision.ts'
import type { NativeFileConstraints } from './native-file-policy.ts'
import { TargetAuditStore, type AuditSubject, type TargetAuditHistory, type TargetAuditRecord } from './audit.ts'

export type * from './types.ts'
export type { DatabaseResourceBinding } from './database-resources.ts'
export { TargetProtectionError, TargetAuditError } from './errors.ts'
export { canonicalTargetHost, parseTargetPreferences, TargetRules, expandTargetRules } from './rules.ts'
export { TargetStore } from './store.ts'

/** Deployment-owned store and bounded resolution. */
export interface Config {
  /** Registry file belonging only to target protection. */
  path: string
  /** Separate local audit store; empty disables admission recording. */
  auditPath?: string
  /** Maximum retained decisions in the audit store. */
  auditLimit?: number
  /** SQLite lock wait in milliseconds, default 1000. */
  busyTimeoutMs?: number
  /** Deadline for one address-aware check, default 5000 milliseconds. */
  checkTimeoutMs?: number
  /** Maximum rechecks after a concurrent settings change, default 3. */
  maxRechecks?: number
  /** Empty follows the OS-configured DNS servers; explicit entries are literal IP[:port] endpoints. */
  dnsServers?: string[]
  /** Hosts file used before DNS; empty disables it, omission uses the system file. */
  hostsFile?: string
  /** Per-server DNS exchange timeout in milliseconds, default 1500. */
  dnsQueryTimeoutMs?: number
  /** Maximum accepted CNAME depth, default 8. */
  dnsMaxCnameDepth?: number
  /** Maximum names or addresses retained from a resolution, default 256. */
  dnsMaxRecords?: number
  /** Hosts-file byte bound, default 1 MiB. */
  hostsMaxBytes?: number
  /** Additional owner-only configuration and credential files; all Agent access is refused. */
  ownerPaths?: string[]
  /** Additional local data sources that Agents may read but must not change. */
  readOnlyPaths?: string[]
}
type ResolvedConfig = Required<Config>

interface ConnectionResources {
  readonly files?: { readonly revision: number; readonly ids: ReadonlySet<TargetRuleId> }
  readonly databases?: readonly DatabaseResourceBinding[]
}

/** Name evidence and policy-validated addresses from the same resolution. */
export interface TargetHttpResolution extends Omit<TargetDnsResolution, 'addresses'> {
  addresses: readonly PublicAddress[]
}

/** Connection-owner DNS evidence, including private addresses and discovered translation aliases. */
export interface TargetConnectionResolution extends Omit<TargetDnsResolution, 'addresses'> {
  addresses: readonly ResolvedSocketAddress[]
  /** Names already attested for these addresses by the executor, for a transport that carries no application name. */
  attestedNames?: readonly string[]
}

/** Fixed SSH destination and the rule revision installed by its trusted file executor. */
export interface RemoteFilesystemBinding {
  /** Revision retained until the verified helper and its I/O close. */
  readonly revision: number
  /** Active production path resources represented by the remote helper's rules. */
  readonly ruleIds: readonly TargetRuleId[]
  /** Original configured SSH hostname. */
  readonly hostname: string
  /** Actual SSH service port. */
  readonly port: number
  /** Exact DNS and literal-peer evidence selected for this connection. */
  readonly resolution: TargetConnectionResolution
  /** Owning SSH lifetime; withdrawal invalidates this binding. */
  readonly signal: AbortSignal
}

/** Host-only admission for one helper; activating requires its acknowledged rule installation. */
export interface RemoteFilesystemPolicy {
  /** Mark the authenticated helper's requested path rules as installed. */
  activate(): void
  /** @param signal - Fixed-helper startup cancellation. @returns Current destination admission before model operations exist. */
  checkHelper(signal: AbortSignal): Promise<TargetDecision>
  /** @param effect - Effect guaranteed by the structured file operation. @param signal - Operation cancellation.
   * @returns Admission only after helper acknowledgement and while the retained revision is current. */
  checkFile(effect: 'observe' | 'mutate', signal: AbortSignal): Promise<TargetDecision>
}

/** File identity and policy revision selected for the executing local provider. */
export interface LocalFileAdmission { path: string; revision: number; decision: TargetDecision }
type VersionedDecision = { revision: number | null; decision: TargetDecision }

function isTargetDenial(error: unknown): error is HarnessError & { code: TargetDenialCode } {
  return error instanceof HarnessError && Object.hasOwn(TARGET_REFUSAL_REASONS, error.code)
}

/** Refusal shared by every admission that finds the enabled audit writer failed. */
function auditUnavailable(): TargetProtectionError {
  return new TargetProtectionError('unavailable', 'Target audit is unavailable. The operation was stopped.')
}

/** Session attribution captured by a trusted local request or listener owner. */
export interface TargetAuditExecution extends ProxyExecutionScope {}

declare module '@deepseek-ai/cordis' {
  interface Context { /** Current target registry and deterministic execution decisions. */ targetProtection: TargetProtection }
  interface Events {
    /**
     * Notify status consumers after a rule revision is committed.
     * @mode emit
     */
    'target-protection/changed'(): void
  }
}

/** Root owner; the HTTP consumer requires this service and cannot fall back after its removal. */
export default class TargetProtection extends Service {
  static Config: schema<Config, ResolvedConfig> = schema.object({
    path: schema.string().required(), busyTimeoutMs: schema.natural().max(30000).default(1000),
    auditPath: schema.string().default(''), auditLimit: schema.natural().min(1).max(10000).default(2000),
    checkTimeoutMs: schema.natural().min(1).max(300000).default(5000), maxRechecks: schema.natural().min(1).max(20).default(3),
    dnsServers: schema.array(String).default([]), hostsFile: schema.string().default(systemHostsFile()),
    dnsQueryTimeoutMs: schema.natural().min(1).max(30000).default(1500),
    dnsMaxCnameDepth: schema.natural().min(1).max(64).default(8), dnsMaxRecords: schema.natural().min(1).max(4096).default(256),
    hostsMaxBytes: schema.natural().min(1).max(16777216).default(1048576),
    ownerPaths: schema.array(String).default([]), readOnlyPaths: schema.array(String).default([]),
  })
  private readonly config: ResolvedConfig
  private readonly ready: Promise<TargetStore>
  private opened: TargetStore | undefined
  private readonly lifetime = new AbortController()
  private generation = new AbortController()
  private readonly checking = new Set<Promise<unknown>>()
  private readonly nativeExecutions = new Set<{ stop(): Promise<void>; finished: Promise<boolean> }>()
  private readonly sshConnections = new Set<{ pathRules: boolean; target?: TargetBinding }>()
  private updates: Promise<void> = Promise.resolve()
  private nativeTransition: 'owner' | 'source' | 'failed' | undefined
  private audit: TargetAuditStore | undefined
  private auditFailed = false
  private auditInitiator: (() => Agent | undefined) | undefined
  private readonly auditSessionScope = new AsyncLocalStorage<{ session: Session | undefined; current?: () => boolean }>()
  /** Plain holder keeps listener ownership at the provider when Cordis traces a borrowed service. */
  private readonly auditOwner: { ctx: Context }

  /**
   * @param ctx - Service owner whose lifetime contains all pending checks.
   * @param config - Explicit path and deployment limits.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'targetProtection')
    this.auditOwner = { ctx }
    this.config = TargetProtection.Config(config)
    if (this.config.path !== ':memory:') this.config.path = canonicalLocalPath(resolve(this.config.path))
    if (this.config.auditPath !== '') this.config.auditPath = canonicalLocalPath(resolve(this.config.auditPath))
    if (this.config.auditPath === this.config.path) throw new TargetProtectionError('invalid', 'Target audit requires a separate database.')
    if (this.config.hostsFile !== '') this.config.hostsFile = canonicalLocalPath(resolve(this.config.hostsFile))
    this.config.ownerPaths = this.config.ownerPaths.map(canonicalLocalPath)
    this.config.readOnlyPaths = this.config.readOnlyPaths.map(canonicalLocalPath)
    for (const server of this.config.dnsServers) parseDnsServer(server)
    this.ready = TargetStore.open(this.config.path, this.config.busyTimeoutMs)
    ctx.inject(['agents'], (scope) => {
      const agents = scope.agents
      const current = () => agents.currentInitiator()
      scope.effect(() => {
        this.auditInitiator = current
        return () => { if (this.auditInitiator === current) this.auditInitiator = undefined }
      }, 'target-protection.auditInitiator')
      scope.inject(['tools'], (tools) => {
        tools.on('tools/execute', (exec, next) => this.auditSessionScope.run({ session: exec.agent?.session }, () =>
          exec.agent === undefined ? agents.withoutInitiator(next) : agents.withInitiator(exec.agent, next)))
      })
    })
    ctx.on('target-country/changed', () => { this.invalidate() })
    void this.ready.catch((_error: unknown) => { /* Service.init reports the failure; disposal also observes this promise. */ })
    ctx.effect(() => async () => {
      this.lifetime.abort(new TargetProtectionError('unavailable', 'Target protection is closing.'))
      await Promise.allSettled(this.checking)
      const opened = await Promise.allSettled([this.ready])
      try { this.audit?.close() }
      finally {
        this.auditSessionScope.disable()
        if (opened[0].status === 'fulfilled') opened[0].value.close()
      }
    }, 'target-protection.store')
  }

  /** Refuse activation when durable settings cannot be validated. */
  protected async [Service.init](): Promise<void> {
    this.opened = await this.ready
    if (this.config.auditPath !== '') {
      this.audit = await TargetAuditStore.open(this.config.auditPath, this.config.busyTimeoutMs, this.config.auditLimit)
    }
  }

  private registryPaths(): string[] {
    return [this.config.path, this.config.auditPath].filter(path => path !== '' && path !== ':memory:')
      .flatMap(path => [path, `${path}-wal`, `${path}-shm`, `${path}-journal`])
  }

  /**
   * Retain one verified SSH connection in the owner's coverage summary.
   * @param pathRules - Whether the helper accepted remote path protection.
   * @param target - Verified endpoint for owner rule import, without credentials.
   * @returns Idempotent removal, owned by the connection and called when it stops accepting requests.
   */
  registerSshCoverage(pathRules: boolean, target?: { hostname: string; port: number }): () => void {
    this.lifetime.signal.throwIfAborted()
    const connection: { pathRules: boolean; target?: TargetBinding } = { pathRules }
    if (target) connection.target = {
      provider: 'ssh', name: target.hostname, selector: { match: 'host', address: target.hostname, port: target.port },
    }
    this.sshConnections.add(connection)
    this.notifyExecutionChanged()
    return () => { if (this.sshConnections.delete(connection)) this.notifyExecutionChanged() }
  }

  private notifyExecutionChanged(): void {
    try { this.auditOwner.ctx.emit('target-protection/execution-changed') }
    catch (error) { this.auditOwner.ctx.logger.warn('An execution status observer failed.', error) }
  }

  /**
   * Read verified SSH coverage retained by this policy owner.
   * @returns Connection counts, including the subset with remote path rules.
   */
  sshCoverage(): TargetSshCoverage {
    return { connections: this.sshConnections.size,
      pathProtectedConnections: [...this.sshConnections].filter(connection => connection.pathRules).length }
  }

  /** List active verified SSH endpoints for rule drafts.
   * @returns One detached selector per distinct hostname and port.
   */
  sshTargets(): TargetBinding[] {
    const endpoints = new Map<string, TargetBinding>()
    for (const { target } of this.sshConnections) {
      if (target) endpoints.set(JSON.stringify(target.selector), structuredClone(target))
    }
    return [...endpoints.values()]
  }

  private recordAudit(
    subject: AuditSubject, result: Pick<TargetAuditRecord, 'revision' | 'decision' | 'code'>, ruleIds: readonly string[],
    session: Session | undefined,
  ): void {
    if (this.audit === undefined) return
    if (!this.auditFailed) {
      try {
        const source = session === undefined ? undefined : {
          sessionId: session.id,
          ...session.header.parentSession === undefined ? {} : { parentSessionId: session.header.parentSession },
        }
        const entry = this.audit.append(subject, { ...result, ruleIds }, source)
        if (!this.auditScopeClosed()) session?.append('target/admission', entry)
        return
      }
      catch (error) {
        this.auditFailed = true
        this.ctx.logger.warn('Target audit is unavailable; protected admission has stopped.', error)
        this.notifyExecutionChanged()
      }
    }
    if (result.decision === 'allow') throw auditUnavailable()
  }

  private auditSession(): Session | undefined {
    if (this.audit === undefined) return undefined
    const scoped = this.auditSessionScope.getStore()
    return scoped === undefined ? this.auditInitiator?.()?.session : scoped.session
  }

  private auditScopeClosed(): boolean { return this.auditSessionScope.getStore()?.current?.() === false }

  /**
   * Read a live initiating Agent for Host callbacks, including Worker message handlers.
   * Explicit audit scopes can suppress inherited identity but cannot establish an Agent.
   * @returns The exact registered Agent, or undefined for Host and audit-only calls.
   * @throws When the inherited Agent or its Session has been withdrawn or replaced.
   */
  currentExecutionAgent(): Agent | undefined {
    this.lifetime.signal.throwIfAborted()
    const agent = this.auditInitiator?.()
    if (agent === undefined) return undefined
    if (!this.ctx.get('agents')?.list().includes(agent) || this.ctx.get('sessions')?.get(agent.id) !== agent.session) {
      throw new TargetProtectionError('unavailable', 'The initiating Agent is no longer available. The operation was stopped.')
    }
    const scoped = this.auditSessionScope.getStore()
    return scoped === undefined || scoped.session === agent.session ? agent : undefined
  }

  /**
   * Capture the current audit Session before work enters a background preparation queue.
   * @returns Its ID, or null when audit recording or conversation attribution is absent.
   */
  currentAuditSessionId(): SessionId | null {
    this.lifetime.signal.throwIfAborted()
    const session = this.auditSession()
    if (session !== undefined && this.ctx.get('sessions')?.get(session.id) !== session) {
      throw new TargetProtectionError('unavailable', 'The initiating conversation is no longer available. The operation was stopped.')
    }
    return session?.id ?? null
  }

  /**
   * Bind trusted listener ownership for admission logging, without granting target access.
   * An enabled audit refuses a missing or replaced Session before running the operation.
   * @param sessionId - Owner-established Session identity; undefined clears inherited attribution for Host checks.
   * @returns A request runner retaining the exact Session and checking its membership on each invocation.
   */
  bindAuditSession(sessionId: SessionId | undefined): TargetAuditExecution {
    this.lifetime.signal.throwIfAborted()
    const sessions = this.ctx.get('sessions')
    const session = this.audit === undefined || sessionId === undefined ? undefined : sessions?.get(sessionId)
    if (this.audit !== undefined && sessionId !== undefined && session === undefined) {
      throw new TargetProtectionError('unavailable', 'The audit conversation is no longer available. The operation was stopped.')
    }
    const current = () => session === undefined || this.ctx.get('sessions')?.get(session.id) === session
    return async (operation) => {
      this.lifetime.signal.throwIfAborted()
      if (!current()) {
        throw new TargetProtectionError('unavailable', 'The audit conversation was replaced or closed. The operation was stopped.')
      }
      const closed = new AbortController()
      const stop = session === undefined ? () => {} : this.auditOwner.ctx.on('session/disposed', (source) => {
        if (source === session) closed.abort(new TargetProtectionError('unavailable', 'The audit conversation was closed.'))
      })
      try {
        const signal = AbortSignal.any([closed.signal, this.lifetime.signal])
        const running = this.auditSessionScope.run({ session, current }, () => operation(signal))
        this.checking.add(running)
        try { return await running }
        finally { this.checking.delete(running) }
      } finally { stop() }
    }
  }

  private recordDecision(subject: AuditSubject, { revision, decision }: VersionedDecision, session: Session | undefined): void {
    if (decision.allowed && this.auditScopeClosed()) {
      this.recordAudit(subject, { revision, decision: 'cancelled', code: 'TARGET_CHECK_CANCELLED' }, decision.ruleIds, session)
      throw new TargetProtectionError('unavailable', 'The initiating conversation closed before admission. The operation was stopped.')
    }
    if (subject.phase === 'preflight' && decision.allowed) return
    this.recordAudit(subject, { revision, decision: decision.allowed ? 'allow' : 'deny', code: decision.allowed ? null : decision.code },
      decision.ruleIds, session)
  }

  private recordFailure(
    subject: AuditSubject, error: unknown, signal: AbortSignal | undefined, session: Session | undefined, resolving = false,
    ruleIds: readonly TargetRuleId[] = [],
  ): void {
    const timedOut = error instanceof TimeoutReason || (error instanceof Error && error.name === 'TimeoutError')
    const cancelled = !timedOut && (signal?.aborted === true || (error instanceof Error && error.name === 'AbortError'))
    const conflict = error instanceof TargetProtectionError && error.code === 'conflict'
    const code = timedOut ? 'TARGET_CHECK_TIMEOUT' : cancelled ? 'TARGET_CHECK_CANCELLED' : conflict ? 'TARGET_SETTINGS_CHANGED'
      : resolving ? 'TARGET_RESOLUTION_FAILED' : 'TARGET_CHECK_FAILED'
    this.recordAudit(subject, { revision: null, decision: cancelled ? 'cancelled' : 'error', code }, ruleIds, session)
  }

  private async audited<T extends VersionedDecision>(subject: AuditSubject, signal: AbortSignal, check: () => Promise<T>): Promise<T> {
    const session = this.auditSession()
    let value
    try { value = await check() }
    catch (error) { this.recordFailure(subject, error, signal, session); throw error }
    this.recordDecision(subject, value, session)
    return value
  }

  /**
   * Read audit write availability without loading stored decisions.
   * @returns Off for unconfigured auditing, or the current writer state.
   */
  auditWriteState(): TargetAuditHistory['state'] {
    if (this.audit === undefined) return 'off'
    return this.auditFailed ? 'unavailable' : 'ready'
  }

  /**
   * Read the local protection admission log without exposing raw targets or the fingerprint key.
   * @returns The audit state and up to 100 newest accepted records.
   * @throws When the stored records cannot be read or validated.
   */
  auditHistory(): TargetAuditHistory {
    if (this.audit === undefined) return { state: 'off', entries: [] }
    try { return { state: this.auditWriteState(), entries: this.audit.recent() } }
    catch (error) {
      throw new TargetProtectionError('unavailable', 'Recent target audit records could not be read.', { cause: error })
    }
  }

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
  auditRemoteFile<T>(identity: readonly (string | number | undefined)[], effect: 'observe' | 'mutate', signal: AbortSignal,
    execute: (signal: AbortSignal, reportMatches: (ids: readonly TargetRuleId[]) => void) => Promise<T>): Promise<T> {
    this.lifetime.signal.throwIfAborted()
    signal.throwIfAborted()
    if (this.audit === undefined) return execute(signal, () => {})
    const sessionId = this.currentAuditSessionId()
    return this.bindAuditSession(sessionId ?? undefined)(async (lifetime) => {
      const bounded = AbortSignal.any([signal, lifetime])
      bounded.throwIfAborted()
      if (this.auditFailed) throw new TargetAuditError('TARGET_AUDIT_UNAVAILABLE', 'Target audit is unavailable. The file request was not started.')
      const session = this.auditSession(), revision = this.currentSnapshot().revision
      const subject: AuditSubject = { operation: 'file', effect, phase: 'execution', identity: [...identity] }
      const matches = new Set<TargetRuleId>()
      let value: T
      try { value = await execute(bounded, (ids) => { for (const id of ids) matches.add(id) }) }
      catch (error) {
        if (isTargetDenial(error)) this.recordAudit(subject, { revision, decision: 'deny', code: error.code }, [...matches], session)
        else this.recordFailure(subject, error, bounded, session, false, [...matches])
        throw error
      }
      try {
        if (bounded.aborted) {
          this.recordFailure(subject, bounded.reason, bounded, session, false, [...matches])
          throw bounded.reason
        }
        this.recordDecision(subject, { revision, decision: { allowed: true, ruleIds: [...matches] } }, session)
      }
      catch (error) {
        throw new TargetAuditError('TARGET_AUDIT_UNCONFIRMED',
          'The remote file request finished, but its audit acknowledgement is unavailable. Verify the remote files before retrying; do not assume rollback.',
          { cause: error })
      }
      return value
    })
  }

  /**
   * Admit only executions whose effects are bounded by a structured adapter. Arbitrary code cannot establish a target set.
   * @returns Denial while any production or mainland rule is active; otherwise permission.
   * @throws When initialization, durable settings or the service lifetime is unavailable.
   */
  checkUnconfined(): TargetDecision {
    const session = this.auditSession()
    const subject = { operation: 'unconfined', effect: 'unconfined', phase: 'execution' } satisfies AuditSubject
    let result
    try { result = this.unconfinedDecision() }
    catch (error) { this.recordFailure(subject, error, undefined, session); throw error }
    this.recordDecision(subject, result, session)
    return result.decision
  }

  private unconfinedDecision(): VersionedDecision {
    this.generation.signal.throwIfAborted()
    const { revision, preferences } = this.currentSnapshot()
    const rules = preferences.rules.filter(rule => rule.enabled && rule.environment === 'production')
    const ownerResources = this.config.path !== ':memory:' || this.config.auditPath !== '' || this.config.ownerPaths.length > 0
      || this.config.readOnlyPaths.length > 0 || this.config.hostsFile !== '' || this.ctx.get('targetCountryData') !== undefined
    if (preferences.mainlandEnabled || rules.length > 0 || ownerResources) {
      return { revision, decision: { allowed: false, code: 'TARGET_EXECUTION_UNCONFINED', ruleIds: rules.map(rule => rule.id) } }
    }
    return { revision, decision: { allowed: true, ruleIds: [] } }
  }

  /**
   * Check a host-local operation against current path rules and protected owner files.
   * @param path - Absolute path supplied by the local executing provider.
   * @param operation - Actual operation implemented by that provider.
   * @param signal - Operation lifetime, including policy-change cancellation.
   * @returns The checked canonical path, current revision and decision; unavailable identity rejects.
   */
  checkLocalFile(path: string, operation: LocalTargetOperation, signal: AbortSignal): Promise<LocalFileAdmission> {
    this.lifetime.signal.throwIfAborted()
    const checking = this.audited({ operation: 'file', effect: operation, phase: 'execution', identity: ['file', path] },
      signal, () => this.checkFile(path, operation, signal))
    this.checking.add(checking)
    return checking.finally(() => { this.checking.delete(checking) })
  }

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
  async continueLocalFile(path: string, operation: LocalTargetOperation, signal: AbortSignal): Promise<LocalFileAdmission> {
    this.lifetime.signal.throwIfAborted()
    const subject = { operation: 'file', effect: operation, phase: 'execution', identity: ['file', path] } satisfies AuditSubject
    const session = this.auditSession()
    const checking = (async () => {
      let admitted: LocalFileAdmission
      try { admitted = await this.checkFile(path, operation, signal) }
      catch (error) { this.recordFailure(subject, error, signal, session); throw error }
      if (admitted.decision.allowed) {
        if (this.auditScopeClosed()) this.recordDecision(subject, admitted, session)
        if (this.audit !== undefined && this.auditFailed) throw auditUnavailable()
      } else this.recordDecision(subject, admitted, session)
      return admitted
    })()
    this.checking.add(checking)
    return checking.finally(() => { this.checking.delete(checking) })
  }

  private async checkFile(path: string, operation: LocalTargetOperation, signal: AbortSignal): Promise<LocalFileAdmission> {
    using timeout = deadline(AbortSignal.any([signal, this.executionSignal()]), this.config.checkTimeoutMs, 'TARGET_FILE_TIMEOUT')
    const store = await this.ready
    const owner = [...this.config.ownerPaths, ...this.registryPaths()]
    const sources = [...this.config.readOnlyPaths, ...this.config.hostsFile === '' ? [] : [this.config.hostsFile],
      ...this.ctx.get('targetCountryData')?.sourcePaths() ?? []]
    for (let attempt = 0; attempt < this.config.maxRechecks; attempt++) {
      const snapshot = store.snapshot()
      const target = await resolveLocalPathIdentity(path, timeout.signal)
      for (const source of [...owner, ...operation === 'mutate' ? sources : []]) {
        const resource = await resolveLocalPathIdentity(source, timeout.signal)
        const sameFile = target.fileId !== undefined && target.fileId === resource.fileId
        const overlap = localIdentityPaths(resource).some(root => localIdentityPaths(target).some(candidate =>
          localPathContains(root, candidate) || ((operation === 'mutate' || operation === 'list' || operation === 'watch') && localPathContains(candidate, root))))
        if (sameFile || overlap) return { path: target.canonical, revision: snapshot.revision,
          decision: { allowed: false, code: 'TARGET_OWNER_RESOURCE', ruleIds: [] } }
      }
      const rules = []
      for (const rule of expandTargetRules(snapshot.preferences).filter(rule => rule.enabled && rule.match === 'path')) {
        const identity = await resolveLocalPathIdentity(rule.address, timeout.signal)
        rules.push({ rule, identity })
        if (rule.kind === 'database') {
          for (const address of localDatabaseCompanionPaths(identity)) {
            rules.push({ rule: { ...rule, address }, identity: await resolveLocalPathIdentity(address, timeout.signal) })
          }
        }
      }
      timeout.signal.throwIfAborted()
      if (store.snapshot().revision !== snapshot.revision) continue
      return { path: target.canonical, revision: snapshot.revision, decision: decideLocalTarget(target, operation, rules) }
    }
    throw new TargetProtectionError('conflict', 'Target settings kept changing during file validation.')
  }

  /**
   * Read current committed settings; shutdown never supplies empty defaults.
   * @returns The latest durable revision and rule values.
   */
  async snapshot(): Promise<TargetSnapshot> {
    this.lifetime.signal.throwIfAborted()
    const store = await this.ready
    this.lifetime.signal.throwIfAborted()
    return store.snapshot()
  }

  /**
   * Read the active registry for synchronous runtime status consumers.
   * @returns The committed preferences and revision; unavailable before readiness or after withdrawal.
   */
  currentSnapshot(): TargetSnapshot {
    this.lifetime.signal.throwIfAborted()
    if (this.opened === undefined) throw new TargetProtectionError('unavailable', 'Target protection is not ready.')
    return this.opened.snapshot()
  }

  /**
   * Read the file restrictions a native executor must expand before launch.
   * @returns One committed rule revision and immutable owner/production paths, without runtime grants.
   */
  async nativeFileConstraints(): Promise<NativeFileConstraints> {
    const snapshot = await this.snapshot()
    const owner = [...this.config.ownerPaths, ...this.registryPaths()]
    const sources = [...this.config.readOnlyPaths, ...this.config.hostsFile === '' ? [] : [this.config.hostsFile],
      ...this.ctx.get('targetCountryData')?.sourcePaths() ?? []]
    return { revision: snapshot.revision, entries: [
      ...owner.map(path => ({ path, access: 'deny' as const })),
      ...sources.map(path => ({ path, access: 'read-only' as const })),
      ...expandTargetRules(snapshot.preferences).filter(rule => rule.enabled && rule.environment === 'production' && rule.match === 'path')
        .map(rule => ({ path: rule.address, access: rule.protection === 'full' ? 'deny' as const : 'read-only' as const,
          database: rule.kind === 'database' })),
    ] }
  }

  /**
   * Save owner-selected preferences after a revision check.
   * @param preferences - Complete normalized rules.
   * @param expectedRevision - The caller's previously read revision.
   * @param signal - Optional cancellation checked before any durable commit.
   * @returns Committed successor settings.
   */
  async configure(preferences: TargetPreferences, expectedRevision: number, signal?: AbortSignal): Promise<TargetSnapshot> {
    const value = parseTargetPreferences(preferences)
    const operation = this.updates.then(async () => {
      const saved = await this.savePreferences(value, expectedRevision, signal)
      try { this.ctx.emit('target-protection/changed') }
      catch (error) { this.ctx.logger.warn('A target protection observer failed after the rules were saved.', error) }
      return saved
    })
    this.updates = operation.then(() => {}, () => {})
    return operation
  }

  private async savePreferences(preferences: TargetPreferences, expectedRevision: number, signal?: AbortSignal): Promise<TargetSnapshot> {
    this.lifetime.signal.throwIfAborted()
    const store = await this.ready
    this.lifetime.signal.throwIfAborted()
    signal?.throwIfAborted()
    if (store.snapshot().revision !== expectedRevision) throw new TargetProtectionError('conflict', 'Target settings changed; reload before saving.')
    if (this.nativeExecutions.size === 0) {
      const saved = store.configure(preferences, expectedRevision)
      this.invalidate()
      return saved
    }
    this.nativeTransition = 'owner'
    this.generation.abort(new TargetProtectionError('conflict', 'Target policy is changing; native execution is stopping.'))
    const executions = [...this.nativeExecutions]
    try {
      await Promise.all(executions.map(execution => execution.stop()))
      await Promise.all(executions.map(execution => execution.finished))
      this.lifetime.signal.throwIfAborted()
      signal?.throwIfAborted()
      return store.configure(preferences, expectedRevision)
    } catch (error) {
      if (this.nativeExecutions.size > 0) this.nativeTransition = 'failed'
      throw error
    } finally {
      if (this.nativeExecutions.size === 0) { this.nativeTransition = undefined; this.generation = new AbortController() }
    }
  }

  private invalidate(): void {
    this.generation.abort(new TargetProtectionError('conflict', 'Target policy changed during the operation.'))
    if (this.nativeExecutions.size === 0) {
      if (this.nativeTransition !== 'owner') { this.nativeTransition = undefined; this.generation = new AbortController() }
    } else if (this.nativeTransition !== 'owner' && this.nativeTransition !== 'failed') this.nativeTransition = 'source'
  }

  /**
   * Capture cancellation for one operation using the current policy and country-data generation.
   * @returns A signal aborted on local configuration change, country-source replacement or shutdown.
   */
  executionSignal(): AbortSignal {
    this.lifetime.signal.throwIfAborted()
    return AbortSignal.any([this.lifetime.signal, this.generation.signal])
  }

  /**
   * Retain rule resources for an executing adapter until its native I/O and cleanup have settled.
   * @returns An idempotent release function; obtain it before starting I/O and release it in finally.
   * @throws When protection is closing and cannot admit another operation.
   */
  retainExecution(): () => void {
    this.lifetime.signal.throwIfAborted()
    const settled = Promise.withResolvers<boolean>()
    this.checking.add(settled.promise)
    return () => { settled.resolve(true); this.checking.delete(settled.promise) }
  }

  /**
   * Retain the checked revision and prevent policy writers during a final executor commit.
   * @param revision - Revision returned by completed target checks.
   * @returns Idempotent release, required after native execution and cleanup settle.
   */
  retainSnapshot(revision: number): () => void {
    const release = this.retainExecution()
    let unlock: () => void
    try {
      if (this.opened === undefined) throw new TargetProtectionError('unavailable', 'Target protection is not ready.')
      unlock = this.opened.retainSnapshot(revision)
    } catch (error) { release(); throw error }
    return () => { try { unlock() } finally { release() } }
  }

  /**
   * Retain a native command's immutable policy until its entire process range and transport have closed.
   * @param revision - Revision used to construct the command's native policy.
   * @param stop - Idempotent cancellation; rejection without a physical-closure acknowledgement disables new admission.
   * @returns Idempotent release. Call only after physical shutdown is confirmed, including startup failure cleanup.
   */
  retainNativeExecution(revision: number, stop: () => Promise<void>): () => void {
    if (this.nativeTransition === 'failed') throw new TargetProtectionError('unavailable', 'Native shutdown could not be confirmed; new execution is disabled.')
    if (this.nativeTransition !== undefined) throw new TargetProtectionError('busy', 'Native execution is stopping for a policy change.')
    const signal = this.executionSignal()
    signal.throwIfAborted()
    const release = this.retainSnapshot(revision), finished = Promise.withResolvers<boolean>()
    let stopping: Promise<void> | undefined, released = false
    const execution = { stop: () => stopping ??= Promise.resolve().then(stop).catch((error: unknown) => {
      stopping = undefined
      throw error
    }), finished: finished.promise }
    const revoked = (): void => {
      void execution.stop().catch((_error: unknown) => {
        if (this.nativeExecutions.has(execution)) {
          this.nativeTransition = 'failed'
          this.ctx.logger.error('Native shutdown could not be confirmed. Protected resources remain retained; verify or stop the tasks before retrying.')
        } else this.ctx.logger.error('The native execution scope closed, but its cleanup callback failed.')
      })
    }
    this.nativeExecutions.add(execution)
    signal.addEventListener('abort', revoked, { once: true })
    return () => {
      if (released) return
      released = true
      signal.removeEventListener('abort', revoked)
      try { release() }
      finally {
        this.nativeExecutions.delete(execution); finished.resolve(true)
        if (this.nativeExecutions.size === 0 && (this.nativeTransition === 'source' || this.nativeTransition === 'failed')) {
          this.nativeTransition = undefined; this.generation = new AbortController()
        }
      }
    }
  }

  /**
   * Check the actual HTTP destination. Ordinary GET is treated as an unverified effect.
   * @param destination - Authority and pinned-address facts from the HTTP transport.
   * @param signal - Request cancellation and deadline.
   * @param resolution - Name evidence produced by the actual address-pinning resolver, when available.
   * @returns Stable rule decision; unavailable stores reject rather than granting permission.
   */
  checkHttp(destination: HttpFetchDestination, signal: AbortSignal, resolution?: TargetHttpResolution): Promise<TargetDecision> {
    this.lifetime.signal.throwIfAborted()
    const phase = destination.phase === 'before-resolution' ? 'preflight' : 'execution'
    const subject: AuditSubject = { operation: destination.route === 'proxy' ? 'proxy-http' : 'http', phase, effect: 'unknown',
      identity: ['network', destination.hostname, destination.port],
      ...destination.phase === 'before-connect' && destination.addresses !== null
        ? { peers: destination.addresses.map(address => address.address) } : {} }
    const operation = this.audited(subject, signal, () => this.check(destination, signal, resolution)).then(result => result.decision)
    this.checking.add(operation)
    return operation.finally(() => { this.checking.delete(operation) })
  }

  /**
   * Resolve names and addresses together, retaining the shared public-address and NAT64 protections.
   * @param hostname - URL hostname to resolve.
   * @param signal - Request cancellation and deadline.
   * @returns Bound DNS evidence and the exact validated address set for connection pinning.
   */
  resolveHttpTarget(hostname: string, signal: AbortSignal): Promise<TargetHttpResolution> {
    this.lifetime.signal.throwIfAborted()
    const session = this.auditSession()
    const operation = this.resolveTarget(hostname, signal).catch((error: unknown) => {
      this.recordFailure({ operation: 'http-dns', effect: 'unknown', phase: 'preflight', identity: ['dns', hostname] }, error, signal, session, true)
      throw error
    })
    this.checking.add(operation)
    return operation.finally(() => { this.checking.delete(operation) })
  }

  /**
   * Resolve an owner-configured endpoint in the current client's network, without relaxing anonymous HTTP SSRF checks.
   * @param hostname - Explicit deployment target; never an arbitrary fetch URL.
   * @param signal - Connection cancellation and deadline.
   * @returns Names and literal addresses that the connection consumer must authorize and pin.
   */
  resolveConnectionTarget(hostname: string, signal: AbortSignal): Promise<TargetConnectionResolution> {
    this.lifetime.signal.throwIfAborted()
    const session = this.auditSession()
    const operation = this.resolveConnection(hostname, signal).catch((error: unknown) => {
      this.recordFailure({ operation: 'connection-dns', effect: 'unknown', phase: 'preflight', identity: ['dns', hostname] },
        error, signal, session, true)
      throw error
    })
    this.checking.add(operation)
    return operation.finally(() => { this.checking.delete(operation) })
  }

  private async resolveConnection(hostname: string, signal: AbortSignal): Promise<TargetConnectionResolution> {
    using timeout = deadline(AbortSignal.any([signal, this.executionSignal()]), this.config.checkTimeoutMs, 'TARGET_DNS_TIMEOUT')
    const resolution = await resolveTargetDns(hostname, this.dnsOptions(), timeout.signal)
    const addresses = await resolveConnectionAddresses(hostname, timeout.signal, async (name) => {
      const value = canonicalTargetHost(name) === resolution.hostname ? resolution
        : await resolveTargetDns(name, this.dnsOptions(), timeout.signal)
      return [...value.addresses]
    })
    timeout.signal.throwIfAborted()
    return { ...resolution, addresses }
  }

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
  checkConnection(
    hostname: string, port: number | undefined, resolution: TargetConnectionResolution | undefined,
    scope: 'endpoint' | 'filesystem' | 'database', effect: TargetEffect, signal: AbortSignal, database?: string, foldDatabaseCase: boolean = false,
    databaseResources?: readonly DatabaseResourceBinding[],
  ): Promise<TargetDecision> {
    if (scope !== 'database' && databaseResources !== undefined) {
      throw new TargetProtectionError('invalid', 'Database resource associations require database scope.')
    }
    return this.auditConnection(hostname, port, resolution, scope, effect, signal, database, foldDatabaseCase,
      scope === 'database' ? { databases: databaseResources ?? [] } : undefined)
  }

  /**
   * Bind central path resources to one verified SSH executor without changing ordinary connection admission.
   * @param binding - Destination and mapped resource IDs selected by the owner; retain its revision before calling.
   * @returns A prepared policy. Call activate only after the digest-verified helper acknowledges its exact path rules.
   * @throws When a resource is not an active production path, the revision changed or an owner is unavailable.
   */
  bindRemoteFilesystem(binding: RemoteFilesystemBinding): RemoteFilesystemPolicy {
    const snapshot = this.currentSnapshot()
    const required = new Set(expandTargetRules(snapshot.preferences)
      .filter(rule => rule.enabled && rule.environment === 'production' && rule.match === 'path').map(rule => rule.id))
    const ids = new Set(binding.ruleIds)
    const invalid = (): HarnessError => new HarnessError(
      'Remote filesystem identity is unavailable. Verify its rule IDs, SSH destination and installed helper rules.', 'TARGET_IDENTITY_UNVERIFIED')
    if (snapshot.revision !== binding.revision || binding.resolution.hostname !== canonicalTargetHost(binding.hostname)
      || binding.resolution.addresses.length === 0 || [...ids].some(id => !required.has(id))) throw invalid()
    const revision = binding.revision, hostname = binding.hostname, port = binding.port, lifetime = binding.signal
    const resolution = { ...binding.resolution, names: [...binding.resolution.names],
      addresses: binding.resolution.addresses.map(address => ({ ...address })) }
    const alive = (): void => {
      lifetime.throwIfAborted()
      if (this.currentSnapshot().revision !== revision) throw invalid()
    }
    alive()
    let active = false
    const check = async (effect: TargetEffect, signal: AbortSignal): Promise<TargetDecision> => {
      alive()
      return this.auditConnection(hostname, port, resolution, 'filesystem', effect, AbortSignal.any([signal, lifetime]),
        undefined, false, { files: { revision, ids } })
    }
    return {
      activate: () => { alive(); active = true },
      checkHelper: signal => check('observe', signal),
      checkFile: (effect, signal) => {
        if (!active) return Promise.reject(invalid())
        return check(effect, signal)
      },
    }
  }

  private auditConnection(
    hostname: string, port: number | undefined, resolution: TargetConnectionResolution | undefined,
    scope: 'endpoint' | 'filesystem' | 'database', effect: TargetEffect, signal: AbortSignal, database?: string, foldDatabaseCase = false,
    resources?: ConnectionResources,
  ): Promise<TargetDecision> {
    this.lifetime.signal.throwIfAborted()
    const subject: AuditSubject = { operation: 'connection', effect, phase: resolution === undefined ? 'preflight' : 'execution',
      identity: ['network', hostname, port, database],
      ...resolution === undefined ? {} : { peers: resolution.addresses.map(address => address.address) } }
    const operation = this.audited(subject, signal, () => this.connectionDecision(hostname, port, resolution, scope, effect,
      signal, database, foldDatabaseCase, resources)).then(result => result.decision)
    this.checking.add(operation)
    return operation.finally(() => { this.checking.delete(operation) })
  }

  private async connectionDecision(
    hostname: string, port: number | undefined, resolution: TargetConnectionResolution | undefined,
    scope: 'endpoint' | 'filesystem' | 'database', effect: TargetEffect, signal: AbortSignal, database: string | undefined, foldDatabaseCase: boolean,
    resources?: ConnectionResources,
  ): Promise<VersionedDecision> {
    const name = canonicalTargetHost(hostname)
    if (resolution !== undefined && resolution.hostname !== name) {
      return { revision: null, decision: { allowed: false, code: 'TARGET_IDENTITY_UNVERIFIED', ruleIds: [] } }
    }
    const target: NetworkTarget = {
      names: resolution?.names ?? [name], ...port === undefined ? {} : { port },
      spansServicePorts: scope === 'filesystem',
      ...database === undefined ? {} : { database, foldDatabaseCase },
      ...resolution?.attestedNames === undefined ? {} : { attestedNames: resolution.attestedNames },
      nameResolution: resolution === undefined ? 'unknown' : 'verified', mainland: 'unknown',
      addresses: resolution === undefined ? null : resolution.addresses.flatMap(address =>
        address.translatedIpv4 === undefined ? [address.address] : [address.address, address.translatedIpv4]),
    }
    return await this.decideNetwork(target, effect, resolution === undefined, signal, resources)
  }

  private dnsOptions() {
    return { servers: this.config.dnsServers, hostsFile: this.config.hostsFile,
      queryTimeoutMs: this.config.dnsQueryTimeoutMs, maxCnameDepth: this.config.dnsMaxCnameDepth,
      maxRecords: this.config.dnsMaxRecords, maxHostsBytes: this.config.hostsMaxBytes }
  }

  private async resolveTarget(hostname: string, signal: AbortSignal): Promise<TargetHttpResolution> {
    using timeout = deadline(AbortSignal.any([signal, this.executionSignal()]), this.config.checkTimeoutMs, 'TARGET_DNS_TIMEOUT')
    const options = this.dnsOptions()
    const resolution = await resolveTargetDns(hostname, options, timeout.signal)
    const addresses = await resolvePublicAddresses(hostname, timeout.signal, async (name) => {
      const value = canonicalTargetHost(name) === resolution.hostname ? resolution : await resolveTargetDns(name, options, timeout.signal)
      return [...value.addresses]
    })
    timeout.signal.throwIfAborted()
    return { ...resolution, addresses }
  }

  private async check(
    destination: HttpFetchDestination, signal: AbortSignal, resolution?: TargetHttpResolution,
  ): Promise<VersionedDecision> {
    signal.throwIfAborted()
    const hostname = canonicalTargetHost(destination.hostname)
    const verified = resolution !== undefined && resolution.hostname === hostname
      && destination.phase === 'before-connect' && destination.addresses !== null
      && resolution.addresses.length === destination.addresses.length
      && resolution.addresses.every((item, index) => {
        const peer = destination.addresses.at(index)
        return peer !== undefined && item.address === peer.address && item.family === peer.family
          && item.translatedIpv4 === peer.translatedIpv4
      })
    const target: NetworkTarget = {
      names: verified ? resolution.names : [hostname], port: destination.port,
      nameResolution: verified ? 'verified' : 'unknown',
      addresses: destination.phase === 'before-connect' && destination.addresses !== null
        ? destination.addresses.flatMap(address => address.translatedIpv4 === undefined
          ? [address.address] : [address.address, address.translatedIpv4]) : null,
      mainland: 'unknown',
    }
    return this.decideNetwork(target, 'unknown', destination.phase === 'before-resolution', signal)
  }

  private async decideNetwork(
    target: NetworkTarget, effect: TargetEffect, beforeResolution: boolean, signal: AbortSignal,
    resources?: ConnectionResources,
  ): Promise<VersionedDecision> {
    using timeout = deadline(AbortSignal.any([signal, this.executionSignal()]), this.config.checkTimeoutMs, 'TARGET_CHECK_TIMEOUT')
    const store = await this.ready
    for (let attempt = 0; attempt < this.config.maxRechecks; attempt++) {
      timeout.signal.throwIfAborted()
      const stored = store.snapshot()
      const snapshot = resources?.databases === undefined ? stored : projectDatabaseResources(stored, resources.databases)
      const checked = (decision: TargetDecision): VersionedDecision => ({ revision: snapshot.revision, decision })
      if (resources?.databases !== undefined) {
        const unresolved = snapshot.preferences.rules.filter(rule => rule.enabled && rule.environment === 'production'
          && rule.match === 'path' && (rule.aliases ?? []).every(alias => alias.match === 'path'))
        if (unresolved.length > 0) {
          return checked({ allowed: false, code: 'TARGET_IDENTITY_UNVERIFIED', ruleIds: unresolved.map(rule => rule.id) })
        }
      }
      if (resources?.files !== undefined && snapshot.revision !== resources.files.revision) {
        return checked({ allowed: false, code: 'TARGET_IDENTITY_UNVERIFIED', ruleIds: [] })
      }
      if (target.spansServicePorts) {
        const unresolved = expandTargetRules(snapshot.preferences).filter(rule =>
          rule.enabled && rule.environment === 'production' && rule.match === 'path' && !resources?.files?.ids.has(rule.id))
        if (unresolved.length > 0) {
          return checked({ allowed: false, code: 'TARGET_IDENTITY_UNVERIFIED', ruleIds: unresolved.map(rule => rule.id) })
        }
      }
      const namedMainland = target.names.some(host => ['cn', 'xn--fiqs8s', 'xn--fiqz9s'].some(tld => host === tld || host.endsWith(`.${tld}`)))
      target.mainland = namedMainland ? 'yes' : 'unknown'
      const rules = new TargetRules(snapshot.preferences)
      const early = rules.preflight(target)
      if (early !== undefined) return checked(early)
      if (beforeResolution && effect !== 'observe' && snapshot.preferences.mainlandEnabled && namedMainland
        && !snapshot.preferences.rules.some(rule => rule.enabled && rule.environment === 'test')) {
        return checked({ allowed: false, code: 'TARGET_MAINLAND_PROTECTED', ruleIds: [] })
      }
      if (beforeResolution) return checked({ allowed: true, ruleIds: [] })
      const bindings = new Map<string, readonly string[] | null>()
      for (const rule of rules.namedHosts(target)) {
        timeout.signal.throwIfAborted()
        if (bindings.has(rule.address)) continue
        if (target.names.includes(rule.address) && target.addresses !== null) {
          bindings.set(rule.address, target.addresses)
          continue
        }
        try {
          const binding = await resolveTargetDns(rule.address, this.dnsOptions(), timeout.signal)
          bindings.set(rule.address, binding.addresses.length > 0 && binding.addresses.every(item => isIP(item.address))
            ? binding.addresses.map(item => canonicalTargetHost(item.address)) : null)
        } catch (error) {
          timeout.signal.throwIfAborted()
          if (!(typeof error === 'object' && error !== null && 'code' in error)) throw error
          bindings.set(rule.address, null)
        }
      }
      timeout.signal.throwIfAborted()
      if (store.snapshot().revision !== snapshot.revision) continue
      if (!namedMainland && target.addresses !== null) target.mainland = this.ctx.get('targetCountryData')?.mainland(target.addresses) ?? 'unknown'
      return checked(rules.decide([target], effect, bindings))
    }
    throw new TargetProtectionError('conflict', 'Target settings kept changing during validation; retry after changes settle.')
  }
}
