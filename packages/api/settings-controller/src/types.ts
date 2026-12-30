/**
 * Browser-safe failure vocabulary and model catalog values of the configuration
 * surfaces this package serves. The redacted views live with their seam in
 * `@deepseek-ai/dsh-settings/types`, whose Cordis event declarations already
 * register that file for the Client compilation face.
 *
 * @module @deepseek-ai/dsh-api-settings-controller/types
 */

import type { AuxiliarySlotDescriptor } from '@deepseek-ai/dsh-auxiliary-model/types'
import type { LlmModelBadge } from '@deepseek-ai/dsh-llm/types'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /**
     * Every seam refusal that is not a stale write: an unregistered or malformed
     * namespace, a read-only provider, schema validation, storage.
     */
    'settings/rejected': { readonly ns: string }
    /**
     * The stored revision moved after the caller read it. Its own outcome rather
     * than an invalid request: the caller must re-read and re-apply.
     */
    'settings/conflict': { readonly ns: string; readonly expected: number; readonly actual: number }
    /**
     * The provider refused a valid credential write, for example because the
     * stored document no longer parses. The details name only the reference,
     * never the value.
     */
    'credential/rejected': { readonly ref: string }
    /** Default-model initialization cannot inspect configured provider API keys. */
    'models/provider-credentials-unavailable': Record<string, never>
    /** The account provider lists no model to save as the default. */
    'models/provider-models-unavailable': { readonly provider: string }
  }
}

/** Confirmation that the settings document was handed to the native editor. */
export interface SettingsDocumentOpenValue {
  readonly opened: true
}

/** Reason a configuration checkpoint was recorded. */
export type SettingsDocumentCheckpointReason =
  | 'manual'
  | 'auto-before-save'
  | 'auto-before-restore'
  | 'corrupted-backup'

/** Metadata for one durable configuration checkpoint stored on the Host. */
export interface SettingsDocumentCheckpoint {
  /** Opaque checkpoint identifier. */
  readonly id: string
  /** Epoch milliseconds when this checkpoint was recorded. */
  readonly createdAt: number
  /** Reason this checkpoint was created. */
  readonly reason: SettingsDocumentCheckpointReason
  /** Optional short label supplied for manual checkpoints. */
  readonly label?: string
  /** UTF-8 byte length of the saved YAML text. */
  readonly bytes: number
}

/** Stored profile configuration document content, validation state, and checkpoints for in-app editing. */
export interface SettingsDocumentContentValue {
  /** Basename of the configuration file (omits Host directory path). */
  readonly fileName: string
  /** Current YAML text of the active profile patch. */
  readonly content: string
  /** Whether the stored file currently fails YAML or patch-sequence validation. */
  readonly corrupted?: boolean
  /** Validation diagnostic when `corrupted` is true. */
  readonly diagnostic?: string
  /** Available checkpoints newest first. */
  readonly checkpoints?: readonly SettingsDocumentCheckpoint[]
}

/** Confirmation that edited profile configuration text was validated and applied. */
export interface SettingsDocumentSaveValue {
  readonly saved: true
  /** Updated checkpoint list after automatic pre-save backup. */
  readonly checkpoints?: readonly SettingsDocumentCheckpoint[]
}

/** Result of creating a manual configuration checkpoint on the Host. */
export interface SettingsDocumentCheckpointValue {
  /** Newly recorded checkpoint metadata. */
  readonly checkpoint: SettingsDocumentCheckpoint
  /** Updated checkpoint list newest first. */
  readonly checkpoints: readonly SettingsDocumentCheckpoint[]
}

/** Result of deleting a recorded configuration checkpoint on the Host. */
export interface SettingsDocumentCheckpointDeleteValue {
  readonly deleted: true
  /** Updated checkpoint list newest first. */
  readonly checkpoints: readonly SettingsDocumentCheckpoint[]
}

/** One adapter-owned reasoning effort for an exact model route. */
export interface ModelReasoningEffort {
  readonly id: string
  readonly name: string
  readonly description?: string
}

/** Selectable reasoning metadata for one exact model route. */
export interface ModelReasoning {
  readonly efforts: readonly ModelReasoningEffort[]
  readonly defaultEffort?: string
}

/** One model displayed inside its provider group. */
export interface ModelCatalogModel {
  readonly id: string
  readonly name: string
  readonly description?: string
  readonly reasoning?: ModelReasoning
  /** Provider-authored label shown beside the name; display data only. */
  readonly badge?: LlmModelBadge
}

/** One provider and its successfully loaded model catalog. */
export interface ModelProviderGroup {
  /** True when the adapter reports a custom inference origin. No endpoint address is exposed. */
  readonly customEndpoint?: true
  readonly id: string
  readonly name: string
  readonly models: readonly ModelCatalogModel[]
}

/** One provider whose model catalog lookup failed. */
export interface ModelCatalogFailure {
  readonly id: string
  readonly name: string
  readonly message: string
}

/** Exact model route saved as the deployment default. */
export interface ModelCatalogSelection {
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: string
}

/** Host-generation model catalog and the default used by unconfigured Sessions. */
export interface ModelCatalog {
  readonly default: ModelCatalogSelection
  /** Tasks that offer model selection in this profile. Absent without the auxiliary service. */
  readonly auxiliarySlots?: readonly AuxiliarySlotDescriptor[]
  /** Automatic selection for these listings, 'primary' for fallback, or null when discovery failed. */
  readonly auxiliaryAutomatic?: ModelCatalogSelection | 'primary' | null
  /** Provider routes with at least one currently available catalog model. */
  readonly routableProviders: readonly string[]
  readonly groups: readonly ModelProviderGroup[]
  readonly failures: readonly ModelCatalogFailure[]
}
