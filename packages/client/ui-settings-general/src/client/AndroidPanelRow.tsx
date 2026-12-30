/** Native Android settings switches and action entries mounted inside General Settings. */
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, PreferenceControlRow, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SettingsKey } from './locales.ts'

/** Live Android shell preferences pushed over the local `DshuPanels` WebMessage channel. */
export interface AndroidSettingsState {
  fullSwipe: boolean
  wakeLock: boolean
  wakeLockAvailable: boolean
}

/** Switch keys exposed from the local Android shell into General Settings. */
export type AndroidSwitchKey = 'fullSwipe' | 'wakeLock'

/** Action keys forwarded to the local Android shell from General Settings. */
export type AndroidActionKey =
  | 'update'
  | 'storage'
  | 'keepalive'
  | 'connect'
  | 'shortcuts'
  | 'about'
  | 'repair'
  | 'stop'

/** Injected props for one native Android boolean switch row. */
export interface AndroidSwitchRowInjected {
  setting: AndroidSwitchKey
  titleKey: SettingsKey
  descriptionKey: SettingsKey
  hooks: { androidSettings: ObservableSnapshot<AndroidSettingsState | null> }
  setEnabled(enabled: boolean): void
}

/**
 * Render a General Settings switch backed by the local Android shell.
 * @param props - Native preference snapshot, localized copy keys and write callback.
 * @returns One switch whose checked state reflects native confirmation.
 */
export function AndroidSwitchRow({ setting, titleKey, descriptionKey, useAndroidSettings, setEnabled, t }:
  PropsRuntime<'settings.general.item'> & PropsLocale<'settings'> & InjectFace<AndroidSwitchRowInjected>) {
  const state = useAndroidSettings(value => value)
  const title = t(titleKey)
  const checked = state?.[setting] === true
  const disabled = state === null || (setting === 'wakeLock' && !state.wakeLockAvailable)
  return <PreferenceControlRow title={title} description={t(descriptionKey)}
    feedback={state === null ? t('android.unavailable') : undefined}>
    <Switch label={title} checked={checked} disabled={disabled} onChange={setEnabled} />
  </PreferenceControlRow>
}

/** Injected props for one native Android action row. */
export interface AndroidActionRowInjected {
  titleKey: SettingsKey
  descriptionKey: SettingsKey
  actionLabelKey: SettingsKey
  run: () => void
}

/**
 * Render a General Settings row that opens a local Android native dialog or tool.
 * @param props - Localized copy keys and native action callback.
 * @returns One preference row with an outline action button.
 */
export function AndroidActionRow({ titleKey, descriptionKey, actionLabelKey, run, t }:
  PropsRuntime<'settings.general.item'> & PropsLocale<'settings'> & AndroidActionRowInjected) {
  return <PreferenceControlRow title={t(titleKey)} description={t(descriptionKey)}>
    <Button variant="outline" onClick={run}>{t(actionLabelKey)}</Button>
  </PreferenceControlRow>
}
