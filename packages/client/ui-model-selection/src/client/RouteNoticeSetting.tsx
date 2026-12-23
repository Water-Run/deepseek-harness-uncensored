/** General Settings control for model route notices. */
import { useState } from 'react'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Modal, PreferenceControlRow, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'

/** Live preference and its revision-checked writer. */
export interface RouteNoticeSettingInjected {
  hooks: { noticePreference: ObservableSnapshot<ConfigFormSnapshot<{ modelRouteNotices: boolean }>> }
  /** @param enabled - Whether to display route notices. @returns Whether the setting was saved. */
  save(enabled: boolean): Promise<boolean>
}

/**
 * The panel and General settings share one preference and one pending write.
 * @param props - Settings form and localized controls.
 * @returns Model compatibility details and the notice preference when settings are available.
 */
export function RouteNoticeSetting({ useNoticePreference, save, t }:
  PropsRuntime<'settings.general.item'> & PropsLocale<'model'> & InjectFace<RouteNoticeSettingInjected>) {
  const form = useNoticePreference(value => value)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)
  if (!form.value) return null
  const version = process.env.DSH_CLIENT_PURGE_VERSION
  const feedback = failed ? t('route.failed') : undefined
  const toggle = <Switch label={t('route.title')} checked={form.value.modelRouteNotices} disabled={busy || !form.writable}
    onChange={(enabled) => {
      setFailed(false)
      setBusy(true)
      void save(enabled).then((ok) => { setFailed(!ok) }, () => { setFailed(true) }).finally(() => { setBusy(false) })
    }} />
  return <>
    <PreferenceControlRow title={t('route.title')} description={t('route.description')} feedback={feedback}>
      <Button size="sm" variant="ghost" aria-haspopup="dialog" onClick={() => { setOpen(true) }}>{t('route.panel')}</Button>
      {toggle}
    </PreferenceControlRow>
    <Modal open={open} onClose={() => { setOpen(false) }} title={t('route.panel')} closeLabel={t('route.close')}
      description={t('route.scope')}>
      {version !== undefined && <p>{t('route.version', { version })}</p>}
      <PreferenceControlRow title={t('route.title')} description={t('route.preference')} feedback={feedback}>
        {toggle}
      </PreferenceControlRow>
    </Modal>
  </>
}
