/** A multiline action with its own draft, a single submission at a time and local error feedback. */
import { useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { Button } from './Button.tsx'
import { isCompositionKey } from './keyboard-composition.ts'
import { Modal } from './Modal.tsx'
import css from './TextActionDialog.module.css'

interface TextActionDialogProps {
  open: boolean
  title: string
  description: string
  closeLabel: string
  cancelLabel: string
  submitLabel: string
  inputLabel: string
  placeholder?: string
  value: string
  onChange: (value: string) => void
  disabled: boolean
  failure: string
  onSubmit: () => Promise<string | undefined>
  onDismiss: () => void
  onSuccess: () => void
  children?: ReactNode
}

/**
 * Render a compact trigger that opens a dialog and can indicate a saved value.
 * @param props - Localized label, leading glyph, availability, selection state and open action.
 * @returns The trigger button.
 */
export function TextActionButton({ label, icon, disabled, active, onClick }: {
  label: string
  icon: ReactNode
  disabled: boolean
  active?: boolean
  onClick: () => void
}) {
  return <Button variant="outline" size="sm" className={css.trigger} data-active={active || undefined}
    icon={icon} aria-haspopup="dialog" disabled={disabled} onClick={onClick}>{label}</Button>
}

/**
 * Submit from the primary button or Ctrl/Cmd+Enter. Plain Enter inserts a newline.
 * @param props - Controlled text, localized copy, optional fields and submission callbacks.
 * @param props.onSubmit - Resolve with a visible error to keep the dialog open, or undefined on success.
 * @returns The modal and its in-place feedback.
 */
export function TextActionDialog({
  open, title, description, closeLabel, cancelLabel, submitLabel, inputLabel, placeholder, value, onChange,
  disabled, failure, onSubmit, onDismiss, onSuccess, children,
}: TextActionDialogProps) {
  const busy = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  function dismiss() {
    if (busy.current) return
    setError(undefined)
    onDismiss()
  }
  async function commit() {
    if (disabled || !open || busy.current) return
    busy.current = true
    setPending(true)
    setError(undefined)
    let issue: string | undefined
    try {
      issue = await onSubmit()
    } catch {
      issue = failure
    } finally {
      busy.current = false
      setPending(false)
    }
    if (issue === undefined) onSuccess()
    else setError(issue)
  }
  return <Modal compactHeight mobileSheet open={open} title={title} description={description} closeLabel={closeLabel} onClose={dismiss}
    className={clsx(css.dialog)} contentClassName={clsx(css.content)}
    footer={<>
      <Button disabled={pending} onClick={dismiss}>{cancelLabel}</Button>
      <Button variant="primary" disabled={disabled || pending} aria-busy={pending}
        onClick={() => { void commit() }}>{submitLabel}</Button>
    </>}>
    <div className={css.form}>
      <textarea className={css.text} data-modal-autofocus aria-label={inputLabel} placeholder={placeholder}
        value={value} readOnly={pending} rows={4}
        onChange={(event) => { setError(undefined); onChange(event.currentTarget.value) }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.repeat || isCompositionKey(event.nativeEvent)) return
          event.preventDefault()
          event.stopPropagation()
          void commit()
        }} />
      {children !== undefined && <fieldset className={css.fields} disabled={pending}>{children}</fieldset>}
    </div>
    {error !== undefined && <div role="alert" className={css.error}>{error}</div>}
  </Modal>
}
