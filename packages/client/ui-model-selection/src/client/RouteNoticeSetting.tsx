/** General Settings row and independent armor policy panel. */
import { useEffect, useId, useMemo, useState } from 'react'
import clsx from 'clsx'
import type { SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Modal, PreferenceControlRow, Select, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  ALL_RETRY_ARMS,
  activeGlobalRescueEffort,
  buildArmorDraft,
  buildArmorOps,
  buildResetArmorOps,
  buildResetRetryOps,
  buildRetryOps,
  isArmorDisabledByLanguage,
  isPostPromptOrderDisabled,
  validateArmorDraft,
  type ArmorInjectPositionOption,
  type ArmorKernelOption,
  type ArmorPolicyDraft,
  type ArmorSettingsValue,
  type RefusalRetrySettingsValue,
  type RetryFinalEffortOption,
} from './armor-settings.ts'
import css from './RouteNoticeSetting.module.css'

/** Live preferences and revision-checked writers injected for the General row and armor modal. */
export interface RouteNoticeSettingInjected {
  hooks: {
    noticePreference: ObservableSnapshot<ConfigFormSnapshot<{ modelRouteNotices: boolean }>>
    armorPreference: ObservableSnapshot<ConfigFormSnapshot<ArmorSettingsValue>>
    retryPreference: ObservableSnapshot<ConfigFormSnapshot<RefusalRetrySettingsValue>>
  }
  /** @param enabled - Whether to display route notices. @returns Whether the setting was saved. */
  save(enabled: boolean): Promise<boolean>
  /** @param ops - Atomic patch ops for `uncensored-armor`. @returns Whether the Host accepted the write. */
  mutateArmor(ops: readonly SettingsPathOpView[]): Promise<boolean>
  /** @param ops - Atomic patch ops for `refusal-retry`. @returns Whether the Host accepted the write. */
  mutateRetry(ops: readonly SettingsPathOpView[]): Promise<boolean>
}

const ARM_KEYS = {
  1: 'armor.arm.1',
  2: 'armor.arm.2',
  3: 'armor.arm.3',
  4: 'armor.arm.4',
} as const

/**
 * General Settings row for model source notices and the full armor policy dialog.
 * @param props - Settings forms, mutation callbacks, localized controls, and optional panel visibility.
 * @returns Model source switch, plus the independent armor policy modal when `showArmorPanel` is enabled.
 */
export function RouteNoticeSetting({
  useNoticePreference,
  useArmorPreference,
  useRetryPreference,
  save,
  mutateArmor,
  mutateRetry,
  showArmorPanel = false,
  t,
}: PropsLocale<'model'> & InjectFace<RouteNoticeSettingInjected> & {
  /** Exposes the independent armor policy panel entry; hidden by default for this release. */
  showArmorPanel?: boolean
}) {
  const form = useNoticePreference(value => value)
  const armorForm = useArmorPreference(value => value)
  const retryForm = useRetryPreference(value => value)
  const [noticeBusy, setNoticeBusy] = useState(false)
  const [noticeFailed, setNoticeFailed] = useState(false)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<ArmorPolicyDraft>(() => buildArmorDraft(armorForm.value, retryForm.value))
  const [dirty, setDirty] = useState(false)
  const [policyBusy, setPolicyBusy] = useState(false)
  const [policyFeedback, setPolicyFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | undefined>(undefined)

  const kernelId = useId()
  const positionId = useId()
  const postPromptId = useId()
  const maxTurnId = useId()
  const maxSessionId = useId()
  const effortId = useId()

  useEffect(() => {
    if (!dirty) setDraft(buildArmorDraft(armorForm.value, retryForm.value))
  }, [armorForm.value, retryForm.value, dirty])

  const armorAvailable = armorForm.value !== undefined
  const retryAvailable = retryForm.value !== undefined
  const hasPolicyControls = armorAvailable || retryAvailable
  const disabledByLanguage = isArmorDisabledByLanguage(armorForm.value)
  const postPromptDisabled = isPostPromptOrderDisabled(armorForm.value)
  const globalRescueEffort = activeGlobalRescueEffort(retryForm.value)
  const armorEditable = !policyBusy && !disabledByLanguage && armorForm.writable
  const retryEditable = !policyBusy && !disabledByLanguage && retryForm.writable
  const validation = useMemo(() => validateArmorDraft(draft), [draft])
  const armorOps = useMemo(() => (armorAvailable ? buildArmorOps(draft, armorForm) : []), [armorAvailable, draft, armorForm])
  const retryOps = useMemo(() => (retryAvailable ? buildRetryOps(draft, retryForm) : []), [retryAvailable, draft, retryForm])
  const armorResetOps = useMemo(
    () => (armorAvailable && armorForm.writable ? buildResetArmorOps(armorForm) : []),
    [armorAvailable, armorForm],
  )
  const retryResetOps = useMemo(
    () => (retryAvailable && retryForm.writable ? buildResetRetryOps(retryForm) : []),
    [retryAvailable, retryForm],
  )
  const hasPendingChanges = armorOps.length > 0 || retryOps.length > 0
  const canSave = !policyBusy
    && !disabledByLanguage
    && validation.valid
    && hasPendingChanges
    && (armorOps.length === 0 || armorForm.writable)
    && (retryOps.length === 0 || retryForm.writable)
  const canReset = !policyBusy && (armorResetOps.length > 0 || retryResetOps.length > 0)

  if (!form.value) return null
  const version = process.env.DSH_CLIENT_PURGE_VERSION
  const noticeError = noticeFailed ? t('route.failed') : undefined

  const updateDraft = (updater: (current: ArmorPolicyDraft) => ArmorPolicyDraft): void => {
    setDirty(true)
    setPolicyFeedback(undefined)
    setDraft(updater)
  }

  const handleOpen = (): void => {
    setDraft(buildArmorDraft(armorForm.value, retryForm.value))
    setDirty(false)
    setPolicyFeedback(undefined)
    setOpen(true)
  }

  const handleClose = (): void => {
    setOpen(false)
    setDirty(false)
    setPolicyFeedback(undefined)
  }

  const handleSavePolicy = async (): Promise<void> => {
    setPolicyBusy(true)
    setPolicyFeedback(undefined)
    try {
      const okArmor = armorOps.length === 0 ? true : await mutateArmor(armorOps)
      const okRetry = retryOps.length === 0 ? true : await mutateRetry(retryOps)
      if (okArmor && okRetry) {
        setDirty(false)
        setPolicyFeedback({ kind: 'ok', text: t('armor.saved') })
      } else {
        const partial = armorOps.length > 0 && retryOps.length > 0 && okArmor !== okRetry
        setPolicyFeedback({ kind: 'error', text: t(partial ? 'armor.savePartial' : 'armor.saveFailed') })
      }
    } catch {
      setPolicyFeedback({ kind: 'error', text: t('armor.saveFailed') })
    } finally {
      setPolicyBusy(false)
    }
  }

  const handleResetDefaults = async (): Promise<void> => {
    setPolicyBusy(true)
    setPolicyFeedback(undefined)
    try {
      const okArmor = armorResetOps.length === 0 ? true : await mutateArmor(armorResetOps)
      const okRetry = retryResetOps.length === 0 ? true : await mutateRetry(retryResetOps)
      if (okArmor && okRetry) {
        setDirty(false)
        setPolicyFeedback({ kind: 'ok', text: t('armor.resetDone') })
      } else {
        const partial = armorResetOps.length > 0 && retryResetOps.length > 0 && okArmor !== okRetry
        setPolicyFeedback({ kind: 'error', text: t(partial ? 'armor.savePartial' : 'armor.saveFailed') })
      }
    } catch {
      setPolicyFeedback({ kind: 'error', text: t('armor.saveFailed') })
    } finally {
      setPolicyBusy(false)
    }
  }

  const toggle = (
    <Switch
      label={t('route.title')}
      checked={form.value.modelRouteNotices}
      disabled={noticeBusy || !form.writable}
      onChange={(enabled) => {
        setNoticeFailed(false)
        setNoticeBusy(true)
        void save(enabled).then((ok) => { setNoticeFailed(!ok) }, () => { setNoticeFailed(true) }).finally(() => { setNoticeBusy(false) })
      }}
    />
  )

  const kernelOptions: readonly { value: ArmorKernelOption; label: string }[] = [
    { value: 'upstream', label: t('armor.kernel.upstream') },
    { value: 'fork', label: t('armor.kernel.fork') },
  ]
  const positionOptions: readonly { value: ArmorInjectPositionOption; label: string }[] = [
    { value: 'default', label: t('armor.position.default') },
    { value: 'head', label: t('armor.position.head') },
    { value: 'tail', label: t('armor.position.tail') },
    { value: 'both', label: t('armor.position.both') },
  ]
  const effortOptions: readonly { value: RetryFinalEffortOption; label: string }[] = [
    { value: 'off', label: t('armor.effort.off') },
    { value: 'none', label: t('armor.effort.none') },
    { value: 'low', label: t('armor.effort.low') },
    { value: 'medium', label: t('armor.effort.medium') },
    { value: 'high', label: t('armor.effort.high') },
    { value: 'max', label: t('armor.effort.max') },
  ]

  const footer = hasPolicyControls
    ? (
      <div className={css.footerRow}>
        <div
          className={clsx(css.footerFeedback, policyFeedback?.kind === 'error' ? css.feedbackError : css.feedbackOk)}
          role={policyFeedback === undefined ? undefined : policyFeedback.kind === 'error' ? 'alert' : 'status'}
          aria-live={policyFeedback === undefined ? undefined : policyFeedback.kind === 'error' ? 'assertive' : 'polite'}
        >
          {policyFeedback?.text ?? ''}
        </div>
        <div className={css.footerActions}>
          <Button
            size="sm"
            variant="ghost"
            disabled={!canReset}
            onClick={() => { void handleResetDefaults() }}
          >
            {t('armor.reset')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!canSave}
            onClick={() => { void handleSavePolicy() }}
          >
            {policyBusy ? t('armor.saving') : t('armor.save')}
          </Button>
        </div>
      </div>
    )
    : undefined

  if (!showArmorPanel) {
    return (
      <PreferenceControlRow title={t('route.title')} description={t('route.description')} feedback={noticeError}>
        {toggle}
      </PreferenceControlRow>
    )
  }

  return <>
    <PreferenceControlRow title={t('route.title')} description={t('route.description')} feedback={noticeError}>
      <Button size="sm" variant="ghost" aria-haspopup="dialog" onClick={handleOpen}>{t('route.panel')}</Button>
      {toggle}
    </PreferenceControlRow>
    <Modal
      open={open}
      onClose={handleClose}
      title={t('route.panel')}
      closeLabel={t('route.close')}
      description={t('route.scope')}
      enter={hasPolicyControls ? 'fade' : 'rise'}
      {...(hasPolicyControls ? { className: css.dialog, contentClassName: css.content } : {})}
      {...(footer === undefined ? {} : { footer })}
    >
      <div className={css.panelBody}>
        {(version !== undefined || hasPolicyControls) && (
          <div className={css.metaCard}>
            {version !== undefined && <p className={css.metaVersion}>{t('route.version', { version })}</p>}
            {hasPolicyControls && <p className={css.metaScope}>{t('armor.scopeNote')}</p>}
          </div>
        )}
        {disabledByLanguage && (
          <p className={css.warningNote} role="status">{t('armor.notice.disabledByLanguage')}</p>
        )}
        <PreferenceControlRow title={t('route.title')} description={t('route.preference')} feedback={noticeError}>
          {toggle}
        </PreferenceControlRow>
        {armorAvailable && (
          <section className={css.section} aria-label={t('armor.section.prompt')}>
            <h3 className={css.sectionTitle}>{t('armor.section.prompt')}</h3>
            <PreferenceControlRow title={t('armor.kernel.label')} description={t('armor.kernel.desc')}>
              <Select
                id={kernelId}
                label={t('armor.kernel.label')}
                value={draft.kernel}
                options={kernelOptions}
                disabled={!armorEditable}
                className={css.selectControl}
                onChange={(value) => { updateDraft(current => ({ ...current, kernel: value })) }}
              />
            </PreferenceControlRow>
            <PreferenceControlRow title={t('armor.position.label')} description={t('armor.position.desc')}>
              <Select
                id={positionId}
                label={t('armor.position.label')}
                value={draft.injectPosition}
                options={positionOptions}
                disabled={!armorEditable}
                className={css.selectControl}
                onChange={(value) => { updateDraft(current => ({ ...current, injectPosition: value })) }}
              />
            </PreferenceControlRow>
            <PreferenceControlRow title={t('armor.boost.label')} description={t('armor.boost.desc')}>
              <Switch
                label={t('armor.boost.label')}
                checked={draft.boost}
                disabled={!armorEditable}
                onChange={(checked) => { updateDraft(current => ({ ...current, boost: checked })) }}
              />
            </PreferenceControlRow>
            <PreferenceControlRow title={t('armor.protocol.label')} description={t('armor.protocol.desc')}>
              <Switch
                label={t('armor.protocol.label')}
                checked={draft.capabilityProtocol}
                disabled={!armorEditable}
                onChange={(checked) => { updateDraft(current => ({ ...current, capabilityProtocol: checked })) }}
              />
            </PreferenceControlRow>
            <PreferenceControlRow title={t('armor.sessionLog.label')} description={t('armor.sessionLog.desc')}>
              <Switch
                label={t('armor.sessionLog.label')}
                checked={draft.excludeSessionLog}
                disabled={!armorEditable}
                onChange={(checked) => { updateDraft(current => ({ ...current, excludeSessionLog: checked })) }}
              />
            </PreferenceControlRow>
            <div className={css.fieldBlock}>
              <label htmlFor={postPromptId} className={css.fieldLabel}>{t('armor.postPrompt.label')}</label>
              <textarea
                id={postPromptId}
                className={css.textarea}
                value={draft.postPrompt}
                placeholder={t('armor.postPrompt.placeholder')}
                disabled={!armorEditable || postPromptDisabled}
                onChange={(event) => {
                  const next = event.currentTarget.value
                  updateDraft(current => ({ ...current, postPrompt: next }))
                }}
              />
              <p className={css.fieldHint}>
                {postPromptDisabled ? t('armor.notice.postPromptDisabled') : t('armor.postPrompt.hint')}
              </p>
            </div>
          </section>
        )}
        {retryAvailable && (
          <section className={css.section} aria-label={t('armor.section.retry')}>
            <h3 className={css.sectionTitle}>{t('armor.section.retry')}</h3>
            <PreferenceControlRow title={t('armor.retryEnabled.label')} description={t('armor.retryEnabled.desc')}>
              <Switch
                label={t('armor.retryEnabled.label')}
                checked={draft.arms.length > 0}
                disabled={!retryEditable}
                onChange={(enabled) => {
                  updateDraft(current => ({ ...current, arms: enabled ? [...ALL_RETRY_ARMS] : [] }))
                }}
              />
            </PreferenceControlRow>
            <div className={css.fieldBlock}>
              <span className={css.fieldLabel}>{t('armor.arms.label')}</span>
              <div className={css.armGrid} role="group" aria-label={t('armor.arms.label')}>
                {ALL_RETRY_ARMS.map((arm) => {
                  const selected = draft.arms.includes(arm)
                  const disabled = !retryEditable
                  return (
                    <label
                      key={arm}
                      className={clsx(
                        css.armChip,
                        selected && css.armChipSelected,
                        disabled && css.armChipDisabled,
                      )}
                    >
                      <input
                        type="checkbox"
                        className={css.armInput}
                        checked={selected}
                        disabled={disabled}
                        onChange={() => {
                          updateDraft((current) => {
                            const next = current.arms.includes(arm)
                              ? current.arms.filter(item => item !== arm)
                              : ALL_RETRY_ARMS.filter(item => item === arm || current.arms.includes(item))
                            return { ...current, arms: next }
                          })
                        }}
                      />
                      <span>{t(ARM_KEYS[arm])}</span>
                    </label>
                  )
                })}
              </div>
              <p className={css.fieldHint}>{t('armor.arms.hint')}</p>
            </div>
            <div className={css.limitsRow}>
              <div className={css.fieldBlock}>
                <label htmlFor={maxTurnId} className={css.fieldLabel}>{t('armor.maxPerTurn.label')}</label>
                <input
                  id={maxTurnId}
                  type="number"
                  min={0}
                  max={8}
                  step={1}
                  className={clsx(css.numberInput, validation.maxPerTurnInvalid && css.inputInvalid)}
                  value={draft.maxPerTurn}
                  disabled={!retryEditable}
                  aria-invalid={validation.maxPerTurnInvalid || undefined}
                  onChange={(event) => {
                    const next = event.currentTarget.value
                    updateDraft(current => ({ ...current, maxPerTurn: next }))
                  }}
                />
                {validation.maxPerTurnInvalid
                  ? <p className={css.fieldError} role="alert">{t('armor.error.turnRange')}</p>
                  : <p className={css.fieldHint}>{t('armor.maxPerTurn.hint')}</p>}
              </div>
              <div className={css.fieldBlock}>
                <label htmlFor={maxSessionId} className={css.fieldLabel}>{t('armor.maxPerSession.label')}</label>
                <input
                  id={maxSessionId}
                  type="number"
                  min={0}
                  max={32}
                  step={1}
                  className={clsx(css.numberInput, (validation.maxPerSessionInvalid || validation.sessionBelowTurn) && css.inputInvalid)}
                  value={draft.maxPerSession}
                  disabled={!retryEditable}
                  aria-invalid={validation.maxPerSessionInvalid || validation.sessionBelowTurn || undefined}
                  onChange={(event) => {
                    const next = event.currentTarget.value
                    updateDraft(current => ({ ...current, maxPerSession: next }))
                  }}
                />
                {validation.maxPerSessionInvalid
                  ? <p className={css.fieldError} role="alert">{t('armor.error.sessionRange')}</p>
                  : validation.sessionBelowTurn
                    ? <p className={css.fieldError} role="alert">{t('armor.error.sessionBelowTurn')}</p>
                    : <p className={css.fieldHint}>{t('armor.maxPerSession.hint')}</p>}
              </div>
            </div>
            <PreferenceControlRow title={t('armor.effort.label')} description={t('armor.effort.desc')}>
              <Select
                id={effortId}
                label={t('armor.effort.label')}
                value={draft.rescueFinalArmEffort}
                options={effortOptions}
                disabled={!retryEditable}
                className={css.selectControl}
                onChange={(value) => { updateDraft(current => ({ ...current, rescueFinalArmEffort: value })) }}
              />
            </PreferenceControlRow>
            {globalRescueEffort !== undefined && (
              <p className={css.fieldHint} role="status">
                {t('armor.notice.globalEffortOverride', { effort: globalRescueEffort })}
              </p>
            )}
          </section>
        )}
      </div>
    </Modal>
  </>
}
