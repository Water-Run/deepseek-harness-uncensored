/** General Settings switch governing runtime environment background prompts (including Android PRoot Fedora). */
import { useState } from 'react'
import { PreferenceControlRow, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'

/** Slice of the `prompt-appends` settings namespace owned by this General row. */
export interface EnvironmentPromptFormValue {
  readonly environmentPrompt?: boolean
}

/** Observed configuration state and writer supplied by the General Settings plugin. */
export interface EnvironmentPromptRowInjected {
  hooks: { environmentPrompt: ObservableSnapshot<ConfigFormSnapshot<EnvironmentPromptFormValue>> }
  setEnabled(enabled: boolean): Promise<boolean>
}

/**
 * Render the runtime environment prompt toggle in General Settings.
 * Stays hidden when the connected Host does not mount `prompt-appends`.
 * @param props - config-form snapshot, writer, and localized copy.
 * @returns the General Settings preference row, or null when unavailable.
 */
export function EnvironmentPromptRow({ useEnvironmentPrompt, setEnabled, t }:
  PropsRuntime<'settings.general.item'> & PropsLocale<'settings'> & InjectFace<EnvironmentPromptRowInjected>) {
  const snapshot = useEnvironmentPrompt(value => value)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (snapshot.status === 'unavailable') return null
  const enabled = snapshot.value?.environmentPrompt ?? true
  const disabled = busy || snapshot.status !== 'ready' || !snapshot.writable
  return <PreferenceControlRow
    title={t('environmentPrompt.title')}
    description={t('environmentPrompt.description')}
    feedback={failed ? t('environmentPrompt.error') : undefined}
  >
    <Switch
      checked={enabled}
      disabled={disabled}
      label={t('environmentPrompt.title')}
      onChange={(next) => {
        setFailed(false)
        setBusy(true)
        void setEnabled(next)
          .then((accepted) => { if (!accepted) setFailed(true) })
          .catch(() => { setFailed(true) })
          .finally(() => { setBusy(false) })
      }}
    />
  </PreferenceControlRow>
}
