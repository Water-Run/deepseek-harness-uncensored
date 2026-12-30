/**
 * ModelSelect: the composer's named model seat (`conversation.input.model`).
 * Two-level selection per figma 496:26454's MenuDropdown: the root menu is
 * the Model / Effort row pair (label + current value + a right chevron),
 * each drilling into its own list — the provider-grouped model list over
 * the shared directory, and the effort levels. With teamwork enabled, the
 * trigger shows the Team icon before the effort or beside the placeholder
 * when the saved model is absent from the catalog.
 * Model catalogs above four entries show search, which retains focus while
 * ↑/↓ cycle the highlighted result; Enter and Tab accept it. Smaller model
 * catalogs, root panes, and effort panes move focus between rows. Escape and Shift+Tab leave a drilled pane first and otherwise close
 * back to the trigger. A drilled pane focuses the current effort or model
 * search field. Provider headings paint their background only while pinned
 * by scrolling. Clearing a query restores the full list and search focus.
 * Selecting restores trigger focus without a ring until the trigger loses focus
 * or the menu reopens. Mobile devices restore button focus when opening or
 * drilling; model search takes focus only after explicit user input.
 * Model names match a case-insensitive ordered subsequence
 * within each provider group, ranked by
 * prefix, alignment score, then catalog order. Returning to the root pane
 * hands focus back to the cell that opened it. Data and submission ride the
 * same per-session ModelDirectory as the /model popup; exact-model reasoning
 * metadata and the selected effort come from the Host rather than a
 * client-owned vocabulary. A rejected selection announces through the shared
 * transient Toast anchored to the composer card; the in-menu strip with
 * Retry remains the catalog-load surface. While the directory's pending
 * selection is unsettled, the trigger shows a spinner in place of its
 * chevron, and each row whose value that selection carries shows one in place
 * of its check mark.
 */
import { MenuGroup, MenuSurface, observeStickyMenuGroups } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type ChangeEvent, type CSSProperties, type KeyboardEvent, type FocusEvent,
} from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import type {} from '@deepseek-ai/dsh-agent-team/client'
import type { ModelSelection } from '@deepseek-ai/dsh-api-remotes/client'
import type { ModelProviderGroup, ModelReasoningEffort } from '@deepseek-ai/dsh-api-settings-controller/types'
import {
  IconCheckOutlineRegular, IconChevronDownOutlineRegular, IconChevronLeftOutlineRegular, IconChevronRightOutlineRegular,
  IconCloseFillRegular, IconCloseOutlineRegular, IconDataOutlineRegular, IconWarningOutlineRegular, Input, isMobileDevice,
  ModelSourceBadges, NoticeDialog, OVERLAY_EXIT_MS, rankByName, StateDot, Tag, Toast, useMobileSheet, useOverlayPresence,
  useSheetSwipeDismiss,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ModelLabelOwner, ModelSelectInjected } from './slots.ts'
import css from './ModelSelect.module.css'
import { fenceNoticeCopy, needsFenceConfirmation, sourceBadges } from './source-notice.ts'
import { pickerGroups } from './provider-order.ts'

/** Which pane the dropdown shows: the two-row root or one drilled-in list. */
type Pane = 'root' | 'model' | 'effort'


/** One provider group as the seat renders it: the catalog facts plus the localized provider label. */
type LabelGroup = ModelLabelOwner['provider'] & Pick<ModelProviderGroup, 'customEndpoint'>

/** One visible model row, with what choosing it needs to name and to warn about. */
interface ModelRowChoice {
  readonly provider: string
  readonly model: string
  readonly name: string
  readonly route: string
}

/** One dynamic effort row; undefined means preserve the provider default. */
interface EffortChoice {
  key: string
  effort: string | undefined
  label: string
}

/**
 * Render the composer model seat.
 * @param props - Composer lock, Session hooks, model directory, menu slots and locale.
 * @returns the trigger and, while open, the two-level menu.
 */
export function ModelSelect(
  { locked, available, directory, load, select, resolveText, t, renderSlot, useProjection }:
  ModelSelectInjected & Pick<PropsRuntime<'conversation.input.model'>, 'locked' | 'useProjection'> & PropsLocale<'model'>
    & Omit<PropsRenderSlots<'conversation.input.model.label' | 'conversation.input.model.options' | 'conversation.input.model.teamIcon'>, 'SessionProvider'>,
) {
  const state = useSyncExternalStore(
    fn => directory.subscribe(fn),
    () => directory.getSnapshot(),
  )
  const teamEnabled = useProjection('agentTeam', team => team?.enabled === true)
  const [open, setOpen] = useState(false)
  const [pane, setPane] = useState<Pane>('root')
  const [paneDirection, setPaneDirection] = useState<'initial' | 'forward' | 'back'>('initial')
  const [query, setQuery] = useState('')
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null)
  const [selectionFocus, setSelectionFocus] = useState(false)
  // The in-menu error strip serves catalog loads (its Retry re-runs the
  // load); a rejected SELECTION announces through the transient toast
  // instead, so the strip renders only while the latest failure-capable
  // action was a load.
  const lastActionRef = useRef<'load' | 'select'>('load')
  const [toast, setToast] = useState<{ seq: number; text: string } | null>(null)
  // A fenced model is never selected on the picking gesture alone: the menu
  // closes and the blocking notice decides.
  const [pendingFence, setPendingFence] = useState<{ selection: ModelSelection; name: string; route: string } | null>(null)
  const retainedFence = useRef<{ selection: ModelSelection; name: string; route: string } | null>(null)
  if (pendingFence !== null) retainedFence.current = pendingFence
  const toastSeq = useRef(0)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const groupsRef = useRef<HTMLDivElement | null>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const mobileSheet = useMobileSheet()
  const present = useOverlayPresence(open, mobileSheet ? OVERLAY_EXIT_MS.sheet : OVERLAY_EXIT_MS.menu)
  const closeSheet = useCallback((): void => {
    setOpen(false)
  }, [])
  const sheetSwipe = useSheetSwipeDismiss({ enabled: mobileSheet && open, onClose: closeSheet, sheetRef: menuRef })
  const id = useId()
  const anchorStyle: CSSProperties & Record<'--dsh-model-anchor', string> = {
    '--dsh-model-anchor': `--dsh-model-${id.replaceAll(':', '')}`,
  }

  const accountProviderName = t('provider.account')
  const groups = useMemo(() => pickerGroups(state.groups, accountProviderName).map(group => ({
    ...group, provider: { id: group.id, name: group.name },
  })), [state.groups, accountProviderName])
  const choices = useMemo(() => groups.flatMap(group => group.models.map(model => ({ group, model }))), [groups])
  const showSearch = choices.length > 4
  const filteredGroups = useMemo(() => groups.map(group => ({
    ...group, models: rankByName(group.models, showSearch ? query.trim() : ''),
  })).filter(group => group.models.length > 0), [groups, query, showSearch])
  const visibleModels = useMemo(() => filteredGroups.flatMap(group => group.models.map(model => ({
    provider: group.id, model: model.id, name: model.name, route: group.provider.name,
  }))), [filteredGroups])
  const currentVisibleIndex = visibleModels.findIndex(model =>
    model.provider === state.current?.provider && model.model === state.current.model)
  const activeModelIndex = Math.min(highlightedIndex ?? Math.max(0, currentVisibleIndex), visibleModels.length - 1)
  const selectedIndex = state.current === null
    ? -1
    : choices.findIndex(c => c.group.id === state.current?.provider && c.model.id === state.current.model)
  const currentChoice = choices[selectedIndex]
  const reasoning = currentChoice?.model.reasoning
  const effectiveEffort = state.current?.reasoningEffort ?? reasoning?.defaultEffort
  const effortLabel = currentChoice === undefined
    ? undefined
    : reasoning === undefined
      ? state.retainedEffort
      : effectiveEffort === undefined
        ? t('effort.providerDefault')
        : reasoning.efforts.find(level => level.id === effectiveEffort)?.name ?? effectiveEffort
  const effortChoices = useMemo<readonly EffortChoice[]>(() => {
    if (reasoning === undefined) return []
    return [
      ...reasoning.defaultEffort === undefined
        ? [{ key: 'provider-default', effort: undefined, label: t('effort.providerDefault') }]
        : [],
      ...reasoning.efforts.map((effort: ModelReasoningEffort) => ({
        key: `effort:${effort.id}`,
        effort: effort.id,
        label: effort.name,
      })),
    ]
  }, [reasoning, t])
  const { pending } = state
  const busy = pending !== null

  const reload = (): void => {
    lastActionRef.current = 'load'
    load()
  }

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: MouseEvent | PointerEvent): void => {
      // The portaled card is outside the trigger subtree; check both.
      if (rootRef.current?.contains(event.target as Node) === true) return
      if (menuRef.current?.contains(event.target as Node) === true) return
      setOpen(false)
    }
    const onDocumentEscape = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      event.preventDefault()
      if (pane !== 'root' && currentChoice !== undefined) {
        paneFocus.current = pane
        setPaneDirection('back')
        setPane('root')
      } else {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('mousedown', closeOutside)
    document.addEventListener('keydown', onDocumentEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('mousedown', closeOutside)
      document.removeEventListener('keydown', onDocumentEscape)
    }
  }, [open, pane, currentChoice])

  useLayoutEffect(() => {
    if (!showSearch) {
      setQuery('')
      setHighlightedIndex(null)
    }
  }, [showSearch])

  // Pane switches unmount the focused row; restore focus inside the menu so
  // keyboard navigation remains available.
  const paneFocus = useRef<'drill' | 'model' | 'effort' | null>(null)
  const previousShowSearch = useRef(showSearch)
  useEffect(() => {
    const changedSearchMode = previousShowSearch.current !== showSearch
    previousShowSearch.current = showSearch
    const intent = paneFocus.current ?? (changedSearchMode && pane === 'model' ? 'drill' : null)
    paneFocus.current = null
    if (!open || intent === null) return
    if (intent === 'drill') {
      if (pane === 'model' && showSearch && !isMobileDevice()) {
        searchRef.current?.focus()
        return
      }
      // The checked row is the value in use; a pane without one opens on its
      // first row.
      const checked = menuRef.current?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]:not([disabled])')
      const target = checked ?? itemRefs.current.find(item => item !== null && !item.disabled)
      // Rows a selection in flight disabled cannot take the keyboard; the
      // trigger does, so the card's keys still reach the menu.
      ;(target ?? triggerRef.current)?.focus()
      return
    }
    const cell = itemRefs.current[intent === 'effort' ? 1 : 0]
    ;(cell !== null && cell !== undefined && !cell.disabled ? cell : triggerRef.current)?.focus()
  }, [open, pane, showSearch])

  useEffect(() => {
    const viewport = groupsRef.current
    if (viewport === null) return
    return observeStickyMenuGroups(viewport)
  }, [available, open, pane, filteredGroups])

  useLayoutEffect(() => {
    if (open && pane === 'model' && activeModelIndex >= 0) {
      itemRefs.current[activeModelIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [open, pane, activeModelIndex, visibleModels])

  const changeQuery = useCallback((next: string): void => {
    setQuery(next)
    setHighlightedIndex(0)
  }, [])
  const updateQuery = useCallback((event: ChangeEvent<HTMLInputElement>): void => {
    changeQuery(event.target.value)
  }, [changeQuery])
  const dismissToast = useCallback((): void => { setToast(null) }, [])

  if (!available) return null

  const show = (): void => {
    setSelectionFocus(false)
    triggerRef.current?.focus()
    setQuery('')
    setHighlightedIndex(null)
    if (currentChoice === undefined) paneFocus.current = 'drill'
    setPaneDirection('initial')
    setPane(currentChoice === undefined ? 'model' : 'root')
    setOpen(true)
    reload()
  }

  const close = (restoreFocus = false): void => {
    setOpen(false)
    if (restoreFocus) queueMicrotask(() => { triggerRef.current?.focus() })
  }

  const closeAfterSelection = (): void => {
    setSelectionFocus(true)
    close(true)
  }

  const drill = (next: Pane): void => {
    setQuery('')
    setHighlightedIndex(null)
    paneFocus.current = 'drill'
    setPaneDirection('forward')
    setPane(next)
  }

  /** Leave a drilled pane for the root one, handing the keyboard back to its cell. */
  const back = (from: Exclude<Pane, 'root'>): void => {
    paneFocus.current = from
    setPaneDirection('back')
    setPane('root')
  }

  const moveFocus = (offset: number): void => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>(
      'button[role="menuitem"]:not([disabled]), button[role="menuitemradio"]:not([disabled]), button[role="switch"]:not([disabled])',
    ) ?? [])
    if (items.length === 0) return
    const active = items.findIndex(item => item === document.activeElement)
    // Focus outside the rows (the trigger, which keeps it while the menu
    // opens) enters at the end the step comes from: the first row forward,
    // the last row backward.
    const next = active === -1
      ? (offset > 0 ? 0 : items.length - 1)
      : (active + offset + items.length) % items.length
    items[next]?.focus()
  }

  const onRootKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      // Escape backs out of a drilled pane first, then closes.
      if (pane !== 'root' && currentChoice !== undefined) back(pane)
      else close(true)
      return
    }
    if (!open) return
    if (pane === 'model' && showSearch && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      if (!busy && visibleModels.length > 0) {
        const direction = event.key === 'ArrowDown' ? 1 : -1
        setHighlightedIndex((activeModelIndex + direction + visibleModels.length) % visibleModels.length)
        searchRef.current?.focus()
      }
      return
    }
    if (pane === 'model' && showSearch && event.target instanceof HTMLInputElement
      && (event.key === 'Enter' || (event.key === 'Tab' && !event.shiftKey))) {
      if (event.key === 'Tab' && visibleModels.length === 0) return
      event.preventDefault()
      const highlighted = visibleModels[activeModelIndex]
      if (!busy && highlighted !== undefined) choose(highlighted)
      return
    }
    // Tab settles like Enter and Shift+Tab leaves like Escape, so the menu's
    // keys mean what they mean in the composer. Both are consumed: the card
    // keeps the browser's focus traversal out while it is open.
    if (event.key === 'Tab') {
      if (event.shiftKey) {
        event.preventDefault()
        if (pane !== 'root' && currentChoice !== undefined) back(pane)
        else close(true)
        return
      }
      // Settling activates the row the keyboard is on; with focus still on the
      // trigger, Tab enters the menu at the value in use instead. Any other
      // control inside the card (a retry button) keeps the browser's traversal,
      // so the keystroke stays unconsumed there.
      const focused = document.activeElement
      const rows = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[role="menuitem"]:not([disabled]), button[role="menuitemradio"]:not([disabled]), button[role="switch"]:not([disabled])',
      ) ?? [])
      if (focused instanceof HTMLButtonElement && rows.includes(focused)) {
        event.preventDefault()
        focused.click()
        return
      }
      if (focused !== triggerRef.current) return
      event.preventDefault()
      if (pane === 'model' && showSearch) {
        setHighlightedIndex(null)
        searchRef.current?.focus()
        return
      }
      const checked = menuRef.current?.querySelector<HTMLElement>('[role="menuitemradio"][aria-checked="true"]:not([disabled])')
      ;(checked ?? rows.find(item => !item.disabled))?.focus()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveFocus(event.key === 'ArrowDown' ? 1 : -1)
    }
  }

  const onBlur = (event: FocusEvent<HTMLDivElement>): void => {
    if (event.relatedTarget instanceof Node && (
      rootRef.current?.contains(event.relatedTarget) === true
      || menuRef.current?.contains(event.relatedTarget) === true
    )) return
    close()
  }

  const settleSelection = (result: Awaited<ReturnType<ModelSelectInjected['select']>>): void => {
    if (result === undefined) return
    if (result.ok) {
      if (rootRef.current !== null) closeAfterSelection()
      return
    }
    const { error } = result
    toastSeq.current += 1
    setToast({
      seq: toastSeq.current,
      text: error.code === 'session/writer-held'
        ? t('error.sessionInUse')
        : t('error.action', { message: `${error.code}: ${error.message}` }),
    })
  }

  const submit = (selection: ModelSelection): void => {
    lastActionRef.current = 'select'
    // Disabled option rows cannot retain focus while a selection is pending.
    setSelectionFocus(true)
    triggerRef.current?.focus()
    void select(selection).then(settleSelection)
  }

  const choose = (row: ModelRowChoice): void => {
    if (state.current?.provider === row.provider && state.current.model === row.model) {
      closeAfterSelection()
      return
    }
    const selection: ModelSelection = { provider: row.provider, model: row.model }
    if (needsFenceConfirmation(row.model)) {
      // The menu card floats above a dialog's mask, so it closes first; a
      // cancelled notice leaves the model in use untouched.
      close(true)
      setPendingFence({ selection, name: row.name, route: row.route })
      return
    }
    submit(selection)
  }

  const confirmFence = (): void => {
    const pending = pendingFence
    if (pending === null) return
    setPendingFence(null)
    submit(pending.selection)
  }

  const chooseEffort = (effort: string | undefined): void => {
    if (state.current === null) return
    if (effectiveEffort === effort) {
      closeAfterSelection()
      return
    }
    const selection: ModelSelection = {
      provider: state.current.provider,
      model: state.current.model,
      ...effort === undefined ? {} : { reasoningEffort: effort },
    }
    submit(selection)
  }

  const waiting = currentChoice === undefined && state.status === 'loading'
  const modelLabel = waiting
    ? t('trigger.loading')
    : currentChoice?.model.name
      ?? t('trigger.fallback')
  const showTeam = teamEnabled && !waiting
  const modelsIcon = <IconDataOutlineRegular size={16} />
  const triggerLabel = effortLabel === undefined ? modelLabel : `${modelLabel} · ${effortLabel}`
  const triggerDescription = showTeam ? `${triggerLabel} · ${t('trigger.team')}` : triggerLabel
  let triggerAria: string
  if (waiting) triggerAria = modelLabel
  else if (currentChoice === undefined) triggerAria = showTeam ? triggerDescription : t('trigger.selectAria')
  else if (showTeam || effortLabel === undefined) triggerAria = t('trigger.aria', { model: triggerDescription })
  else triggerAria = t('trigger.ariaEffort', { model: modelLabel, effort: effortLabel })
  const renderModelLabel = (
    group: LabelGroup, model: ModelLabelOwner['model'],
    placement: ModelLabelOwner['placement'], selected: boolean,
  ) => (
    <span className={css.badgedName} data-provider-id={group.id} data-model-id={model.id}>
      <span className={css.badgedNameText}>
        {renderSlot('conversation.input.model.label', {
          provider: group, model, placement, selected,
        }, {
          fallback: model.badge === undefined ? model.name : (
            <span className={css.badgedName}>
              {placement === 'trigger' ? <><Tag className={css.badge} tone={model.badge.tone}>{resolveText(model.badge.text)}</Tag>{' '}</> : null}
              <span className={css.badgedNameText}>{model.name}</span>
              {placement === 'trigger' ? null : <>{' '}<Tag className={css.badge} tone={model.badge.tone}>{resolveText(model.badge.text)}</Tag></>}
            </span>
          ),
        })}
      </span>
      {/* Outside the label slot: a contribution replaces the name, never the source notice. */}
      <ModelSourceBadges badges={sourceBadges(group, model.id, t)} />
    </span>
  )
  let itemIndex = 0
  let modelIndex = 0
  const itemRef = () => {
    const at = itemIndex++
    return (node: HTMLButtonElement | null) => { itemRefs.current[at] = node }
  }

  return (
    <div
      ref={rootRef}
      className={css.root}
      onKeyDown={onRootKeyDown}
      onBlur={onBlur}
      onMouseDown={(event) => {
        // WebKit blurs a focused row before click unless the button's mousedown keeps focus.
        if (event.target instanceof Element && event.target.closest('button') !== null) event.preventDefault()
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={clsx(css.trigger, showTeam && css.teamMode)}
        style={anchorStyle}
        aria-label={triggerAria}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        title={triggerDescription}
        aria-busy={busy}
        data-selection-focus={selectionFocus ? '' : undefined}
        onBlur={() => { setSelectionFocus(false) }}
        disabled={locked}
        onClick={() => {
          if (open) {
            close(true)
          } else {
            show()
          }
        }}
      >
        <span className={css.triggerIcon}>
          {showTeam
            ? renderSlot('conversation.input.model.teamIcon', { size: 16 }, { fallback: modelsIcon })
            : modelsIcon}
        </span>
        <span className={css.triggerLabel}>
          {currentChoice === undefined ? modelLabel : renderModelLabel(currentChoice.group, currentChoice.model, 'trigger', true)}
        </span>
        {showTeam && <span className={css.teamIcon}>{renderSlot('conversation.input.model.teamIcon', { size: 14 })}</span>}
        {effortLabel !== undefined && <span className={css.triggerCaption}>{effortLabel}</span>}
        {busy
          ? <StateDot state="ongoing" />
          : <IconChevronDownOutlineRegular className={clsx(css.chevron, open && css.chevronOpen)} />}
      </button>

      {/* Portaled to body (Menu primitive's portal mode) so the sidebar and
          column overflow clips cannot crop the card; synthetic events still
          bubble through this React subtree, keeping onKeyDown/onBlur live. */}
      {present && createPortal(
        <>
          {mobileSheet && (
            <div
              className={css.sheetBackdrop}
              data-exiting={!open || undefined}
              aria-hidden="true"
              onPointerDown={(event) => { event.stopPropagation() }}
              onClick={(event) => { event.stopPropagation(); close(false) }}
            />
          )}
          <MenuSurface
            ref={menuRef}
            id={`${id}-menu`}
            className={clsx(css.menu, mobileSheet && css.mobileSheet)}
            style={mobileSheet ? undefined : anchorStyle}
            data-mobile-sheet={mobileSheet ? 'true' : undefined}
            data-exiting={!open || undefined}
            inert={!open}
            aria-hidden={!open || undefined}
            role={open ? (pane === 'model' ? 'group' : 'menu') : undefined}
            aria-label={t('menu.aria')}
            aria-busy={state.status === 'loading' || busy}
            {...(mobileSheet ? sheetSwipe : undefined)}
          >
            {mobileSheet && (
              <div className={css.sheetChrome} data-sheet-drag="">
                <div className={css.sheetHandle} aria-hidden="true" />
                <div className={css.sheetHeader}>
                  {pane !== 'root' && currentChoice !== undefined && (
                    <button
                      type="button"
                      className={css.sheetBack}
                      aria-label={t('menu.back')}
                      onClick={() => { back(pane) }}
                    >
                      <IconChevronLeftOutlineRegular size={18} />
                    </button>
                  )}
                  <div className={css.sheetTitle}>
                    {pane === 'root' ? t('menu.aria') : pane === 'model' ? t('menu.model') : t('menu.effort')}
                  </div>
                  <button
                    type="button"
                    className={css.sheetClose}
                    aria-label={t('route.close')}
                    onClick={() => { close(false) }}
                  >
                    <IconCloseOutlineRegular size={16} />
                  </button>
                </div>
              </div>
            )}
            {pane === 'root' && (
              <div key="pane-root" className={css.paneContent} data-pane-transition={paneDirection}>
                <button ref={itemRef()} type="button" role="menuitem" className={css.cell} onClick={() => { drill('model') }}>
                  <span className={css.cellLabel}>{t('menu.model')}</span>
                  <span className={css.cellValue}>
                    {currentChoice === undefined ? modelLabel : renderModelLabel(currentChoice.group, currentChoice.model, 'menu', true)}
                  </span>
                  <IconChevronRightOutlineRegular className={css.cellChevron} />
                </button>
                {reasoning !== undefined && (
                  <button ref={itemRef()} type="button" role="menuitem" className={css.cell} onClick={() => { drill('effort') }}>
                    <span className={css.cellLabel}>{t('menu.effort')}</span>
                    <span className={css.cellValue}>{effortLabel}</span>
                    <IconChevronRightOutlineRegular className={css.cellChevron} />
                  </button>
                )}
                {renderSlot('conversation.input.model.options', {
                  locked: locked || busy,
                  dismiss: () => {
                    close()
                    triggerRef.current?.focus()
                  },
                  reportFailure: (message) => { setToast({ seq: ++toastSeq.current, text: message }) },
                })}
              </div>
            )}

            {pane === 'model' && (
              <div key="pane-model" className={css.paneContent} data-pane-transition={paneDirection}>
                {showSearch && <div className={css.searchRow}>
                  <Input
                    ref={searchRef}
                    className={clsx(css.search, query !== '' && css.searchWithQuery)}
                    type="text"
                    role="searchbox"
                    aria-label={t('search.placeholder')}
                    aria-controls={`${id}-models`}
                    aria-activedescendant={activeModelIndex < 0 ? undefined : `${id}-model-${activeModelIndex}`}
                    placeholder={t('search.placeholder')}
                    value={query}
                    readOnly={busy}
                    onChange={updateQuery}
                  />
                  {query !== '' && (
                    <button
                      type="button"
                      className={css.searchClear}
                      aria-label={t('search.clear')}
                      disabled={busy}
                      onClick={() => {
                        changeQuery('')
                        searchRef.current?.focus()
                      }}
                    >
                      <IconCloseFillRegular />
                    </button>
                  )}
                </div>}
                {state.status === 'loading' && (
                  <div className={css.status}>{t('status.loading')}</div>
                )}
                {state.error !== null && lastActionRef.current === 'load' && (
                  <div className={css.error}>
                    <span>{t('error.action', { message: state.error })}</span>
                    <button type="button" className={css.retry} onClick={reload}>{t('retry')}</button>
                  </div>
                )}
                {state.failures.map(failure => (
                  <div className={css.warning} key={failure.id}>
                    <span>{t('warning.groupLoad', { name: failure.id === 'deepseek-account' ? t('provider.account') : failure.name, message: failure.message })}</span>
                    <button type="button" className={css.retry} onClick={reload}>{t('retry')}</button>
                  </div>
                ))}
                <div
                  ref={groupsRef}
                  id={`${id}-models`}
                  className={clsx(css.groups, 'scrollable')}
                  role="menu"
                  aria-label={t('menu.model')}
                  hidden={filteredGroups.length === 0}
                >
                  {filteredGroups.map((group) => {
                    return (
                      <MenuGroup key={group.id} label={group.provider.name}>
                        {group.models.map((model) => {
                          const index = modelIndex++
                          const selected = state.current?.provider === group.id && state.current.model === model.id
                          return (
                            <button
                              ref={itemRef()}
                              type="button"
                              role="menuitemradio"
                              aria-checked={selected}
                              id={`${id}-model-${index}`}
                              tabIndex={showSearch ? -1 : 0}
                              onFocus={() => { setHighlightedIndex(index) }}
                              data-highlighted={index === activeModelIndex ? '' : undefined}
                              className={clsx(
                                css.option, css.modelOption, selected && css.selected, index === activeModelIndex && css.optionActive,
                              )}
                              onMouseMove={busy || index === activeModelIndex ? undefined : () => {
                                if (showSearch) setHighlightedIndex(index)
                                else itemRefs.current[index]?.focus()
                              }}
                              key={model.id}
                              title={model.name}
                              disabled={busy}
                              onClick={() => {
                                choose({ provider: group.id, model: model.id, name: model.name, route: group.provider.name })
                              }}
                            >
                              <span className={css.optionCopy}>
                                <span className={css.modelName}>{renderModelLabel(group, model, 'option', selected)}</span>
                              </span>
                              <span className={css.check}>
                                {pending?.provider === group.id && pending.model === model.id
                                  ? <StateDot state="ongoing" />
                                  : selected ? <IconCheckOutlineRegular /> : null}
                              </span>
                            </button>
                          )
                        })}
                      </MenuGroup>
                    )
                  })}
                </div>
                {state.status === 'ready' && filteredGroups.length === 0 && (
                  <div className={css.empty} role="status">{t(choices.length === 0 ? 'empty.models' : 'search.empty')}</div>
                )}
              </div>
            )}

            {pane === 'effort' && (
              <div key="pane-effort" className={css.paneContent} data-pane-transition={paneDirection}>
                {state.error !== null && lastActionRef.current === 'load' && (
                  <div className={css.error}>
                    <span>{t('error.action', { message: state.error })}</span>
                    <button type="button" className={css.retry} onClick={reload}>{t('action.reload')}</button>
                  </div>
                )}
                <div className={clsx(css.groups, 'scrollable')}>
                  {effortChoices.length === 0
                    ? <div className={css.empty}>{t('empty.efforts')}</div>
                    : effortChoices.map(level => (
                      <button
                        ref={itemRef()}
                        type="button"
                        role="menuitemradio"
                        aria-checked={effectiveEffort === level.effort}
                        className={clsx(css.option, effectiveEffort === level.effort && css.selected)}
                        key={level.key}
                        disabled={busy}
                        onClick={() => { chooseEffort(level.effort) }}
                      >
                        <span className={css.optionCopy}>
                          <span className={css.modelName}>{level.label}</span>
                        </span>
                        <span className={css.check}>
                          {pending !== null && pending.provider === state.current?.provider
                          && pending.model === state.current.model && pending.reasoningEffort === level.effort
                            ? <StateDot state="ongoing" />
                            : effectiveEffort === level.effort ? <IconCheckOutlineRegular /> : null}
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            )}
          </MenuSurface>
        </>,
        document.body,
      )}
      {retainedFence.current !== null && (
        <NoticeDialog
          open={pendingFence !== null}
          copy={fenceNoticeCopy(t)}
          targetName={(pendingFence ?? retainedFence.current).name}
          targetRoute={(pendingFence ?? retainedFence.current).route}
          onCancel={() => { setPendingFence(null) }}
          onConfirm={confirmFence}
        />
      )}
      {toast !== null && (
        <Toast
          key={toast.seq}
          text={toast.text}
          icon={<IconWarningOutlineRegular />}
          anchor={rootRef.current?.closest<HTMLElement>('[data-composer-card]') ?? null}
          onDone={dismissToast}
        />
      )}
    </div>
  )
}
