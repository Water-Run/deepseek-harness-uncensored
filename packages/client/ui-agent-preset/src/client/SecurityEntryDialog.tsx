/** First-entry confirmation dialog for a new Security conversation. */
import { useRef, useState } from 'react'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SecurityEntryDialogState, SecurityEntryFailure, SecurityEntrySnapshot } from './security-entry-controller.ts'
import css from './SecurityEntryDialog.module.css'

/** Host operations and shared state supplied by the mode UI owner. */
export interface SecurityEntryDialogInjected {
  hooks: {
    /** Dialog snapshot bound by the renderer as useSecurityEntry. */
    securityEntry: SnapshotStore<SecurityEntrySnapshot>
  }
  /** Submit the typed declaration; the Host compares normalized character widths. */
  confirm(declaration: string): void
  /** Close without granting the acknowledgement. */
  cancel(): void
  /** Start a fresh reading interval for the same conversation. */
  retry(): void
}

/** Props assembled by the overlay renderer. */
export type SecurityEntryDialogProps = PropsRuntime<'shell.overlay'> & PropsLocale<'settings.agentPreset'> & InjectFace<SecurityEntryDialogInjected>

/**
 * Render the confirmation for the current dialog snapshot.
 * @param props - Snapshot hook, actions and localized text.
 * @returns null while no confirmation is open.
 */
export function SecurityEntryDialog(props: SecurityEntryDialogProps) {
  const snapshot = props.useSecurityEntry(value => value)
  const dialog = snapshot.dialog
  const retained = useRef<SecurityEntryDialogState | null>(null)
  const seq = useRef(0)
  const wasOpen = useRef(false)
  if (dialog !== null) {
    if (!wasOpen.current) seq.current += 1
    retained.current = dialog
  }
  wasOpen.current = dialog !== null
  if (retained.current === null) return null
  return <SecurityEntryDialogView key={String(seq.current)} open={dialog !== null} dialog={retained.current} {...props} />
}

interface ViewProps extends SecurityEntryDialogProps {
  readonly open: boolean
  readonly dialog: SecurityEntryDialogState
}

const ERROR_KEYS = {
  declaration: 'securityEntry.error.declaration',
  disconnected: 'securityEntry.error.disconnected',
  expired: 'securityEntry.error.expired',
  failed: 'securityEntry.error.failed',
} as const satisfies Record<SecurityEntryFailure, string>

function SecurityEntryDialogView({ open, dialog, confirm, cancel, retry, t }: ViewProps) {
  const [declaration, setDeclaration] = useState('')
  const [composing, setComposing] = useState(false)
  const challenge = dialog.challenge
  const [lastChallengeId, setLastChallengeId] = useState(challenge?.id)
  if (challenge?.id !== lastChallengeId) {
    setLastChallengeId(challenge?.id)
    setDeclaration('')
    setComposing(false)
  }
  const expected = (challenge?.declaration ?? '').normalize('NFKC')
  const typed = declaration.normalize('NFKC').trim()
  const matches = typed !== '' && typed === expected
  const inputState = typed === '' ? 'empty' : composing || expected.startsWith(typed) ? 'progress' : 'error'
  const ready = challenge !== null && dialog.remaining === 0
  const retryable = challenge === null
  /* v8 ignore next 3 -- close behavior is asserted through the footer and Escape gate. */
  const close = (): void => {
    if (!dialog.busy) cancel()
  }
  return <Modal
    open={open}
    mobileFullscreen
    onClose={close}
    title={t('securityEntry.title')}
    closeLabel={t('close')}
    className={css.dialog as string}
    contentClassName={css.content as string}
    footer={<>
      <Button variant="outline" disabled={dialog.busy} onClick={cancel}>{t('securityEntry.cancel')}</Button>
      {retryable
        ? <Button variant="primary" disabled={dialog.busy} onClick={retry}>{t('securityEntry.retry')}</Button>
        : <Button variant="primary" disabled={dialog.busy || composing || !ready || !matches}
          onClick={() => { confirm(declaration) }}>
          {dialog.remaining > 0 ? t('securityEntry.countdown', { seconds: String(dialog.remaining) }) : t('securityEntry.confirm')}
        </Button>}
    </>}
  >
    <div className={css.body}>
      <p className={css.lead}>{t('securityEntry.responsibility')}</p>
      <p className={css.scope}>{t('securityEntry.scope')}</p>
      {dialog.error === null ? null : <p role="alert" className={css.error}>{t(ERROR_KEYS[dialog.error])}</p>}
      {challenge === null
        ? <p className={css.note}>{dialog.busy ? t('securityEntry.loading') : t('securityEntry.retryHint')}</p>
        : <div className={css.confirmation} aria-live="polite">
          <p className={css.countdown}>{dialog.remaining > 0
            ? t('securityEntry.countdown', { seconds: String(dialog.remaining) })
            : t('securityEntry.ready')}</p>
          <p className={css.declarationLabel}>{t('securityEntry.declarationLabel')}</p>
          <div className={css.inputFrame}>
            {typed !== '' && !composing && expected.startsWith(typed) && !matches
              ? <div className={css.remaining} aria-hidden="true"><span>{declaration}</span>{challenge.declaration.slice(typed.length)}</div>
              : null}
            <textarea
              className={css.input}
              placeholder={challenge.declaration}
              data-state={inputState}
              aria-invalid={inputState === 'error' || undefined}
              disabled={dialog.busy}
              data-modal-autofocus
              aria-label={t('securityEntry.declarationLabel')}
              aria-describedby="security-entry-declaration-hint"
              rows={2}
              value={declaration}
              onChange={(event) => { setDeclaration(event.currentTarget.value) }}
              onCompositionStart={() => { setComposing(true) }}
              onCompositionEnd={() => { setComposing(false) }}
            />
          </div>
          <p id="security-entry-declaration-hint" className={inputState === 'error' ? css.error : css.hint}>
            {t(inputState === 'error' ? 'securityEntry.error.declaration' : 'securityEntry.declarationHint')}
          </p>
        </div>}
    </div>
  </Modal>
}
