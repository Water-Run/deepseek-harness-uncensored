/** Preset selection settings: the roster, its default, mode help, the per-mode configuration, and the Creator-mode entry. */
import type { ReactNode } from 'react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import {
  Button, IconBrowseOutlineRegular, IconCheckOutlineRegular, IconPlusOutlineRegular,
  IconWarningOutlineRegular, Modal, SegmentedControl, Tag, Tooltip, useMobileSheet,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ObservableSnapshot, SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { sortSpecialModes } from '@deepseek-ai/dsh-agent-preset-registry/mode-order'
import type { AgentPresetSectionState } from './section-store.ts'
import { isBuiltInPreset, presetDisplayText } from './locales.ts'
import { requiresCodingTools } from './settings-store.ts'
import { PresetGuideDialog, presetGuide, trapPresetReaderTab, type PresetGuidePage } from './PresetGuideDialog.tsx'
import css from './AgentPresetSection.module.css'
import { PresetIcon } from './PresetIcon.tsx'
import { ModeSwitchSetting, type ModeSwitchInjected } from './mode-switch.tsx'
import { NewConversationDefaultSetting, type NewConversationDefaultInjected } from './NewConversationDefault.tsx'
import { useModeCardOrder, type ModeCardOrderBinding } from './use-mode-card-order.ts'

/**
 * Main-view selection; an absent identity uses the current default until a draft exists.
 * `sessionId` names the main conversation, absent before one exists.
 */
export interface CurrentModeState { id?: string; sessionId?: string; blank: boolean; busy: boolean }

/** Settings actions and their shared controller state. */
export interface AgentPresetSectionInjected extends ModeSwitchInjected, NewConversationDefaultInjected {
  hooks: ModeSwitchInjected['hooks'] & NewConversationDefaultInjected['hooks'] & {
    agentPresetSection: SnapshotStore<AgentPresetSectionState>
    currentMode: SnapshotStore<CurrentModeState>
    /** Shared Coding Tools preference; off hides the built-in PTC and Minimal cards. */
    developerTools: ObservableSnapshot<boolean>
    /** Preset ids that contributed a configuration panel; the page shows one tab per id it can resolve. */
    configurableModes: SnapshotStore<readonly string[]>
    /** Persisted specialized-mode display order and its write availability. */
    modeOrderSettings: ObservableSnapshot<ConfigFormSnapshot<{ modeOrder?: string[] }>>
  }
  /** Stage the `cordis` preset and start a Creator-mode task; absent without a conversation flow. */
  startCreatorDraft?: () => void
  load: () => Promise<void>
  /** Open one preset's declared composition in the read-only viewer. */
  view: (id: string) => Promise<void>
  /** Close the read-only viewer. */
  closeView: () => void
  makeDefault: (id: string) => Promise<void>
  selectCurrent: (id: string) => Promise<void>
  /** Persist the specialized-mode order for every roster surface. */
  saveModeOrder: (order: readonly string[]) => Promise<boolean>
}
/** Props assembled by the settings renderer. */
export type AgentPresetSectionProps = PropsRuntime<'settings.section'>
  & PropsRenderSlots<'settings.mode.materials'>
  & PropsLocale<'settings.agentPreset'>
  & InjectFace<AgentPresetSectionInjected>

function CardDescription({ text }: { text: string }): ReactNode {
  const ref = useRef<HTMLSpanElement | null>(null)
  const [truncated, setTruncated] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    /* v8 ignore next -- the ref is attached before layout effects run. */
    if (el === null) return
    const measure = () => { setTruncated(el.scrollHeight > el.clientHeight) }
    measure()
    // Card width follows the settings pane, which resizes with the window.
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => { observer.disconnect() }
  }, [text])
  return (
    // Capped near the card's own width: the default half-viewport bubble would
    // spill a description out of the settings dialog and across the app behind it.
    <Tooltip label={text} side="bottom" delayMs={400} disabled={!truncated} maxWidth={360}>
      {/* The empty title stops the card body's native tooltip from climbing to
        this span: a cut-off description answers with one bubble, not two. */}
      <span ref={ref} className={css.cardDesc} title="">{text}</span>
    </Tooltip>
  )
}

function scrollElementIntoView(el: Element | null, block: ScrollLogicalPosition): void {
  if (el === null || typeof el.scrollIntoView !== 'function') return
  const reduced = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ block, behavior: reduced ? 'instant' : 'smooth' })
}

/** Render the roster with its default, mode help, per-mode configuration, composition viewer, and Creator-mode guidance.
 * @param props Settings actions, snapshot hooks and localized text.
 * @returns The preset settings section.
 */
export function AgentPresetSection(props: AgentPresetSectionProps) {
  const {
    useAgentPresetSection, load, view, closeView, startCreatorDraft,
    close: closeSettings, useDeveloperTools, useCurrentMode, useModePolicy, useModeSwitchState, useConfigurableModes,
    useModeOrderSettings, saveModeOrder, selectCurrent, dismissNotice, renderSlot, t,
  } = props
  const state = useAgentPresetSection(value => value)
  const current = useCurrentMode(value => value)
  const permission = useModePolicy(value => value)
  const notice = useModeSwitchState(value => value.notice)
  // A refusal belongs to the page that reported it, so it leaves with the page
  // instead of outliving the explanation that produced it.
  const noticeId = notice?.id
  useEffect(() => () => { if (noticeId !== undefined) dismissNotice(noticeId) }, [noticeId, dismissNotice])
  const selectedId = current.id ?? state.rows.find(row => row.isDefault)?.id
  const selectionLocked = !current.blank && (permission.status !== 'ready' || !permission.value.allowExistingSessionSwitch)
  const mobileSheet = useMobileSheet()
  const noticeRef = useRef<HTMLParagraphElement | null>(null)
  const prefsRef = useRef<HTMLDivElement | null>(null)
  const [lockedSheet, setLockedSheet] = useState<{ readonly modeId: string; readonly modeName: string; readonly reason: 'locked' | 'running' } | null>(null)
  const closeLockedSheet = (): void => { setLockedSheet(null) }
  useEffect(() => {
    if (noticeId === undefined || mobileSheet) return
    scrollElementIntoView(noticeRef.current, 'nearest')
  }, [noticeId, mobileSheet])
  const scrollToSwitchSetting = (): void => {
    setLockedSheet(null)
    scrollElementIntoView(prefsRef.current, 'center')
  }
  const developerTools = useDeveloperTools(enabled => enabled)
  const configurableModes = useConfigurableModes(value => value)
  // The configuration target is its own choice: configuring a mode must not
  // require making it the current conversation's mode.
  const [configChoice, setConfigChoice] = useState<string | undefined>(undefined)
  const configPanel = useRef<HTMLElement | null>(null)
  const configTabsId = useId()
  const chooseConfig = (id: string): void => {
    setConfigChoice(id)
    scrollElementIntoView(configPanel.current, 'start')
  }
  const guideSeq = useRef(0)
  const [guide, setGuide] = useState<{
    content: NonNullable<ReturnType<typeof presetGuide>>
    page: PresetGuidePage
    seq: number
  } | null>(null)
  const retainedGuide = useRef(guide)
  if (guide !== null) retainedGuide.current = guide
  const viewTrigger = useRef<HTMLButtonElement | null>(null)
  const closeViewOnUnmount = useRef(closeView)
  useEffect(() => { void load() }, [load])
  useLayoutEffect(() => { closeViewOnUnmount.current = closeView }, [closeView])
  useEffect(() => () => { closeViewOnUnmount.current() }, [])
  const closeViewer = () => { closeView(); viewTrigger.current?.focus() }
  const viewed = state.view
  const viewedRow = viewed === null ? undefined : state.rows.find(row => row.id === viewed.id)
  const viewedTitle = viewed === null ? '' : viewedRow === undefined ? viewed.title : presetDisplayText(viewedRow, t).name
  const orderWritable = useModeOrderSettings(value => value.status === 'ready' && value.writable)
  const storedOrder = useModeOrderSettings(value => value.value?.modeOrder)
  const builtInRows = state.rows.filter(row => isBuiltInPreset(row) && (developerTools || !requiresCodingTools(row)))
  const customRows = state.rows.filter(row => !isBuiltInPreset(row))
  const cardOrder = useModeCardOrder({
    rows: builtInRows,
    order: storedOrder,
    enabled: orderWritable && !state.saving,
    saveOrder: saveModeOrder,
  })
  const [cardsEntering, setCardsEntering] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => { setCardsEntering(false) }, 360)
    return () => { window.clearTimeout(timer) }
  }, [])
  const orderActive = cardOrder.items.some(item => item.order.pressing || item.order.dragging || item.order.settling)
  useEffect(() => {
    if (orderActive) setCardsEntering(false)
  }, [orderActive])
  const prevSelectedIdRef = useRef(selectedId)
  const [poppingId, setPoppingId] = useState<string | undefined>(undefined)
  useEffect(() => {
    const prev = prevSelectedIdRef.current
    prevSelectedIdRef.current = selectedId
    if (prev === undefined || selectedId === undefined || prev === selectedId) return
    setPoppingId(selectedId)
    const timer = window.setTimeout(() => { setPoppingId(undefined) }, 560)
    return () => { window.clearTimeout(timer) }
  }, [selectedId])
  const liveSpecialOrder = cardOrder.liveSpecialOrder
  const configRows = sortSpecialModes(
    state.rows.filter(row => configurableModes.includes(row.id)),
    liveSpecialOrder.length > 0 ? liveSpecialOrder : storedOrder,
  )
  // Until someone picks a tab, the page opens on the mode in use (when that
  // mode has configuration) and otherwise on the first configurable one.
  const configRow = configRows.find(row => row.id === (configChoice ?? selectedId)) ?? configRows[0]
  // Creator mode authors presets in conversation; it needs the flow to land a
  // session in and the self-referential preset on the roster.
  const creator = startCreatorDraft !== undefined && state.rows.some(row => row.id === 'cordis') ? startCreatorDraft : undefined
  /* The custom group is where a preset of one's own appears, so its entry
     stays on screen even while the group is empty. */
  const creatorButton = creator === undefined
    ? null
    : (
      <button
        type="button"
        className={css.creatorButton}
        disabled={state.saving}
        onClick={() => { creator(); closeSettings() }}
      >
        <IconPlusOutlineRegular size={14} />
        {t('creatorDraft')}
      </button>
    )
  return <section className={css.section}>
    <header className={css.header}>
      <h2 className={css.title} data-settings-section-title="">{t('pageTitle')}</h2>
      <p className={css.intro}>{t('sectionIntro')}</p>
    </header>
    {state.error === null ? null : <p className={css.error} role="alert">{state.error}</p>}
    <h3 className={css.sectionHead}>{t('currentMode')}</h3>
    {notice !== null
      ? (
        <p ref={noticeRef} key={notice.id} role="alert" className={css.notice}>
          <IconWarningOutlineRegular size={14} className={css.noticeIcon} />
          <span>{notice.text}</span>
        </p>
      )
      : selectionLocked ? <p className={css.locked}>{t('modeSwitch.locked')}</p> : null}
    {([true, false] as const).map((builtIn) => {
      const entries: readonly { row: (typeof state.rows)[number]; order: ModeCardOrderBinding | undefined }[] =
        builtIn ? cardOrder.items.map(item => ({ row: item.row, order: item.order })) : customRows.map(row => ({ row, order: undefined }))
      const entry = builtIn ? null : creatorButton
      if (entries.length === 0 && entry === null) return null
      return <section key={String(builtIn)} className={css.group}>
        {!builtIn && <h4 className={css.groupHead}>{t('customGroup')}</h4>}
        {entries.length === 0 ? null : <ul className={builtIn && cardsEntering ? `${css.cards} ${css.cardsEntering}` : css.cards}
          ref={builtIn ? cardOrder.listRef : undefined}
          {...builtIn ? cardOrder.listHandlers : {}}>
          {entries.map(({ row, order: cardOrderState }) => {
            const display = presetDisplayText(row, t)
            const help = presetGuide(row.id, builtIn ? 'system' : 'user')
            const selected = row.id === selectedId
            const selectionAction = row.broken !== undefined ? t('brokenBadge')
              : t(selected ? 'selected' : 'selectCurrent')
            // A locked or busy card stays focusable: activating it asks the
            // owner, which announces why the conversation keeps its mode.
            const blocked = !selected && (selectionLocked || current.busy)
            const mainPosition = builtIn ? cardOrderState?.position : undefined
            return <li key={row.id} data-agent-preset-id={row.id}
              data-pressing={cardOrderState?.pressing || undefined}
              data-dragging={cardOrderState?.dragging || undefined}
              data-over-forbidden={cardOrderState?.overForbidden || undefined}
              data-settling={cardOrderState?.settling || undefined}
              data-shifting={cardOrderState?.shifting || undefined}
              data-drop-forbidden={cardOrderState?.forbidden || undefined}
              style={cardOrderState?.style}
              onPointerDown={cardOrderState?.onPointerDown}
              onKeyDown={cardOrderState?.onKeyDown}
              className={[
                css.card, row.broken === undefined ? undefined : css.cardBroken,
                selected ? css.cardActive : undefined,
                selected && poppingId === row.id ? css.cardPopping : undefined,
                cardOrderState?.reorderable ? css.cardReorderable : undefined,
              ].filter(Boolean).join(' ')}>
              <button type="button" className={css.cardMain} aria-pressed={selected} data-mode-card-body
                disabled={(selected && !cardOrderState?.reorderable) || (row.broken === undefined && state.saving)}
                aria-disabled={selected || row.broken !== undefined || blocked}
                aria-label={`${selectionAction}: ${display.name}`}
                aria-description={cardOrderState?.reorderable ? t('reorderModeHint') : undefined}
                aria-keyshortcuts={cardOrderState?.reorderable ? 'ArrowLeft ArrowRight ArrowUp ArrowDown' : undefined}
                title={blocked ? t('modeSwitch.blocked') : selectionAction}
                onClick={() => {
                  if (selected || row.broken !== undefined) return
                  if (!blocked) {
                    setConfigChoice(row.id)
                  } else if (mobileSheet) {
                    setLockedSheet({ modeId: row.id, modeName: display.name, reason: current.busy ? 'running' : 'locked' })
                  }
                  void selectCurrent(row.id)
                }}>
                <span className={css.cardHead}>
                  {mainPosition === undefined ? null : <span className={css.orderBadge} data-mode-position={mainPosition} aria-hidden="true">{mainPosition}</span>}
                  <span className={css.cardIdentity}>
                    <PresetIcon id={row.id} size={18} className={css.cardIcon} />
                    <span className={css.cardName} title={display.name}>{display.name}</span>
                    {row.broken === undefined ? null : <span className={css.brokenBadge}>
                      {t('brokenBadge')}<span className={css.brokenTip} aria-hidden="true">{row.broken}</span>
                    </span>}
                    <Tag tone="outline">
                      {row.isDefault ? t('inUse') : t(builtIn ? 'builtInGroup' : 'customGroup')}
                    </Tag>
                  </span>
                  {cardOrderState?.forbidden
                    ? <span className={css.pinnedHint}>{t('modePinned')}</span>
                    : selected && <IconCheckOutlineRegular size={16} className={css.cardIcon} />}
                  {!builtIn && <code className={css.cardId} title={row.id}>{row.id}</code>}
                </span>
                <CardDescription text={display.description ?? t('noDescription')} />
                {row.broken === undefined ? null : <span className={css.cardBrokenReason} role="alert">{row.broken}</span>}
              </button>
              <div className={css.cardFoot}>
                {configurableModes.includes(row.id) ? <Button variant="ghost" className={css.helpButton}
                  onClick={() => { chooseConfig(row.id) }}>
                  {t('configure')}
                </Button> : null}
                {/* One button opens the reader; it carries both the explanation
                    and the usage pages as tabs, so the footer does not repeat
                    them as two separate entries. */}
                {help === undefined ? null : <Button variant="ghost" className={css.helpButton}
                  aria-label={`${t('modeExplanation')}: ${display.name}`}
                  onClick={() => { guideSeq.current += 1; setGuide({ content: help, page: 'explanation', seq: guideSeq.current }) }}>{t('modeExplanation')}</Button>}
                <Tooltip label={`${t('view')}: ${display.name}`} side="top" align="end" portal>
                  <button type="button" className={css.iconButton} aria-label={`${t('view')}: ${display.name}`}
                    onClick={(event) => { viewTrigger.current = event.currentTarget; void view(row.id) }}>
                    <IconBrowseOutlineRegular />
                  </button>
                </Tooltip>
              </div>
            </li>
          })}
          {builtIn && cardOrder.dropSlot !== null ? (
            <li aria-hidden="true" data-drop-slot-mode={cardOrder.dropSlot.id}
              data-hidden={cardOrder.dropSlot.hidden || undefined}
              className={css.dropSlot} style={cardOrder.dropSlot.style} />
          ) : null}
        </ul>}
        {entry}
      </section>
    })}
    {cardOrder.failed ? <p className={css.error} role="alert">{t('orderSaveFailed')}</p> : null}
    <div ref={prefsRef} className={css.prefs}>
      <ModeSwitchSetting {...props} />
      <NewConversationDefaultSetting {...props} />
    </div>
    {/* Configuration belongs to the mode named on its tab, not to whatever the
        current conversation runs, so this block sits outside the selection. */}
    {configRow === undefined ? null : <section ref={configPanel} className={css.config}>
      <div className={css.configHead}>
        <h3 className={css.sectionHead}>{t('modeConfig')}</h3>
        <p className={css.configHint}>{t('modeConfigHint')}</p>
      </div>
      {/* One mode alone needs no switch: the region carries its name instead. */}
      {configRows.length > 1
        ? <SegmentedControl id={configTabsId} label={t('modeConfigTabs')} value={configRow.id} className={css.configTabs}
          options={configRows.map(row => ({ value: row.id, label: presetDisplayText(row, t).name }))} onChange={setConfigChoice} />
        : null}
      <div className={css.materials}
        {...configRows.length > 1
          ? { role: 'tabpanel', id: `${configTabsId}-${configRow.id}-panel`, 'aria-labelledby': `${configTabsId}-${configRow.id}` }
          : { role: 'region', 'aria-label': presetDisplayText(configRow, t).name }}>
        {renderSlot('settings.mode.materials', { modeId: configRow.id })}
      </div>
    </section>}
    {retainedGuide.current === null ? null : (
      <PresetGuideDialog
        key={`${retainedGuide.current.content.id}-${retainedGuide.current.page}-${String(retainedGuide.current.seq)}`}
        open={guide !== null}
        guide={retainedGuide.current.content}
        initialPage={retainedGuide.current.page}
        t={t}
        onClose={() => { setGuide(null) }}
      />
    )}
    <Modal open={lockedSheet !== null} mobileSheet onClose={closeLockedSheet} closeLabel={t('close')}
      title={lockedSheet === null ? '' : t('modeSwitch.current', { mode: lockedSheet.modeName })}
      footer={<>
        <Button variant="outline" onClick={closeLockedSheet}>{t('close')}</Button>
        {lockedSheet?.reason === 'locked' && (
          <Button variant="primary" onClick={scrollToSwitchSetting}>{t('modeSwitch.jumpToAllow')}</Button>
        )}
      </>}>
      {lockedSheet === null ? null : (
        <div className={css.lockedSheetBody}>
          <p className={css.lockedSheetText}>
            {t(lockedSheet.reason === 'running' ? 'modeSwitch.running' : 'modeSwitch.blocked')}
          </p>
        </div>
      )}
    </Modal>
    <Modal open={viewed !== null} mobileFullscreen onClose={closeViewer} closeLabel={t('close')}
      onKeyDownCapture={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          closeViewer()
        } else trapPresetReaderTab(event)
      }}
      title={viewed === null ? '' : `${t('view')} · ${viewedTitle}`} className={css.dialog as string}
      footer={<Button variant="outline" autoFocus onClick={closeViewer}>{t('close')}</Button>}>
      {viewed === null ? null : <pre className={css.viewerCode}>{viewed.content}</pre>}
    </Modal>
  </section>
}
