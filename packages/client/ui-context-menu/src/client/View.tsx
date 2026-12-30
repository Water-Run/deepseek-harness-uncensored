/** Shared Web renderer for Client menu contributions. */
import { Menu, Toast } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsStore, PropsRenderSlots, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { Shortcuts, ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { createMenuStore } from './store.ts'
import type { ContextMenuTarget, MenuActionView } from './types.ts'
import { isContextMenuTrigger } from './external-trigger.ts'

/** Derive a concise localized sheet heading for mobile bottom-sheet context menus. */
function sheetTitleFor(
  target: ContextMenuTarget | null,
  trigger: HTMLElement | null | undefined,
  fallback: string,
): string {
  if (target !== null) {
    const value: object = target.value
    if ('displayTitle' in value && typeof value.displayTitle === 'string' && value.displayTitle.trim() !== '') {
      return value.displayTitle.trim()
    }
    if ('name' in value && typeof value.name === 'string' && value.name.trim() !== '') {
      return value.name.trim()
    }
    if ('tab' in value && value.tab !== null && typeof value.tab === 'object'
      && 'title' in value.tab && typeof value.tab.title === 'string' && value.tab.title.trim() !== '') {
      return value.tab.title.trim()
    }
  }
  const triggerLabel = trigger?.getAttribute('aria-label')?.trim() ?? ''
  return triggerLabel !== '' ? triggerLabel : fallback
}

/**
 * @param actions - plain presentation.
 * @param catalog - effective user shortcuts.
 * @param renderSlot - owner-authorized keyed icon renderer.
 * @returns Existing Menu entries.
 */
export function menuEntries(
  actions: readonly MenuActionView[], catalog: readonly ShortcutCatalogEntry[],
  renderSlot: PropsRenderSlots<'contextMenu.icon'>['renderSlot'],
): MenuEntry[] {
  return actions.flatMap((action) => {
    const shortcut = catalog.find(entry => entry.id === action.commandId)
    const item: MenuEntry = { id: action.id, label: action.label,
      ...(shortcut === undefined ? {} : { shortcut }),
      ...(action.disabled === undefined ? {} : { disabled: action.disabled }),
      ...(action.danger === undefined ? {} : { danger: action.danger }),
      ...(action.icon === undefined ? {} : {
        icon: renderSlot('contextMenu.icon', { icon: action.icon }, { entryKey: action.icon.key }),
      }),
      ...(action.children === undefined ? {} : { submenu: menuEntries(action.children, catalog, renderSlot) }),
    }
    return action.separatorBefore ? [{ type: 'separator', id: `${action.id}:separator` }, item] : [item]
  })
}

/** Shared overlay callbacks. */
export interface MenuOverlayInjected {
  hooks: { catalog: Shortcuts['catalog'] }
  close: () => void
  returnFocus?: () => HTMLElement | null
  select: (id: string) => void
}
type Props = PropsStore<ReturnType<typeof createMenuStore>>
  & PropsRenderSlots<'contextMenu.content' | 'contextMenu.icon'> & InjectFace<MenuOverlayInjected> & PropsLocale<'contextMenu'>

/** @param props - registered state, target-specific legacy rows, and actions. @returns one menu and persistent feedback. */
export function MenuOverlay({ useStore, actions, renderSlot, close, select, returnFocus, useCatalog, t }: Props) {
  const catalog = useCatalog(value => value)
  const { target, point, items, notice, occurrence, closing, replacing } = useStore(s => s)
  const sheetTitle = sheetTitleFor(target, returnFocus?.(), t('actions'))
  return <>
    <Menu key={occurrence} open={target !== null} anchor={null} portal autoFocus contextual returnFocus={returnFocus}
      submenuBackLabel={t('back')} sheetTitle={sheetTitle} sheetCloseLabel={t('close')}
      isExternalTrigger={isContextMenuTrigger}
      exiting={closing ? replacing ? 'replace' : 'dismiss' : undefined}
      anchorPoint={point}
      items={menuEntries(items.filter(item => !item.afterContent), catalog, renderSlot)}
      footer={menuEntries(items.filter(item => item.afterContent), catalog, renderSlot)} onClose={close} onSelect={select}>
      {target !== null && renderSlot('contextMenu.content', { target, dismiss: close }, { entryKey: target.kind })}
    </Menu>
    {notice !== null && <Toast key={notice.id} text={notice.text}
      {...notice.action === undefined ? {} : { actions: [notice.action] }}
      {...notice.success ? { tone: 'success' as const } : {}} onDone={() => { actions.notify(null) }} />}
  </>
}
