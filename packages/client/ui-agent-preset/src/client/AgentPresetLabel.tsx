/** Session-header mode card: a passive badge, or an inert card while mode switching is off. */

import { useEffect, useState } from 'react'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { Button, Modal, Tooltip, useMobileSheet } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { PresetIcon } from './PresetIcon.tsx'
// Type-only: pulls the ui-conversation SlotMap merge (the header actions).
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-agent-preset-registry/types'
import type { AgentPresetSettingsState } from './settings-store.ts'
import { presetDisplayText } from './locales.ts'
import { modeTone } from './mode-tone.ts'
import card from './ModeCard.module.css'
import css from './AgentPresetLabel.module.css'

/** Registration-side business face for the header label. */
export interface AgentPresetLabelInjected {
  hooks: {
    /** Roster snapshot bound by the renderer as useAgentPresets. */
    agentPresets: SnapshotStore<AgentPresetSettingsState>
  }
  /** Read the roster, so the label can show a name rather than an id. */
  load: () => Promise<void>
  /** Open the Modes settings page from the mobile locked-mode explanation sheet. */
  openModeSettings?: () => void
}

/** Full component props. */
export type AgentPresetLabelProps =
  PropsRuntime<'conversation.session.header.actions'>
  & PropsLocale<'settings.agentPreset'>
  & InjectFace<AgentPresetLabelInjected>

/**
 * Render this session's agent-preset name beside its title.
 * @param props - composed slot props.
 * @param props.locked - Render the mode-change affordance disabled: switching is off, so the card stays visible but inert.
 * @returns the mode card, or null when the session records no preset.
 */
export function AgentPresetLabel({
  sessionId, useSessions, useAgentPresets, load, openModeSettings, t, locked = false,
}: AgentPresetLabelProps & { locked?: boolean }) {
  const [lockedSheetOpen, setLockedSheetOpen] = useState(false)
  const mobileSheet = useMobileSheet()
  const preset = useSessions((state) => {
    const value = state.byId[sessionId]?.projectionValues?.agentPreset
    return typeof value === 'string' ? value : undefined
  })
  const options = useAgentPresets(state => state.options)

  useEffect(() => {
    // Deployments that compose no presets never label anything, so the roster
    // is only worth a request once a session reports one.
    if (preset !== undefined) void load()
  }, [preset, load])

  if (preset === undefined) return null

  const option = options.find(entry => entry.id === preset)
  const text = presetDisplayText(option ?? { id: preset }, t)
  const name = text.name
  const tone = card[modeTone(preset)]
  if (locked) {
    if (mobileSheet) {
      const closeSheet = () => { setLockedSheetOpen(false) }
      return (
        <>
          <button
            type="button"
            className={`${card.card} ${tone} ${css.locked}`}
            aria-disabled="true"
            aria-haspopup="dialog"
            aria-expanded={lockedSheetOpen}
            aria-label={t('modeSwitch.current', { mode: name })}
            onClick={() => { setLockedSheetOpen(true) }}
          >
            <PresetIcon key={preset} id={preset} size={14} className={card.icon} />
            {name}
          </button>
          <Modal
            open={lockedSheetOpen}
            mobileSheet
            onClose={closeSheet}
            title={t('modeSwitch.current', { mode: name })}
            closeLabel={t('close')}
            footer={(
              <>
                <Button variant="outline" onClick={closeSheet}>{t('close')}</Button>
                {openModeSettings !== undefined && (
                  <Button
                    variant="primary"
                    onClick={() => {
                      closeSheet()
                      openModeSettings()
                    }}
                  >
                    {t('modeSwitch.openSettings')}
                  </Button>
                )}
              </>
            )}
          >
            <div className={css.lockedSheetBody}>
              <div className={css.lockedSheetBadgeRow}>
                <span className={`${card.card} ${tone} ${css.lockedSheetBadge}`}>
                  <PresetIcon id={preset} size={15} />
                  <span>{name}</span>
                </span>
              </div>
              {text.description !== undefined && text.description !== '' && (
                <p className={css.lockedSheetDesc}>{text.description}</p>
              )}
              <p className={css.lockedSheetReason}>{t('modeSwitch.disabled')}</p>
            </div>
          </Modal>
        </>
      )
    }
    return (
      <Tooltip label={t('modeSwitch.disabled')} side="bottom" portal openOnClick>
        <button type="button" className={`${card.card} ${tone} ${css.locked}`} aria-disabled="true"
          aria-label={t('modeSwitch.current', { mode: name })}>
          <PresetIcon key={preset} id={preset} size={14} className={card.icon} />
          {name}
        </button>
      </Tooltip>
    )
  }
  return (
    <span className={`${card.card} ${tone} ${css.passive}`} title={text.description ?? t('headerHint')}>
      <PresetIcon key={preset} id={preset} size={14} className={card.icon} />
      {name}
    </span>
  )
}
