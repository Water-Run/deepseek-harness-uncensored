/**
 * Settings shell root: the sidebar-foot trigger row plus the centered modal
 * panel with the section nav rail. In browsers below 768px the panel fills
 * the viewport and the rail turns into a horizontal strip; Windows and macOS
 * desktop windows retain the rail
 * (SettingsRoot.module.css). The shell is a pure composition face —
 * slot-owned text (trigger label, panel title, close label, sections) arrives
 * from registrants through slots; accessible names resolve from localized
 * content (trigger: shell locale; dialog: aria-labelledby the title node;
 * close: visually-hidden slot text). Modal open state and the active section
 * id belong to the declared owner store; the onboarding coordinator mounts
 * one step at a time. Desktop startup also checks the welcome notice when
 * restoring a conversation. Visible dialog chrome belongs to the step, so a
 * mounted-but-deciding step paints nothing here.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import {
  ConnectionIndicator, OVERLAY_EXIT_MS, Tooltip, useFullPageModal, useModalLayer, useNarrowViewport, useOverlayPresence,
  IconAgentPresetOutlineMedium, IconArchiveOutlineMedium, IconChevronLeftOutlineRegular, IconChevronRightOutlineRegular,
  IconCloseOutlineRegular, IconCodeOutlineRegular, IconDataOutlineMedium, IconPersonalizationOutlineMedium,
  IconSettingsOutlineMedium, IconUserOutlineMedium,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ConnectionIndicatorState } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SettingsKey } from './locales.ts'
import type { SettingsRootComponentProps, SettingsSectionRow } from './shell-contract.ts'
import css from './SettingsRoot.module.css'
import { DesktopUpdateIndicator } from './DesktopUpdateIndicator.tsx'

const RECOVERY_CONFIRMATION_MS = 2_000

/** Minimum visible time for the connecting pill; shorter attempts read as flicker. */
const CONNECTING_MIN_VISIBLE_MS = 800

const SECTION_SUBTITLE_KEYS: Readonly<Record<string, SettingsKey>> = {
  general: 'mobile.subtitle.general',
  account: 'mobile.subtitle.account',
  models: 'mobile.subtitle.models',
  'agent-presets': 'mobile.subtitle.agent-presets',
  'remote-connection': 'mobile.subtitle.remote-connection',
  plugins: 'mobile.subtitle.plugins',
  'archived-sessions': 'mobile.subtitle.archived-sessions',
}

/** Nav glyph by section id; unknown ids fall back to the settings gear. */
function navIcon(id: string) {
  if (id === 'account') return <IconUserOutlineMedium size={16} />
  if (id === 'models') return <IconDataOutlineMedium size={16} />
  if (id === 'agent-presets') return <IconAgentPresetOutlineMedium size={16} />
  if (id === 'remote-connection') return (
    <svg aria-hidden="true" width={16} height={16} viewBox="0 0 16 16" fill="none"
      stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 11H3a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 3 2h10a1.5 1.5 0 0 1 1.5 1.5V6M6 11v2.5m-2 0h4" />
      <path d="m9.5 13.5 5-5m-4 0h4v4" />
    </svg>
  )
  if (id === 'plugins') return <IconPersonalizationOutlineMedium size={16} />
  if (id === 'archived-sessions') return <IconArchiveOutlineMedium size={16} />
  return <IconSettingsOutlineMedium size={16} />
}

type PanelProps = {
  open: boolean
  rows: readonly SettingsSectionRow[]
  renderSlot: SettingsRootComponentProps['renderSlot']
  renderFactorySlot: SettingsRootComponentProps['renderFactorySlot']
  activeId: string | undefined
  onSelect: (id: string) => void
  onClose: () => void
  t: SettingsRootComponentProps['t']
}

/**
 * Body-portaled modal layer: full-viewport mask + centered panel. Close paths: the
 * header button, a mask click, and document-level Escape. On narrow non-desktop
 * viewports (at most 600px), presents a two-level mobile master-detail stack with
 * Material 3 Shared-Axis X push/pop transitions instead of a horizontal scrolling tab bar;
 * rotating or expanding past 600px switches live to the two-column desktop layout.
 */
function SettingsPanel({ open, rows, renderSlot, renderFactorySlot, activeId, onSelect, onClose, t }: PanelProps) {
  const titleId = useId()
  const narrowViewport = useNarrowViewport()
  const mobileFullscreen = useFullPageModal()
  const desktopChrome = typeof document !== 'undefined' && (
    document.documentElement.hasAttribute('data-windows-titlebar')
    || document.documentElement.hasAttribute('data-platform')
  )
  const mobileMasterDetail = narrowViewport && !desktopChrome
  const mobileLandscape = mobileFullscreen && !narrowViewport && !desktopChrome
  const mobileMode = mobileMasterDetail || mobileLandscape
  const present = useOverlayPresence(open, mobileMode ? OVERLAY_EXIT_MS.fullscreen : OVERLAY_EXIT_MS.dialog)

  // Opened without a requested section, the panel shows the first row and keeps showing that section when another
  // row registers ahead of it, as the account section does once a sign-in completes.
  const [openedOn, setOpenedOn] = useState<string | undefined>(() => open ? rows[0]?.id : undefined)
  const [mobileView, setMobileView] = useState<'list' | 'detail'>(() => activeId !== undefined ? 'detail' : 'list')
  const [navDirection, setNavDirection] = useState<'initial' | 'forward' | 'back'>('initial')
  const wasOpen = useRef(open)
  const prevActiveId = useRef(activeId)
  if (open && !wasOpen.current) {
    wasOpen.current = true
    setOpenedOn(rows[0]?.id)
    setMobileView(activeId !== undefined ? 'detail' : 'list')
    setNavDirection('initial')
  } else if (!open && wasOpen.current) {
    wasOpen.current = false
  }
  useEffect(() => {
    if (open && activeId !== undefined && activeId !== prevActiveId.current) {
      setMobileView('detail')
      setNavDirection('forward')
    }
    prevActiveId.current = activeId
  }, [open, activeId])

  const wanted = activeId ?? openedOn
  // Entries can unmount underneath the wanted id, so the render-time
  // projection falls back to the first row when the id is gone.
  const activeRow = rows.find(r => r.id === wanted) ?? rows[0]
  const active = activeRow?.id

  const overlay = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const onDismissLayer = useCallback((): void => {
    if (mobileMasterDetail && mobileView === 'detail' && rows.length > 0) {
      setNavDirection('back')
      setMobileView('list')
      return
    }
    onClose()
  }, [mobileMasterDetail, mobileView, rows.length, onClose])
  useLayoutEffect(() => {
    const element = overlay.current
    if (open && element !== null && element.parentElement?.lastElementChild !== element) {
      element.parentElement?.append(element)
    }
  }, [open])
  useModalLayer(panel, open, onDismissLayer)

  if (!present) return null

  const inMobileList = mobileMasterDetail && mobileView === 'list' && rows.length > 0
  const inMobileDetail = mobileMasterDetail && !inMobileList

  // Portalled beside #root like the Modal primitive: a covering surface mounted
  // inside the root would precede the columns' chrome in document order, so a
  // chrome row that declares window drag after it would override its subtraction.
  // Beside the root, base.css's `body > :not(#root)` rule subtracts it instead.
  return createPortal((
    <div
      ref={overlay}
      className={css.overlay}
      role="presentation"
      inert={!open}
      aria-hidden={!open || undefined}
      data-exiting={!open || undefined}
      data-mobile-settings={mobileMode ? 'true' : undefined}
      data-mobile-settings-landscape={mobileLandscape ? 'true' : undefined}
    >
      <div className={css.mask} aria-hidden="true" onClick={onClose} />
      <div
        ref={panel}
        tabIndex={-1}
        data-shortcut-modal="settings"
        data-settings-mobile-view={mobileMasterDetail ? (inMobileList ? 'list' : 'detail') : undefined}
        data-settings-nav-direction={mobileMasterDetail ? navDirection : undefined}
        className={clsx(css.panel, mobileMode && css.mobilePanel)}
        role={open ? 'dialog' : undefined}
        aria-modal={open || undefined}
        aria-labelledby={open ? titleId : undefined}
      >
        {/* The four seats stay direct children of the panel and take their
            places from its grid: title and header share the first row, the
            navigation and the active section the second. */}
        <div
          className={clsx(css.navTitle, mobileMode && css.navTitleWithBack)}
          tabIndex={-1}
          data-modal-autofocus={active === undefined || inMobileList ? '' : undefined}
        >
          {mobileMode && (
            <button
              type="button"
              className={css.mobileBack}
              aria-label={inMobileDetail ? t('back') : t('close')}
              onClick={() => {
                if (inMobileDetail && rows.length > 0) {
                  setNavDirection('back')
                  setMobileView('list')
                } else {
                  onClose()
                }
              }}
            >
              <IconChevronLeftOutlineRegular size={18} />
            </button>
          )}
          {inMobileDetail && activeRow !== undefined
            ? <span key={`title:${activeRow.id}`} id={titleId} className={css.navTitleText}>{activeRow.label}</span>
            : <span id={titleId}>{renderSlot('settings.header', {})}</span>}
        </div>
        {!inMobileDetail && (
          <nav className={css.nav} data-nav-enter={mobileMasterDetail && navDirection === 'back' ? 'back' : undefined}>
            <div className={css.navList}>
              {rows.map((row) => {
                const subtitleKey = SECTION_SUBTITLE_KEYS[row.id]
                return (
                  <button
                    key={row.id}
                    type="button"
                    className={clsx(css.navCell, !inMobileList && row.id === active && css.active)}
                    aria-label={inMobileList ? row.label : undefined}
                    aria-current={!inMobileList && row.id === active ? 'true' : undefined}
                    data-modal-autofocus={!inMobileList && row.id === active ? '' : undefined}
                    onFocus={(event) => { event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }}
                    onClick={() => {
                      onSelect(row.id)
                      if (mobileMasterDetail) {
                        setNavDirection('forward')
                        setMobileView('detail')
                      }
                    }}
                  >
                    <span className={css.navIcon} data-section-id={row.id} aria-hidden="true">
                      {renderSlot('settings.section.icon', { size: 16, active: !inMobileList && row.id === active }, {
                        only: row.id, fallback: navIcon(row.id),
                      })}
                    </span>
                    <span className={css.navCopy}>
                      <span className={css.navLabel}>{row.label}</span>
                      {inMobileList && subtitleKey !== undefined && (
                        <span className={css.navSubtitle}>{t(subtitleKey)}</span>
                      )}
                    </span>
                    {inMobileList && <IconChevronRightOutlineRegular size={16} className={css.mobileChevron} aria-hidden="true" />}
                  </button>
                )
              })}
            </div>
            {inMobileList && (
              <div className={css.mobileConfigGroup}>
                <div className={css.mobileGroupTitle}>{t('mobile.group.config')}</div>
                <div className={css.mobileConfigCard}>
                  <span className={css.mobileConfigIcon} aria-hidden="true">
                    <IconCodeOutlineRegular size={16} />
                  </span>
                  {renderSlot('settings.action', {})}
                  <span className={css.mobileConfigSubtitle} aria-hidden="true">{t('mobile.openDocumentSubtitle')}</span>
                  <IconChevronRightOutlineRegular size={16} className={css.mobileConfigChevron} aria-hidden="true" />
                </div>
              </div>
            )}
          </nav>
        )}
        <div className={css.header}>
          {!mobileMasterDetail && <div className={css.actions}>{renderSlot('settings.action', {})}</div>}
          {!mobileMode && (
            <button type="button" className={css.close} onClick={onClose}>
              <IconCloseOutlineRegular size={14} />
              <span className={css.hiddenLabel}>{renderSlot('settings.close', {})}</span>
            </button>
          )}
        </div>
        {!inMobileList && (
          <div
            key={active ?? 'empty'}
            className={css.options}
            data-section-enter={mobileMasterDetail && navDirection === 'forward' ? 'forward' : 'fade'}
          >
            {active !== undefined && renderFactorySlot('settings.section.view', { id: active, close: onClose })}
          </div>
        )}
      </div>
    </div>
  ), document.body)
}

/**
 * Render the settings trigger and panel.
 * @param props - composed slot props (contract/slots.ts).
 * @returns the settings shell element tree.
 */
export function SettingsRoot(props: SettingsRootComponentProps) {
  const {
    wide, reconnect, useConnectionState, useSections, useOnboardingSteps, useSessions, renderSlot, renderFactorySlot, t,
    useDesktopUpdate, openDesktopUpdate, useStore, actions, useShortcuts,
  } = props
  const { open, activeId } = useStore(state => state)
  const shortcut = useShortcuts(rows => rows.find(row => row.id === 'settings.open'))
  const { close, openSection } = actions
  const [requestedOnboarding, setRequestedOnboarding] = useState<string | undefined>()
  const [completedOnboarding, setCompletedOnboarding] = useState<ReadonlySet<string>>(() => new Set())
  const [showRecovery, setShowRecovery] = useState(false)
  const [holdConnecting, setHoldConnecting] = useState(false)
  const connectingShownAt = useRef<number | undefined>(undefined)

  // The ledger tick keeps the nav rows fresh: registrants re-register with
  // freshly localized text on locale change, and the trigger/header/close
  // seats re-render through their own outlets' subscriptions.
  const rows = useSections(s => s)
  const desktopUpdate = useDesktopUpdate(state => state)
  const connectionState = useConnectionState(state => state)
  const previousConnectionState = useRef(connectionState)
  const onboardingSteps = useOnboardingSteps(s => s)
  const desktopWelcome = 'dshDesktop' in globalThis ? 'welcome-notice' : undefined
  const onboardingScope = useSessions((state) => {
    if (state.phase !== 'ready') return 'pending'
    const main = Object.values(state.byId)
      .find(session => (session.retainedBy.mainView ?? 0) > 0)
    return main === undefined || main.blank ? 'blank' : 'conversation'
  })
  const onboardingStep = requestedOnboarding !== undefined
    ? onboardingSteps.find(step => step.id === requestedOnboarding)
    : onboardingSteps.find(step => !completedOnboarding.has(step.id)
      && (onboardingScope === 'blank' || (onboardingScope === 'conversation' && step.id === desktopWelcome)))

  useEffect(() => {
    if (onboardingScope === 'blank') return
    // The desktop welcome belongs to this launch. Other steps may run again on the next blank session.
    setCompletedOnboarding(done => new Set(desktopWelcome && done.has(desktopWelcome) ? [desktopWelcome] : []))
  }, [desktopWelcome, onboardingScope])

  const onboardingStepSeen = useRef(onboardingStep)
  // An onboarding step owns the viewport and marks `#root` inert. The panel portals
  // beside `#root`, outside that mark, so a step that appears while the panel is open
  // takes the panel down rather than leaving it focusable behind the onboarding mask.
  useEffect(() => {
    const appeared = onboardingStepSeen.current === undefined && onboardingStep !== undefined
    onboardingStepSeen.current = onboardingStep
    if (appeared && open) close()
  }, [onboardingStep, open, close])

  useLayoutEffect(() => {
    const previous = previousConnectionState.current
    previousConnectionState.current = connectionState
    if (connectionState !== 'connected') {
      setShowRecovery(false)
      return
    }
    if (previous !== 'disconnected' && previous !== 'connecting') return
    setShowRecovery(true)
  }, [connectionState])

  // The confirmation window starts when the recovered pill becomes visible,
  // which the connecting minimum-visible hold can delay past the transition.
  useLayoutEffect(() => {
    if (!showRecovery || holdConnecting) return
    const timeout = window.setTimeout(() => { setShowRecovery(false) }, RECOVERY_CONFIRMATION_MS)
    return () => { window.clearTimeout(timeout) }
  }, [showRecovery, holdConnecting])

  useLayoutEffect(() => {
    if (connectionState === 'connecting') {
      connectingShownAt.current = Date.now()
      return
    }
    const shownAt = connectingShownAt.current
    if (shownAt === undefined) return
    connectingShownAt.current = undefined
    const remaining = CONNECTING_MIN_VISIBLE_MS - (Date.now() - shownAt)
    if (remaining <= 0) return
    setHoldConnecting(true)
    const timeout = window.setTimeout(() => { setHoldConnecting(false) }, remaining)
    return () => {
      window.clearTimeout(timeout)
      setHoldConnecting(false)
    }
  }, [connectionState])

  const completeOnboardingStep = useCallback((id: string) => {
    setRequestedOnboarding(undefined)
    setCompletedOnboarding((previous) => {
      if (previous.has(id)) return previous
      return new Set([...previous, id])
    })
  }, [])

  let connectionIndicator: ConnectionIndicatorState | undefined
  if (connectionState === 'connecting' || holdConnecting) {
    connectionIndicator = 'connecting'
  } else if (connectionState === 'disconnected') {
    connectionIndicator = 'disconnected'
  } else if (showRecovery) {
    connectionIndicator = 'recovered'
  }

  return (
    <>
      <div className={clsx(css.triggerRow, !wide && css.railRow)}>
        {renderSlot('settings.launcher', {
          wide, settingsOpen: open, openSettings: (sectionId) => {
            if (sectionId === undefined) actions.open()
            else actions.openSection(sectionId)
          },
          ...(shortcut?.keys.length ? { settingsShortcut: { keys: shortcut.keys, aria: shortcut.aria } } : {}),
          openOnboarding: (id) => { close(); setRequestedOnboarding(id) },
        }, { fallback: <Tooltip disabled={open} label={t('trigger')} shortcutKeys={shortcut?.keys}>
          <button
            type="button"
            className={clsx(css.trigger, !wide && css.rail)}
            aria-label={t('trigger')}
            aria-keyshortcuts={shortcut?.aria}
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => { actions.open() }}
          >
            {renderSlot('settings.trigger', { wide })}
          </button>
        </Tooltip> })}
        <ConnectionIndicator
          state={wide && desktopUpdate.presentation?.phase !== 'installing' ? connectionIndicator : undefined}
          disconnectedLabel={t('connection.error')}
          connectingLabel={t('connection.connecting')}
          recoveredLabel={t('connection.connected')}
          reconnectActionLabel={t('connection.reconnect')}
          restartActionLabel={t('connection.restart')}
          onReconnect={reconnect}
        />
        <DesktopUpdateIndicator wide={wide} hidden={connectionIndicator !== undefined && desktopUpdate.presentation?.phase !== 'installing'}
          t={t} view={desktopUpdate} onOpen={openDesktopUpdate} />
      </div>
      <SettingsPanel
        open={open}
        rows={rows}
        renderSlot={renderSlot}
        renderFactorySlot={renderFactorySlot}
        activeId={activeId}
        onSelect={actions.select}
        onClose={close}
        t={t}
      />
      {/* Dialog chrome and `#root` inert ownership live inside each step's
          visible branch. A step still deciding (private facts loading)
          renders null, so nothing paints or blocks while it decides. */}
      {onboardingStep !== undefined && renderSlot('settings.onboarding', {
        stepId: onboardingStep.id,
        explicit: requestedOnboarding !== undefined,
        complete: () => { completeOnboardingStep(onboardingStep.id) },
        openSection,
      }, { only: onboardingStep.id })}
    </>
  )
}
