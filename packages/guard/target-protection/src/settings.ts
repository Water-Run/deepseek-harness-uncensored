/** Owner Remote operations and live status for guarded execution providers. @module */
import { FiberState, type Context } from '@deepseek-ai/cordis'
import type { SecurityProtectionCapability, SecurityProtectionStatus } from '@deepseek-ai/dsh-agent-preset-registry/types'
import { TargetProtectionError } from '@deepseek-ai/dsh-target-protection'
import type { ConfigEditor, RowInsert, RowSwitch } from '@deepseek-ai/dsh-config-editor'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type TargetProtection from './index.ts'
import type { TargetAuditHistory } from './audit.ts'
import type { CountryDatabaseStatus } from './country.ts'
import type {} from './country-provider.ts'
import type {} from './index.ts'
import type {} from './sqlite.ts'
import type {} from './postgres.ts'
import type {} from './mysql.ts'
import type { TargetBinding, TargetPreferences, TargetSnapshot, TargetSshCoverage } from './types.ts'

export type { TargetAuditHistory, TargetAuditRecord, TargetAuditEntry, TargetAuditId } from './audit.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Present only while the ordinary HTTP route is registered with mandatory protection. */
    targetProtectedHttp: true
    /** Present only while the guarded independent proxy is mounted. */
    targetProtectedProxy: true
    /** Present while the local filesystem provider enforces target rules. */
    targetProtectedFiles: true
    /** Process protection installed by the active subprocess provider. */
    targetProtectedSubprocess: Exclude<TargetProtectedProcessMode, 'missing'>
    /** Authenticated application owner's rule settings. */
    targetProtectionSettings: TargetProtectionSettings
  }
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** Rule settings require a live authenticated application owner. */
    'target-protection/owner-required': Record<string, never>
    'target-protection/invalid': Record<string, never>
    'target-protection/conflict': Record<string, never>
    'target-protection/busy': Record<string, never>
    'target-protection/unavailable': Record<string, never>
    'target-protection/not-mounted': Record<string, never>
    'target-protection/assembly-failed': Record<string, never>
    'target-protection/unsupported-version': Record<string, never>
    'target-protection/unrecognized-store': Record<string, never>
    'target-protection/country-update-failed': Record<string, never>
  }
}

/** Current durable rules and the live enforcement and country-data status. */
export interface TargetProtectionSettingsState {
  snapshot: TargetSnapshot
  /** Returned only when the owner requests binding selectors for a new rule. */
  bindings?: readonly TargetBinding[]
  /** Older Hosts only report counts. */
  bindingImportAvailable?: true
  protection: SecurityProtectionStatus
  country: CountryDatabaseStatus | null
  /** Mounted guarded routes. Older Hosts omit this information. */
  routes?: TargetProtectionRoutes
  /** Guarded executor coverage. Older Hosts omit this information. */
  execution?: TargetProtectionExecution
  /** Available only for a provider with a managed DB-IP cache. */
  countryUpdateAvailable?: true
}

/** Which optional HTTP enforcement providers the Host has mounted. */
export interface TargetProtectionRoutes {
  readonly webFetch: boolean
  readonly independentProxy: boolean
}

/** Mounted process policy, independent of whether any target rules are enabled. */
export type TargetProtectedProcessMode = 'missing' | 'admission-only' | 'native-gateway' | 'native-offline'

/** Mounted execution providers and verified SSH connections with mandatory target-rule checks. */
export interface TargetProtectionExecution {
  readonly files: boolean
  readonly processes: TargetProtectedProcessMode
  /** Verified connections, absent on older Hosts. */
  readonly ssh?: TargetSshCoverage
  /** Loaded binding counts; null means the provider is absent. */
  readonly databases?: {
    readonly sqlite: number | null
    readonly postgres: number | null
    readonly mysql: number | null
  }
}

/** Replace all rules only against the revision the owner edited. */
export interface TargetProtectionSettingsUpdate {
  preferences: TargetPreferences
  expectedRevision: number
}

/** Which guarded rows this profile mounts, and what keeps the guarded assembly from being switched on. */
export interface TargetProtectionAssembly {
  /** `on` when every guarded row is mounted, `off` when none is, and `partial` when some are. */
  readonly state: 'on' | 'off' | 'partial'
  /** Reasons why the owner cannot switch these providers from settings. */
  readonly problems: readonly TargetProtectionAssemblyProblem[]
}

/** One row that keeps the guarded assembly from being switched on. */
export interface TargetProtectionAssemblyProblem {
  /** Loader entry id of the row. */
  readonly row: string
  /** `missing`: the profile does not mount the row. `off`: the row is switched off. `added`: a guarded row is mounted
   * while others are not. `fetch-provider`: web fetch does not use the local HTTP provider the guarded one replaces.
   * `editor`: no configuration editor. `custom`: managed elsewhere. `inactive`: a provider did not start. */
  readonly problem: 'missing' | 'off' | 'added' | 'fetch-provider' | 'editor' | 'custom' | 'inactive'
}

/** Ordinary rows that cannot enforce target rules; the guarded assembly switches them off. */
const UNGUARDED_ROWS = [
  { id: 'web-search-deepseek', name: '@deepseek-ai/dsh-web-search-deepseek' },
  { id: 'web-deepseek-api', name: '@deepseek-ai/dsh-web-deepseek-api' },
  { id: 'web-fetch-http', name: '@deepseek-ai/dsh-web-fetch-http' },
  { id: 'security-proxy', name: '@deepseek-ai/dsh-security-proxy-local' },
  { id: 'fs-sandbox', name: '@deepseek-ai/dsh-fs-sandbox' },
  { id: 'subprocess', name: '@deepseek-ai/dsh-subprocess-local' },
  { id: 'ptc-runtime', name: '@deepseek-ai/dsh-ptc-runtime-node' },
  { id: 'rea', name: '@deepseek-ai/dsh-rea' },
  { id: 'cordis-host-runner', name: '@deepseek-ai/dsh-cordis-host-runner' },
  { id: 'plugin-manager', name: '@deepseek-ai/dsh-plugin-manager' },
]

/** Rows the guarded assembly adds to the profile, in composition order. */
const GUARDED_ROWS: readonly RowInsert[] = [
  { id: 'target-protection', name: '@deepseek-ai/dsh-target-protection', config: {
    path: { __jsExpr: "dshHomePath('storages', 'target-protection.sqlite')" },
    auditPath: { __jsExpr: "dshHomePath('storages', 'target-audit.sqlite')" } } },
  { id: 'target-protection-country', name: '@deepseek-ai/dsh-target-protection/country',
    config: { cacheDirectory: { __jsExpr: "dshHomePath('storages', 'target-country')" } } },
  { id: 'target-protected-http', name: '@deepseek-ai/dsh-target-protection/http', config: {} },
  { id: 'target-protected-security-proxy', name: '@deepseek-ai/dsh-target-protection/security-proxy',
    config: { path: { __jsExpr: "dshHomePath('storages', 'security-proxy.json')" } } },
  { id: 'target-protected-fs', name: '@deepseek-ai/dsh-target-protection/fs', config: {} },
  { id: 'target-protected-subprocess', name: '@deepseek-ai/dsh-target-protection/subprocess', config: {} },
  { id: 'target-protected-ptc', name: '@deepseek-ai/dsh-target-protection/ptc', config: {} },
  { id: 'target-protected-rea', name: '@deepseek-ai/dsh-target-protection/rea', config: {}, off: true },
  { id: 'target-protected-cordis', name: '@deepseek-ai/dsh-target-protection/cordis', config: {} },
  { id: 'target-protected-plugin-manager', name: '@deepseek-ai/dsh-target-protection/plugin-manager', config: {} },
]

const PROVIDERS: RowSwitch = { off: UNGUARDED_ROWS, insert: GUARDED_ROWS }

/** The row that selects the web fetch provider, and the local provider the guarded one replaces. */
const WEB_ROW = 'web'
const LOCAL_FETCH_PROVIDER = 'http'

const statusServices = new Set([
  'targetProtection', 'targetCountryData', 'targetProtectedHttp', 'targetProtectedProxy', 'securityProtection',
  'targetProtectedFiles', 'targetProtectedSubprocess',
  'sqliteDatabase', 'postgresAudit', 'mysqlAudit',
])

function ownerRuleError(error: unknown): unknown {
  return error instanceof TargetProtectionError
    ? new RemoteError(`target-protection/${error.code}`, error.message, {})
    : error
}

/** The refusal of a switch that rows of this profile block. */
function assemblyRefused(problems: readonly TargetProtectionAssemblyProblem[]): RemoteError {
  const rows = problems.map(problem => `${problem.row} (${problem.problem})`).join(', ')
  return new RemoteError('target-protection/assembly-failed', `Target protection cannot be switched: ${rows}`, {})
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Connect durable rules and verified transport readiness to owner settings and Security entry, and switch the guarded
 * execution rows of this profile on and off for the owner. */
export default class TargetProtectionSettings extends TypertRemoteService {
  private switching = false
  private statusRevision = 0
  private statusIdentity = ''

  /** @param ctx - Profile whose guarded rows this provider switches; the registry and guarded transports are optional. */
  constructor(ctx: Context) {
    super(ctx, 'targetProtectionSettings')
    const changed = () => {
      try { ctx.emit('security-protection/changed') }
      catch (error) { ctx.logger.warn('A security protection status observer failed.', error) }
      try { ctx.emit('target-protection/status-changed') }
      catch (error) { ctx.logger.warn('A target settings observer failed.', error) }
    }
    ctx.on('internal/service', (name) => { if (statusServices.has(name)) changed() })
    ctx.inject(['targetProtection'], (scope) => {
      scope.on('target-protection/changed', changed)
      scope.on('target-country/changed', changed)
      scope.on('target-protection/execution-changed', changed)
      scope.provide('securityProtection', { read: () => this.currentProtection() })
    })
  }

  /** The mounted guarded registry.
   * @throws {@link RemoteError} `target-protection/not-mounted` while the guarded rows are switched off.
   */
  private registry(): TargetProtection {
    const registry = this.ctx.get('targetProtection')
    if (registry === undefined) throw new RemoteError('target-protection/not-mounted', 'Target protection is switched off for this profile.', {})
    return registry
  }

  private ownerSignal(): AbortSignal {
    const invocation = this.ctx.invocation
    if (invocation?.peer.principal.kind !== 'owner') {
      throw new RemoteError('target-protection/owner-required', 'Only the connected application owner can access target rules.', {})
    }
    const signal = AbortSignal.any([invocation.signal, invocation.peer.signal])
    signal.throwIfAborted()
    return signal
  }

  private routes(): TargetProtectionRoutes {
    return { webFetch: this.ctx.get('targetProtectedHttp') === true, independentProxy: this.ctx.get('targetProtectedProxy') === true }
  }

  private execution(): TargetProtectionExecution {
    return {
      files: this.ctx.get('targetProtectedFiles') === true,
      processes: this.ctx.get('targetProtectedSubprocess') ?? 'missing',
      ssh: this.ctx.get('targetProtection')?.sshCoverage() ?? { connections: 0, pathProtectedConnections: 0 },
      databases: {
        sqlite: this.ctx.get('sqliteDatabase')?.names().length ?? null,
        postgres: this.ctx.get('postgresAudit')?.names().length ?? null,
        mysql: this.ctx.get('mysqlAudit')?.names().length ?? null,
      },
    }
  }

  private readCountry(): CountryDatabaseStatus | null {
    try { return this.ctx.get('targetCountryData')?.status() ?? null }
    catch (error) {
      if (error instanceof TargetProtectionError && error.code === 'unavailable') return null
      throw error
    }
  }

  private currentProtection(): SecurityProtectionStatus {
    let snapshot: TargetSnapshot | undefined
    try { snapshot = this.ctx.get('targetProtection')?.currentSnapshot() }
    catch (error) {
      if (!(error instanceof TargetProtectionError)) throw error
    }
    return this.readProtection(snapshot)
  }

  private readProtection(
    snapshot: TargetSnapshot | undefined, country = this.readCountry(), routes = this.routes(),
  ): SecurityProtectionStatus {
    const audit = this.ctx.get('targetProtection')?.auditWriteState()
    const guarded = routes.webFetch && routes.independentProxy && snapshot !== undefined
      && audit !== undefined && audit !== 'unavailable'
    const capabilities: SecurityProtectionCapability[] = []
    if (guarded && snapshot.preferences.rules.some(rule => rule.enabled)) capabilities.push('target-rules')
    const state = !guarded ? 'unavailable' : !snapshot.preferences.mainlandEnabled ? 'disabled'
      : country?.state === 'ready' ? 'enabled' : 'unavailable'
    if (state === 'enabled') capabilities.unshift('mainland-domains')
    const identity = JSON.stringify([
      snapshot?.revision, country?.sha256, country?.state, routes, this.execution(), audit, state, capabilities,
    ])
    if (identity !== this.statusIdentity) { this.statusIdentity = identity; this.statusRevision++ }
    return { state, capabilities, revision: this.statusRevision }
  }

  /**
   * Return the editable rule revision and current enforcement availability to the owner.
   * @returns Durable rule snapshot and live protected-route and country status.
   */
  @Remote
  get(): TargetProtectionSettingsState {
    this.ownerSignal()
    return this.currentState()
  }

  /** Read current connection selectors only when the owner asks to create a rule from one.
   * @returns The current settings with verified SSH and configured database targets.
   */
  @Remote
  getWithBindings(): TargetProtectionSettingsState {
    this.ownerSignal()
    const state = this.currentState()
    state.bindings = [
      ...this.registry().sshTargets(),
      ...this.ctx.get('sqliteDatabase')?.bindingTargets() ?? [],
      ...this.ctx.get('postgresAudit')?.bindingTargets() ?? [],
      ...this.ctx.get('mysqlAudit')?.bindingTargets() ?? [],
    ]
    return state
  }

  /**
   * Read recent protection decisions for the authenticated owner.
   * @returns The audit availability and latest decisions, newest first.
   * @throws When the stored records cannot be read or validated.
   */
  @Remote
  auditHistory(): TargetAuditHistory {
    this.ownerSignal()
    try { return this.registry().auditHistory() }
    catch (error) { throw ownerRuleError(error) }
  }

  private state(snapshot: TargetSnapshot): TargetProtectionSettingsState {
    const routes = this.routes(), country = this.readCountry()
    return { snapshot, routes, bindingImportAvailable: true, execution: this.execution(),
      protection: this.readProtection(snapshot, country, routes), country,
      ...this.ctx.get('targetCountryData')?.canUpdate() === true ? { countryUpdateAvailable: true } : {} }
  }

  private currentState(): TargetProtectionSettingsState {
    try { return this.state(this.registry().currentSnapshot()) }
    catch (error) { throw ownerRuleError(error) }
  }

  /**
   * Save one versioned rule edit for an authenticated owner.
   * @param update - Replacement settings and their expected revision.
   * @returns The new rule revision with the effective protection status.
   */
  @Remote
  async configure(update: TargetProtectionSettingsUpdate): Promise<TargetProtectionSettingsState> {
    const signal = this.ownerSignal()
    const routes = this.routes()
    if (!routes.webFetch || !routes.independentProxy) throw new RemoteError('target-protection/unavailable', 'The guarded HTTP routes are unavailable.', {})
    try {
      const snapshot = await this.registry().configure(update.preferences, update.expectedRevision, signal)
      return this.state(snapshot)
    } catch (error) { throw ownerRuleError(error) }
  }

  /**
   * Check the official DB-IP release and apply a verified newer country database for this Host.
   * @returns Live protection and country data status after the check.
   */
  @Remote
  async updateCountry(): Promise<TargetProtectionSettingsState> {
    const signal = this.ownerSignal()
    const provider = this.ctx.get('targetCountryData')
    if (provider === undefined || !provider.canUpdate()) {
      throw new RemoteError('target-protection/unavailable', 'Managed country updates are unavailable.', {})
    }
    try { await provider.update(signal) }
    catch (error) {
      if (error instanceof TargetProtectionError) {
        throw new RemoteError('target-protection/country-update-failed', error.message, {})
      }
      throw error
    }
    return this.currentState()
  }

  /** Judge the guarded assembly from the rows this profile mounts.
   * @param editor - This profile's configuration editor.
   * @returns Which guarded rows are mounted, and each row that keeps the assembly from being switched on.
   */
  private judge(editor: ConfigEditor): TargetProtectionAssembly {
    const entries = editor.entries()
    const rows = new Map(entries.map(entry => [entry.options.id, entry]))
    const mounted = GUARDED_ROWS.filter(row => rows.has(row.id))
    const problems: TargetProtectionAssemblyProblem[] = []
    if (mounted.length === GUARDED_ROWS.length) {
      for (const { id, name, off } of mounted) {
        const entry = rows.get(id)
        if (entry?.options.name !== name) problems.push({ row: id, problem: 'custom' })
        else if (off ? !entry.disabled : entry.disabled || entry.fiber?.state !== FiberState.ACTIVE) {
          problems.push({ row: id, problem: 'inactive' })
        }
      }
      const state = problems.length > 0 ? 'partial' : 'on'
      if (!editor.ownsSwitch(PROVIDERS)) problems.push({ row: 'target-protection', problem: 'custom' })
      return { state, problems }
    }
    const state = mounted.length === 0 ? 'off' : 'partial'
    for (const { id, name } of UNGUARDED_ROWS) {
      const entry = rows.get(id)
      if (!entry) problems.push({ row: id, problem: 'missing' })
      else if (entry.options.name !== name) problems.push({ row: id, problem: 'custom' })
      else if (entry.disabled) problems.push({ row: id, problem: 'off' })
    }
    problems.push(...mounted.map(row => ({ row: row.id, problem: 'added' as const })))
    const web = entries.find(entry => entry.options.id === WEB_ROW)?.options.config as { fetchProvider?: unknown } | undefined
    if (web?.fetchProvider !== LOCAL_FETCH_PROVIDER) problems.push({ row: WEB_ROW, problem: 'fetch-provider' })
    return { state, problems }
  }

  /**
   * Report which guarded rows this profile mounts and what keeps the assembly from being switched on.
   * @returns The assembly state and its blocking rows.
   */
  @Remote
  assembly(): TargetProtectionAssembly {
    this.ownerSignal()
    const editor = this.ctx.get('configEditor')
    return editor === undefined ? { state: 'off', problems: [{ row: 'config-editor', problem: 'editor' }] } : this.judge(editor)
  }

  /** Activate guarded providers with the saved rules, initially empty.
   * @returns The verified provider state.
   * @throws When this profile cannot switch or another switch is pending.
   */
  @Remote
  async enable(): Promise<TargetProtectionAssembly> {
    return this.switchProviders('apply')
  }

  /** Restore the ordinary providers without deleting saved rules or audit records.
   * @returns The verified provider state.
   * @throws When another switch is pending or the profile no longer owns the replacement rows.
   */
  @Remote
  async disable(): Promise<TargetProtectionAssembly> {
    return this.switchProviders('restore')
  }

  private async switchProviders(action: 'apply' | 'restore'): Promise<TargetProtectionAssembly> {
    this.ownerSignal()
    if (this.switching) throw new RemoteError('target-protection/busy', 'A provider switch is in progress.', {})
    const editor = this.ctx.get('configEditor')
    if (editor === undefined) throw assemblyRefused([{ row: 'config-editor', problem: 'editor' }])
    const current = this.judge(editor)
    if (current.state === (action === 'apply' ? 'on' : 'off')) return current
    if (current.problems.length > 0) throw assemblyRefused(current.problems)
    this.switching = true
    try {
      await editor.switchRows(PROVIDERS, action)
      return this.judge(editor)
    } catch (error) {
      throw new RemoteError('target-protection/assembly-failed', reason(error), {})
    } finally {
      this.switching = false
    }
  }
}
