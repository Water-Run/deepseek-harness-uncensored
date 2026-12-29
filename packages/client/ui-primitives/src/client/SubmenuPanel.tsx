/** Portaled child menu presentation; interaction state belongs to useMenuSubmenu. */
import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import { menuHoverAllowed, type useMenuSubmenu } from './useMenuSubmenu.ts'
import { menuIconColumns, MenuRow, renderMenuDecoration } from './MenuRow.tsx'
import { IconChevronLeftOutlineRegular } from './icons/index.tsx'
import { MenuSurface } from './MenuSurface.tsx'
import css from './Menu.module.css'

/** Name the parent card anchor, and hide the child card until its layout is known. */
function anchors(submenu: ReturnType<typeof useMenuSubmenu>, hidden: boolean, mobileSheet: boolean): CSSProperties & Record<`--dsh-submenu-${string}`, string> {
  return {
    ...(mobileSheet ? {} : { '--dsh-submenu-parent': submenu.parentAnchor }),
    ...hidden ? { visibility: 'hidden' } : {},
  }
}

/** Render one child list with a non-selecting back row in single-page placement.
 * @param props - active entry, submenu operations, and shared row presentation options.
 * @returns a body portal that preserves child DOM identity across placement changes.
 */
export function SubmenuPanel({
  entry, submenu, compact, dense, contextual, mobileSheet = false, backLabel, onSelect, onClose, afterSelection,
}: {
  entry: NonNullable<ReturnType<typeof useMenuSubmenu>['entry']>
  submenu: ReturnType<typeof useMenuSubmenu>
  compact: boolean
  dense: boolean
  contextual: boolean
  mobileSheet?: boolean
  backLabel: ReactNode
  onSelect: ((id: string) => void) | undefined
  onClose: () => void
  afterSelection: () => void
}) {
  const columns = menuIconColumns(entry.submenu, contextual)
  return createPortal(<MenuSurface ref={submenu.panelRef} compact={compact}
    className={clsx(css.submenu, css.scrollable, dense && css.denseList, compact && css.compactList, mobileSheet && css.mobileSheet)}
    style={anchors(submenu, submenu.hidden, mobileSheet)}
    data-mobile-sheet={mobileSheet ? 'true' : undefined}
    data-submenu-layout={submenu.measured ? submenu.page ? 'page' : 'side' : undefined}
    data-contextual={contextual ? '' : undefined} role="menu" onPointerEnter={submenu.cancelClose}
    onPointerLeave={(event) => { if (menuHoverAllowed(event)) submenu.leave() }}
    onContextMenu={contextual ? (event) => { event.preventDefault(); event.stopPropagation(); onClose() } : undefined}
    onClick={(event) => { event.stopPropagation(); afterSelection() }}>
    {mobileSheet && <div className={css.sheetChrome}><div className={css.sheetHandle} aria-hidden="true" /></div>}
    {submenu.page && <>
      <MenuRow data-menu-back="" icon={<IconChevronLeftOutlineRegular className={css.check} />}
        onClick={submenu.returnToParent}>{backLabel}</MenuRow>
      <div className={css.separator} role="separator" />
    </>}
    <div className={css.viewport} role="presentation">
      {entry.submenu.map(sub => 'type' in sub ? renderMenuDecoration(sub)
        : <MenuRow key={sub.id} icon={sub.icon} reserveIcon={columns.has(sub)} disabled={sub.disabled}
          danger={sub.danger} shortcut={sub.shortcut} onClick={() => { onSelect?.(sub.id) }}>{sub.label}</MenuRow>)}
    </div>
  </MenuSurface>, document.body)
}
