/** Modes-page row choosing the tier a new conversation's initial mode follows. */
import { useEffect } from 'react'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { PreferenceRow } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { NewConversationDefaultMode } from '@deepseek-ai/dsh-agent-preset-registry/types'
import type { NewConversationDefaultController } from './new-conversation-default-controller.ts'

/** Tier operations and the state the row renders. */
export interface NewConversationDefaultInjected {
  hooks: {
    /** Tier snapshot bound by the renderer as useNewConversationDefault. */
    newConversationDefault: NewConversationDefaultController['state']
  }
  /** Read the persisted tier. */
  loadNewConversationDefault(): Promise<void>
  /** Commit one tier. */
  saveNewConversationDefault(mode: NewConversationDefaultMode): Promise<void>
}

type Common = InjectFace<NewConversationDefaultInjected> & PropsLocale<'settings.agentPreset'>

/** Tiers in the order the row offers them. */
const TIERS: readonly NewConversationDefaultMode[] = [
  'always-default',
  'last-conversation',
  'last-conversation-in-workspace',
]

/** Locale key naming each tier. */
const TIER_LABEL: Record<NewConversationDefaultMode,
  'newConversation.always' | 'newConversation.lastGlobal' | 'newConversation.lastProject'> = {
  'always-default': 'newConversation.always',
  'last-conversation': 'newConversation.lastGlobal',
  'last-conversation-in-workspace': 'newConversation.lastProject',
}

/**
 * Render the tier a new conversation follows, beside the existing-conversation switch.
 * @param props - Tier operations, snapshot hook and localized text.
 * @returns The settings row.
 */
export function NewConversationDefaultSetting({
  useNewConversationDefault, loadNewConversationDefault, saveNewConversationDefault, t,
}: Common) {
  const state = useNewConversationDefault(value => value)
  useEffect(() => { void loadNewConversationDefault() }, [loadNewConversationDefault])
  const feedback = state.status === 'error' ? t('newConversation.loadFailed')
    : state.failed ? t('newConversation.saveFailed') : undefined
  return <PreferenceRow
    title={t('newConversation.title')}
    description={t('newConversation.hint')}
    feedback={feedback}
    value={state.mode}
    selectedLabel={t(TIER_LABEL[state.mode])}
    options={TIERS.map(id => ({ id, label: t(TIER_LABEL[id]) }))}
    disabled={state.status !== 'ready' || !state.writable || state.saving}
    // The menu offers exactly these tiers, so the chosen value is always one of them.
    onSelect={(value) => { void saveNewConversationDefault(value as NewConversationDefaultMode) }}
  />
}
