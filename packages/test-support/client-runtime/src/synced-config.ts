/** Synced-Config fixture shared by Client tests that build a plugin's config view from plain values. */
import type { SyncedConfig } from '@deepseek-ai/dsh-client-config/types'
import type { Volatile } from '@deepseek-ai/cordis'

/** Fields of one plugin's shared Config that carry volatile values, as plain fixture values. */
export type SyncedConfigValues<C> = Partial<{
  [K in keyof C as NonNullable<C[K]> extends Volatile<unknown> ? K : never]:
  NonNullable<C[K]> extends Volatile<infer V> ? V : never
}>

/**
 * Build the synced view of one plugin activation from plain field values.
 * Every supplied field is fixed for the lifetime of the fixture and never
 * invalidates; an omitted field reads `undefined`, which is the value the Host
 * withholds for fields a browser build cannot read yet.
 * @param values - resolved values of the fields the caller reads.
 * @returns a Synced Config object carrying one stable reference per field.
 */
export function syncedConfig<C>(values: SyncedConfigValues<C> = {}): SyncedConfig<C> {
  const view: object = Object.create(null) as object
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(view, key, {
      enumerable: true,
      value: { get: () => value, getSnapshot: () => value, subscribe: () => () => {} },
    })
  }
  return view as SyncedConfig<C>
}
