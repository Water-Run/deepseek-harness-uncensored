/** Owner rules and executor-supplied target identities. @module */
import type { CountryDatabaseStatus } from './country.ts'
import type {} from '@deepseek-ai/dsh-typert-protocol'
export type { TargetAuditHistory, TargetAuditRecord, TargetAuditEntry, TargetAuditId } from './audit.ts'
import type { Branded } from '@deepseek-ai/dsh-brand'

/** Runtime state of the protection backend that watches domestic websites. */
export type SecurityProtectionState = 'enabled' | 'disabled' | 'unavailable'

/** One protection capability the provider currently enforces. */
export type SecurityProtectionCapability = 'mainland-domains' | 'target-rules'

/** Live status and revision of the mounted execution providers. */
export interface SecurityProtectionStatus {
  /** Enabled and usable, explicitly disabled, or unknown because no backend answered. */
  readonly state: SecurityProtectionState
  /** Monotonic provider revision of the complete status. */
  readonly revision: number
  /** Capabilities the running backend enforces. */
  readonly capabilities: readonly SecurityProtectionCapability[]
}

/** Mounted backend that publishes status through security-protection/changed. */
export interface SecurityProtectionProvider {
  /**
   * Read backend-enforced protection availability.
   * @returns Current runtime status of the guarded providers.
   */
  read(): SecurityProtectionStatus
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Status reader available while the guarded registry and its settings are mounted. */
    securityProtection: SecurityProtectionProvider
  }
  interface Events {
    /**
     * The protection provider's runtime status or revision changed.
     * @mode emit
     */
    'security-protection/changed'(): void
    /**
     * Invalidate a previously read owner settings snapshot without sending its contents.
     * @mode emit
     */
    'target-protection/status-changed'(): void
    /**
     * Notify owner settings when execution coverage or audit write availability changes.
     * @mode emit
     */
    'target-protection/execution-changed'(): void
  }
}

/** Live verified SSH connections retained by one target-policy owner. */
export interface TargetSshCoverage {
  readonly connections: number
  readonly pathProtectedConnections: number
}

/** Stable owner-managed rule identity. */
export type TargetRuleId = Branded<'TargetRuleId'>

/** One network endpoint or host-local path belonging to an owner-managed resource. */
export interface TargetSelector {
  match: 'host' | 'domain' | 'regex' | 'cidr' | 'path'
  address: string
  port?: number
  database?: string
}

/** An existing guarded endpoint or local file that the owner can copy into a rule. */
export interface TargetBinding {
  readonly provider: 'ssh' | 'postgres' | 'mysql' | 'sqlite'
  readonly name: string
  readonly selector: TargetSelector
}

/** One resource policy shared by its primary selector and all explicitly bound aliases. */
export interface TargetRule extends TargetSelector {
  id: TargetRuleId
  name: string
  enabled: boolean
  kind: 'domain' | 'server' | 'database'
  environment: 'production' | 'test'
  protection: 'full' | 'audit'
  aliases?: TargetSelector[]
}

/** One selector inheriting the complete resource policy, without further nested aliases. */
export type FlatTargetRule = Omit<TargetRule, 'aliases'>

/** Rules persist independently of conversation history. */
export interface TargetPreferences {
  mainlandEnabled: boolean
  rules: TargetRule[]
}

/** Current committed preferences and their monotonic revision. */
export interface TargetSnapshot {
  revision: number
  preferences: TargetPreferences
}

/** Transport identity; callers obtain these facts from execution, never model assertions. */
export interface NetworkTarget {
  /** Requested hostname first, followed by verified DNS aliases. Credentials and URL queries are excluded. */
  names: readonly string[]
  /** Names an executor already attested for these pinned addresses; an opaque transport carries only its addresses. */
  attestedNames?: readonly string[]
  /** Whether the executor verified the complete name chain used for this connection. */
  nameResolution: 'verified' | 'unknown'
  /** Addresses actually pinned to the connection; null means the transport resolves elsewhere. */
  addresses: readonly string[] | null
  port?: number
  /** Database explicitly selected by protocol startup; executors verify it before application queries. Omission remains unknown. */
  database?: string
  /** Match case variants for production rules when database names can be case-insensitive. */
  foldDatabaseCase?: boolean
  /** Filesystem effects can reach resources served on other ports; omission describes only the connected endpoint. */
  spansServicePorts?: boolean
  /** Region of every pinned address, supplied by a separately verified classifier. */
  mainland: 'yes' | 'no' | 'unknown'
}

/** Fresh bindings keyed by canonical hostname; null means resolution failed or is unavailable. */
export type RuleAddresses = ReadonlyMap<string, readonly string[] | null>

/** Read-only effects must be guaranteed by the executing operation. HTTP GET or a model label is insufficient. */
export type TargetEffect = 'observe' | 'mutate' | 'unconfined' | 'unknown'

/** Stable rejection codes for execution, UI and later durable audit projection. */
export type TargetDenialCode = 'TARGET_FULLY_PROTECTED' | 'TARGET_READ_ONLY' | 'TARGET_IDENTITY_UNVERIFIED' | 'TARGET_MAINLAND_PROTECTED' | 'TARGET_OWNER_RESOURCE' | 'TARGET_EXECUTION_UNCONFINED'

/** Deterministic result; a test exception cannot replace a production denial. */
export type TargetDecision = { allowed: true; ruleIds: readonly TargetRuleId[] }
  | { allowed: false; code: TargetDenialCode; ruleIds: readonly TargetRuleId[] }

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
