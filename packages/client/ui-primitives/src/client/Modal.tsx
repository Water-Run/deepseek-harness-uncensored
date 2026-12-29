import { useLayoutEffect, useRef } from 'react'
import type { KeyboardEventHandler, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import { IconChevronLeftOutlineRegular, IconCloseOutlineRegular, IconWarningOutlineRegular } from './icons/index.tsx'
import { useModalLayer } from './useModalLayer.ts'
import { useMobileFullscreen, useMobileSheet, useSheetSwipeDismiss } from './useMobileSheet.ts'
import { useOverlayPresence } from './useOverlayPresence.ts'
import css from './Modal.module.css'

interface ModalBaseProps {
  open: boolean
  onClose: () => void
  title: string
  tone?: 'warning'
  description?: string
  children?: ReactNode
  footer?: ReactNode
  className?: string
  contentClassName?: string
  compactHeight?: boolean
  shortcutModal?: string
  onKeyDownCapture?: KeyboardEventHandler<HTMLDivElement>
  backdropBlur?: boolean
  enter?: 'rise' | 'fade'
  /** Present as a bottom-anchored sheet on narrow/short touch screens; tablets and desktop stay centered. */
  mobileSheet?: boolean
  /** Fill the viewport edge-to-edge on phone viewports (<= 600px); tablets and desktop stay centered. */
  mobileFullscreen?: boolean
}

type ModalProps = ModalBaseProps & (
  | { headless: true; closeLabel?: never }
  | { headless?: false; closeLabel: string }
)

/**
 * Render a centered, body-portaled modal over a blurred page mask.
 * Reopening retained exit paint restores foreground order before focus ownership.
 * @param props.open - whether the dialog is showing.
 * @param props.onClose - application close command, Escape, or mask click; while a menu is open inside the
 * dialog, Escape belongs to that menu first.
 * @param props.title - dialog heading (aria-label in every mode).
 * @param props.tone - warning adds an amber title icon and compact title-to-body spacing; ignored for headless dialogs.
 * @param props.closeLabel - localized accessible close-button label.
 * @param props.description - optional supporting sentence under the title.
 * @param props.children - dialog body; mark its initial-focus control with
 * data-modal-autofocus instead of React autoFocus to preserve return focus.
 * @param props.footer - action row (Cancel / Create).
 * @param props.contentClassName - optional class for a scrollable content region.
 * @param props.compactHeight - prioritize input and actions over supporting copy when the viewport is short.
 * @param props.backdropBlur - disable when the caller already blurs the page; defaults to true.
 * @param props.enter - entrance motion: "rise" lifts and scales the card, sized for a
 * narrow dialog; "fade" only fades, so a card wide enough for the 3% scale to read as a
 * 28px jump opts out. Defaults to "rise".
 * @param props.shortcutModal - command scope allowed by shortcut owners; unnamed
 * dialogs block application commands unless their owner allows the "other" scope.
 * @param props.headless - render children directly in the card (no default
 * header/close/body chrome); mask, card, Escape, and aria-label remain.
 * @param props.onKeyDownCapture - handle a nested dialog's keys before the document Escape listeners.
 * @param props.mobileSheet - dock as a bottom sheet on phone/short-landscape touch viewports.
 * @param props.mobileFullscreen - expand edge-to-edge on phone viewports (<= 600px).
 * @returns The overlay tree, retained inert for a 120 ms exit after closing; reduced motion removes it immediately.
 */
export function Modal({
  open, onClose, title, closeLabel, description, children, footer, className, contentClassName,
  onKeyDownCapture, headless = false, compactHeight = false, backdropBlur = true, shortcutModal, tone, enter = 'rise',
  mobileSheet = false, mobileFullscreen = false,
}: ModalProps) {
  const dialog = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const present = useOverlayPresence(open)
  const mobileFullscreenActive = useMobileFullscreen() && mobileFullscreen
  const mobileSheetActive = useMobileSheet() && mobileSheet && !mobileFullscreenActive
  const sheetSwipe = useSheetSwipeDismiss({ enabled: mobileSheetActive && open, onClose, sheetRef: dialog })
  useLayoutEffect(() => {
    const element = root.current
    // Reopened exit paint must regain DOM order before keyboard ownership and focus.
    if (open && element !== null && element.parentElement?.lastElementChild !== element) {
      element.parentElement?.append(element)
    }
  }, [open])
  useModalLayer(dialog, open, onClose)

  if (!present) return null

  return createPortal((
    <div ref={root} className={css.root} role="presentation" inert={!open} aria-hidden={!open || undefined} data-exiting={!open || undefined} onKeyDownCapture={onKeyDownCapture}>
      <div className={css.mask} style={backdropBlur ? undefined : { backdropFilter: 'none' }} aria-hidden="true" onClick={onClose} />
      <div
        ref={dialog}
        tabIndex={-1}
        data-shortcut-modal={shortcutModal}
        data-enter={enter}
        data-compact-height={compactHeight || undefined}
        data-mobile-sheet-modal={mobileSheet ? 'true' : undefined}
        data-mobile-sheet-active={mobileSheetActive ? 'true' : undefined}
        data-mobile-fullscreen-modal={mobileFullscreen ? 'true' : undefined}
        data-mobile-fullscreen-active={mobileFullscreenActive ? 'true' : undefined}
        className={clsx(css.dialog, !headless && tone === 'warning' && css.warning, className)}
        role={open ? 'dialog' : undefined}
        aria-modal={open || undefined}
        aria-label={title}
      >
        {mobileSheetActive && (
          <div className={css.sheetHandle} data-sheet-drag="" aria-hidden="true" {...sheetSwipe}>
            <span className={css.sheetGrip} />
          </div>
        )}
        {headless
          ? children
          : (
            <>
              <div className={clsx(css.content, contentClassName)}>
                <div className={css.header} {...(mobileSheetActive ? sheetSwipe : undefined)}>
                  {mobileFullscreenActive && (
                    <button type="button" className={css.mobileBack} aria-label={closeLabel} onClick={onClose}>
                      <IconChevronLeftOutlineRegular size={18} />
                    </button>
                  )}
                  <h2 className={css.title}>
                    {tone === 'warning' && <IconWarningOutlineRegular size={18} className={css.warningIcon} aria-hidden="true" />}
                    {title}
                  </h2>
                  {!mobileFullscreenActive && (
                    <button type="button" className={css.close} aria-label={closeLabel} onClick={onClose}>
                      <IconCloseOutlineRegular size={14} />
                    </button>
                  )}
                </div>
                {description !== undefined && description !== '' && (
                  <p className={css.description}>{description}</p>
                )}
                {children !== undefined && <div className={css.body}>{children}</div>}
              </div>
              {footer !== undefined && <div className={css.footer}>{footer}</div>}
            </>
          )}
      </div>
    </div>
  ), document.body)
}
