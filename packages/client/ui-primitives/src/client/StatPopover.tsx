/** Click-open statistics panel using the shared placement, dismissal and menu material. */
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useAnchoredPosition } from './useAnchoredPosition.ts'
import { useDismissOnOutsidePointer } from './useDismissOnOutsidePointer.ts'
import { MenuSurface } from './MenuSurface.tsx'
import { Modal } from './Modal.tsx'
import { useMobileSheet } from './useMobileSheet.ts'
import { useOverlayPresence } from './useOverlayPresence.ts'
import { useModalLayer } from './useModalLayer.ts'
import { focusWithoutRing } from './focus.ts'
import css from './StatPopover.module.css'

/**
 * Render a footer reading whose viewport-fitting details return focus to their trigger.
 * Presents as a bottom sheet on touch phones and short landscape viewports, and as an
 * anchored floating panel on tablets and desktop.
 * @param props - Localized reading, panel title, decorative icon and details.
 * @returns Clickable reading and its keyboard-accessible details.
 */
export function StatPopover({ label, title, icon, children, onOpen }: {
  label: string
  title: string
  icon: ReactNode
  children: ReactNode
  onOpen?: () => void
}) {
  const [open, setOpen] = useState(false)
  const mobileSheet = useMobileSheet()
  const present = useOverlayPresence(open && !mobileSheet)
  const root = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const position = useAnchoredPosition({ open: present, anchorRef: root, panelRef: panel, side: 'top', gap: 8, margin: 12 })
  useDismissOnOutsidePointer(root, open && !mobileSheet, setOpen, panel)
  useModalLayer(panel, open && !mobileSheet && position !== null, () => { setOpen(false) })
  return <span ref={root} className={css.root}>
    <button type="button" className={css.trigger} aria-label={`${title}: ${label}`} title={open || mobileSheet ? undefined : `${title}: ${label}`}
      aria-haspopup="dialog" aria-expanded={open}
      onClick={(event) => {
        const control = event.currentTarget
        if (!open && control.ownerDocument.activeElement !== control) focusWithoutRing(control, { preventScroll: true })
        if (!open) onOpen?.()
        setOpen(value => !value)
      }}>{icon}<span>{label}</span></button>
    {mobileSheet ? (
      <Modal open={open} onClose={() => { setOpen(false) }} headless mobileSheet title={title} className={css.sheet ?? ''}>
        <div className={css.sheetBody}>
          <div className={css.sheetHead}>
            <span className={css.sheetTitle}>{icon}<span>{title}</span></span>
            <span className={css.sheetReading}>{label}</span>
          </div>
          {children}
        </div>
      </Modal>
    ) : present && createPortal(<MenuSurface ref={panel} tabIndex={-1} className={css.panel} role={open ? 'dialog' : undefined} aria-modal={open || undefined} aria-label={title}
      inert={!open} aria-hidden={!open || undefined} data-exiting={!open || undefined}
      style={position ?? { visibility: 'hidden', left: 0, top: 0 }}>
      <h3 className={css.title}>{title}</h3>{children}
    </MenuSurface>, document.body)}
  </span>
}
