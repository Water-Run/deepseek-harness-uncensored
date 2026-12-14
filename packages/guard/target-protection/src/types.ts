/** Owner rules and executor-supplied target identities. @module */
import type { Branded } from '@deepseek-ai/dsh-brand'

declare module '@deepseek-ai/cordis' {
  interface Events {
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
