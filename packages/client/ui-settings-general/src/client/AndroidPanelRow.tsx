/** Local Android panel toggles, reflecting the result after native close confirmations. */
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { PreferenceControlRow, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'

/** Native panel visibility. Development always stays available. */
export interface PanelChoice {
  terminal: boolean
  files: boolean
}

/** The local Android activity owns persistence and any unsaved-work prompt. */
export interface PanelRowInjected {
  panel: keyof PanelChoice
  hooks: { panelPreferences: ObservableSnapshot<PanelChoice | null> }
  setPanel(enabled: boolean): void
}

/**
 * @param props - Native preference snapshot, requested panel and translated copy.
 * @returns One switch whose value changes only on a native update.
 */
export function AndroidPanelRow({ panel, usePanelPreferences, setPanel, t }:
  PropsRuntime<'settings.general.item'> & PropsLocale<'settings'> & InjectFace<PanelRowInjected>) {
  const enabled = usePanelPreferences(value => value?.[panel])
  const title = t(`android.${panel}`)
  return <PreferenceControlRow title={title} description={t(`android.${panel}Description`)}
    feedback={enabled === undefined ? t('android.unavailable') : undefined}>
    <Switch label={title} checked={enabled === true} disabled={enabled === undefined} onChange={setPanel} />
  </PreferenceControlRow>
}
