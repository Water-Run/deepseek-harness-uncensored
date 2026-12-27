/** Provider, language, and external-service disclosure on the Plugins page. */
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import { useEffect, useId } from 'react'
import type { TranslationProvider } from '@deepseek-ai/dsh-experimental-translator/types'
import { Button, Select, SettingsForm, SettingsValueField, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { NS, formLabels } from './locales.ts'
import type { TranslationFormInjected } from './preferences-form.ts'
import css from './Translation.module.css'

/** Settings snapshots and explicit refresh callback supplied by the Host mirror. */
export interface TranslationSettingsInjected extends TranslationFormInjected {
  hooks: TranslationFormInjected['hooks'] & { availableProviders: HostObservable<readonly TranslationProvider[]> }
  /** Refresh available translation services without sending reasoning or starting inference. */
  refreshProviders: () => void
}

export type TranslationSettingsProps = PropsRuntime<'plugins.bundle.config'> & PropsLocale<typeof NS> & InjectFace<TranslationSettingsInjected>

function providerLabel(provider: string, t: TranslationSettingsProps['t']): string {
  switch (provider) {
    case 'bing': return t('bing')
    case 'google': return t('google')
    case 'llm': return t('selectedModel')
    default: return provider
  }
}

/**
 * Show what the draft service receives, possible charges, and when model settings apply.
 * @param props - current draft fields, accepted-value metadata, and save actions.
 * @returns the bundle's translation preferences.
 */
export function TranslationSettings(props: TranslationSettingsProps) {
  const { t } = props
  const providerId = useId(), languageId = useId()
  const state = props.useTranslationForm(value => value)
  const availableProviders = props.useAvailableProviders(value => value)
  useEffect(() => { props.refreshProviders() }, [props.refreshProviders])
  const missingProvider = state.provider.text !== '' && !availableProviders.some(provider => provider === state.provider.text)
  const previewModel = state.provider.text === 'llm'
  const showModelHint = state.savedProvider !== 'llm' && availableProviders.includes('llm')
  const modelHintId = `${providerId}-message`
  const disabled = !state.writable || state.saving
  return <SettingsForm labels={formLabels(t)} state={state} onSave={props.save} onDiscard={props.discard}>
    <p className={css.notice}>{t('privacy')}</p>
    <p className={css.notice}>{t(previewModel ? 'modelNotice' : 'anonymousNotice')}</p>
    <div className={css.field}>
      <div className={css.toolbar}>
        <label htmlFor={providerId}>{t('provider')}</label>
        {state.provider.overridden && <><Tag tone="neutral">{t('overridden')}</Tag>
          <Button size="sm" disabled={disabled} onClick={() => { props.resetField('provider') }}>{t('reset')}</Button></>}
      </div>
      <Select id={providerId} label={t('provider')} value={state.provider.text} disabled={disabled}
        invalid={state.provider.invalid} descriptionId={showModelHint ? modelHintId : undefined}
        options={[
          ...missingProvider ? [{
            value: state.provider.text, disabled: true,
            label: t('providerUnavailableOption', { provider: providerLabel(state.provider.text, t) }),
          }] : [],
          ...availableProviders.map(provider => ({ value: provider, label: providerLabel(provider, t) })),
        ]}
        onChange={(value) => { props.edit('provider', value) }}
      />
      {showModelHint && <p id={modelHintId} className={css.notice}>{t('modelHint', { selectedModel: t('selectedModel') })}</p>}
      {state.provider.invalid && <p role="status">{t('invalidProvider')}</p>}
      {missingProvider && !state.provider.invalid && <p role="status" className={css.notice}>{t('providerUnavailable')}</p>}
    </div>
    <SettingsValueField id={languageId} label={t('targetLanguage')} hint={t('targetLanguageHint')}
      {...state.targetLanguage} overriddenLabel={t('overridden')} resetLabel={t('reset')} invalidLabel={t('invalidLanguage')}
      disabled={disabled} onEdit={(value) => { props.edit('targetLanguage', value) }} onReset={() => { props.resetField('targetLanguage') }} />
  </SettingsForm>
}
