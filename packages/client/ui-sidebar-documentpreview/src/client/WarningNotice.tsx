/** Shared toolbar warning trigger and non-modal anchored details list. */
import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, IconCloseOutlineRegular, IconWarningTriangleOutlineRegular, Modal, OVERLAY_EXIT_MS, Tooltip, useDismissOnOutsidePointer, useMobileSheet, useOverlayPresence } from '@deepseek-ai/dsh-client-ui-primitives/client'
import common from './TextPreview.module.css'
import css from './WarningNotice.module.css'

/** Inputs for a toolbar warning button and its CSS-anchored detail popover. */
export interface WarningNoticeProps {
  /** Non-empty detail lines listed inside the popover. */
  readonly items: readonly string[]
  /** Accessible name and tooltip for the toolbar warning button. */
  readonly triggerLabel: string
  /** Heading shown at the top of the popover. */
  readonly title: string
  /** Short explanation rendered above the item count. */
  readonly description: string
  /** Localized summary of the number of listed items. */
  readonly countLabel: string
  /** Accessible name for the popover close button. */
  readonly closeLabel: string
  /** Identifies which preview warning this trigger represents in DOM hooks. */
  readonly marker: 'office-font' | 'pdf-page'
  /** Portal that places the details in the application document's body. */
  readonly Portal: ReturnType<GlobalStandardProps['useDocumentPortal']>
}

/**
 * Render a toolbar warning trigger and an anchored non-modal details list.
 * @param props - non-empty detail items, localized labels, DOM marker, and document portal.
 * @returns the warning button and its anchored details dialog while expanded.
 */
export function WarningNotice({
  items, triggerLabel, title, description, countLabel, closeLabel, marker, Portal,
}: WarningNoticeProps): ReactNode {
  const [open, setOpen] = useState(false)
  const mobileSheet = useMobileSheet()
  const desktopOpen = open && !mobileSheet
  const desktopPresent = useOverlayPresence(desktopOpen, OVERLAY_EXIT_MS.dialog)
  const anchor = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  const anchorName = `--dsh-warning-notice-${id.replace(/[^\w-]/g, '')}`
  useDismissOnOutsidePointer(anchor, desktopOpen, () => { setOpen(false) }, panel)
  const closeDetails = useCallback((): void => {
    setOpen(false)
    anchor.current?.querySelector('button')?.focus()
  }, [])
  useLayoutEffect(() => {
    if (!desktopOpen) return
    panel.current?.focus()
  }, [desktopOpen])
  return <>
    <Tooltip label={triggerLabel} side="bottom" delayMs={500} disabled={open}>
      <span ref={anchor} style={{ anchorName }} className={css.anchor}
        data-office-font-warning={marker === 'office-font' ? '' : undefined}
        data-pdf-page-warning={marker === 'pdf-page' ? '' : undefined}>
        <button type="button" className={clsx(common.tool, css.warning)} aria-label={triggerLabel}
          aria-expanded={open} aria-controls={open ? id : undefined} aria-haspopup="dialog"
          onClick={() => { setOpen(value => !value) }}>
          <IconWarningTriangleOutlineRegular />
        </button>
      </span>
    </Tooltip>
    {mobileSheet ? (
      <Modal
        open={open}
        mobileSheet
        onClose={closeDetails}
        title={title}
        description={description}
        closeLabel={closeLabel}
      >
        <p className={css.count}>{countLabel}</p>
        <ul className={css.items}>{items.map(item => <li key={item}>{item}</li>)}</ul>
      </Modal>
    ) : desktopPresent && <Portal><div ref={panel} id={id} role={desktopOpen ? 'dialog' : undefined}
      aria-labelledby={desktopOpen ? `${id}-title` : undefined}
      aria-describedby={desktopOpen ? `${id}-description` : undefined}
      aria-hidden={!desktopOpen || undefined}
      inert={!desktopOpen}
      data-exiting={!desktopOpen || undefined}
      tabIndex={-1} className={css.panel}
      style={{ positionAnchor: anchorName }}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeDetails() } }}
      onBlur={(event) => {
        if (event.relatedTarget !== null && !event.currentTarget.contains(event.relatedTarget)
          && !anchor.current?.contains(event.relatedTarget)) setOpen(false)
      }}>
      <div className={css.panelHeader}>
        <h3 id={`${id}-title`}>{title}</h3>
        <Button size="sm" aria-label={closeLabel} onClick={closeDetails} icon={<IconCloseOutlineRegular />} />
      </div>
      <p id={`${id}-description`} className={css.description}>{description}</p>
      <p className={css.count}>{countLabel}</p>
      <ul className={css.items}>{items.map(item => <li key={item}>{item}</li>)}</ul>
    </div></Portal>}
  </>
}
