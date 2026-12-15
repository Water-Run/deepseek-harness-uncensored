/** Profile-owned opt-in for connected device information. @module */
import { useState, useSyncExternalStore } from 'react'
import { PreferenceControlRow, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'

/** Render the switch for an owner with write access to the activation entry.
 * @param props - Live settings form and local labels.
 * @returns The device management preference when the Host supports it.
 */
export function DeviceManagement({ form, t }: PropsLocale<'remoteConnection'> & { form: ConfigForm<{ enabled: boolean }> }) {
  const state = useSyncExternalStore(listener => form.subscribe(listener), () => form.getSnapshot())
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!state.writable || !state.value) return null
  const change = async (enabled: boolean): Promise<void> => {
    setBusy(true)
    setFailed(false)
    try {
      setFailed(!await form.set('enabled', enabled))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return <PreferenceControlRow title={t('deviceManagement')} description={t('deviceDescription')}
    feedback={failed ? t('deviceWriteFailed') : undefined}>
    <Switch checked={state.value.enabled} disabled={busy} label={t('deviceManagement')}
      onChange={(enabled) => { void change(enabled) }} />
  </PreferenceControlRow>
}
