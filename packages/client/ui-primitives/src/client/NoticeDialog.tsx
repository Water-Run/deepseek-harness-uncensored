import { Button } from './Button.tsx'
import { Modal } from './Modal.tsx'
import css from './NoticeDialog.module.css'

/** Copy for a blocking notice that names what it is about and requires an explicit choice. */
export interface NoticeDialogCopy {
  /** Dialog heading, also its accessible name. */
  readonly title: string
  /** Accessible label of the dialog's close button. */
  readonly closeLabel: string
  /** The notice's own wording, shown verbatim. */
  readonly description: string
  /** Phrases inside `description` the dialog emphasizes; a phrase the text lacks is skipped. */
  readonly emphasis: readonly string[]
  /** Label of the row that names what the notice is about. */
  readonly targetLabel: string
  /** The choice that leaves the current state untouched. */
  readonly cancelLabel: string
  /** The choice that accepts the notice and proceeds. */
  readonly confirmLabel: string
}

/** One run of the description: plain text, or an emphasized phrase. */
interface Segment {
  readonly text: string
  readonly strong: boolean
}

/** Cut `text` at the earliest occurrence of any phrase, so each match becomes its own segment. */
function splitEmphasis(text: string, phrases: readonly string[]): Segment[] {
  const segments: Segment[] = []
  let rest = text
  while (rest.length > 0) {
    let at = -1
    let phrase = ''
    for (const candidate of phrases) {
      if (candidate.length === 0) continue
      const index = rest.indexOf(candidate)
      if (index !== -1 && (at === -1 || index < at)) {
        at = index
        phrase = candidate
      }
    }
    if (at === -1) {
      segments.push({ text: rest, strong: false })
      break
    }
    if (at > 0) segments.push({ text: rest.slice(0, at), strong: false })
    segments.push({ text: phrase, strong: true })
    rest = rest.slice(at + phrase.length)
  }
  return segments
}

/**
 * Render a blocking notice over the page: the wording, the thing it is about,
 * and a cancel/confirm pair. Cancel is the initial focus, so a keystroke
 * carried over from the surface underneath never accepts the notice.
 * @param props.open - whether the dialog is showing.
 * @param props.copy - the notice's localized copy.
 * @param props.targetName - the name of what the notice is about.
 * @param props.targetRoute - the route or channel that name belongs to.
 * @param props.onCancel - leave the state untouched and close.
 * @param props.onConfirm - accept the notice and proceed.
 * @returns the dialog, or nothing while closed.
 */
export function NoticeDialog({ open, copy, targetName, targetRoute, onCancel, onConfirm }: {
  open: boolean
  copy: NoticeDialogCopy
  targetName: string
  targetRoute?: string | undefined
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <Modal
      open={open}
      mobileSheet
      onClose={onCancel}
      tone="warning"
      title={copy.title}
      closeLabel={copy.closeLabel}
      footer={(
        <>
          <Button variant="outline" data-modal-autofocus onClick={onCancel}>{copy.cancelLabel}</Button>
          <Button variant="primary" onClick={onConfirm}>{copy.confirmLabel}</Button>
        </>
      )}
    >
      <div className={css.body}>
        <p className={css.text}>
          {splitEmphasis(copy.description, copy.emphasis).map((segment, index) => (
            segment.strong
              ? <strong key={index}>{segment.text}</strong>
              : <span key={index}>{segment.text}</span>
          ))}
        </p>
        <div className={css.target}>
          <span className={css.targetLabel}>{copy.targetLabel}</span>
          <span className={css.targetValue}>
            <strong>{targetName}</strong>
            {targetRoute === undefined ? null : <span className={css.targetRoute}>{targetRoute}</span>}
          </span>
        </div>
      </div>
    </Modal>
  )
}
