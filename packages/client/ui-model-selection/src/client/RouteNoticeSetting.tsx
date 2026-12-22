/** General Settings control for model route notices. */
import { useState } from 'react'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { PreferenceControlRow, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'

/** Live preference and its revision-checked writer. */
export interface RouteNoticeSettingInjected {
  hooks: { noticePreference: ObservableSnapshot<ConfigFormSnapshot<{ modelRouteNotices: boolean }>> }
  /** @param enabled - Whether to display route notices. @returns Whether the setting was saved. */
  save(enabled: boolean): Promise<boolean>
}

/** @param props - Settings form and localized controls. @returns The model notice switch when settings are available. */
export function RouteNoticeSetting({ useNoticePreference, save, t }:
  PropsRuntime<'settings.general.item'> & PropsLocale<'model'> & InjectFace<RouteNoticeSettingInjected>) {
  const form = useNoticePreference(value => value)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!form.value) return null
  return <PreferenceControlRow title={t('route.title')} description={t('route.description')}
    feedback={failed ? t('route.failed') : undefined}>
    <Switch label={t('route.title')} checked={form.value.modelRouteNotices} disabled={busy || !form.writable}
      onChange={(enabled) => {
        setFailed(false)
        setBusy(true)
        void save(enabled).then((ok) => { setFailed(!ok) }, () => { setFailed(true) }).finally(() => { setBusy(false) })
      }} />
  </PreferenceControlRow>
}
