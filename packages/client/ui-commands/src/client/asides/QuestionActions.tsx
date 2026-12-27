/** Composer shortcuts keep questions separate from the message and its attachments. */
import { useState } from 'react'
import {
  IconNewChatOutlineRegular, TextActionButton, TextActionDialog,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {
  InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime,
} from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SubmitOutcome } from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import { AsideIcon } from './AsideIcon.tsx'
import { AsideClearRow, type AsideClearInjected } from './ClearSettings.tsx'
import { AsideReasoningRow, type AsideReasoningInjected } from './ReasoningSettings.tsx'

type Kind = 'btw' | 'side'

/** Input to the optional Host preference below the question. */
export interface QuestionPreferenceOwner {
  kind: Kind
  onSaving: (saving: boolean) => void
}

/** Preferences use the same revision-checked writers as General settings. */
export interface QuestionPreferences {
  reasoning: AsideReasoningInjected
  history: AsideClearInjected
}

/** @param props - Current question type and preference readers and writers. @returns One setting for this dialog. */
export function QuestionPreference({ kind, onSaving, reasoning, history, t }:
  PropsRuntime<'conversation.questions.preference'> & PropsLocale<'command'> & InjectFace<QuestionPreferences>) {
  async function write<T>(operation: () => Promise<T>) {
    onSaving(true)
    try { return await operation() }
    finally { onSaving(false) }
  }
  return kind === 'btw'
    ? <AsideReasoningRow compact t={t} load={reasoning.load} save={value => write(() => reasoning.save(value))} />
    : <AsideClearRow compact t={t} load={history.load} save={value => write(() => history.save(value))} />
}

type QuestionProps = PropsRuntime<'conversation.input.shortcuts'> & PropsLocale<'command'>
  & PropsRenderSlots<'conversation.questions.preference'>
  & { ask: (kind: Kind, text: string) => Promise<SubmitOutcome> }

/** @param props - Current main Session, locale, permissions and submission callback. @returns Both independent question triggers. */
export function QuestionActions(props: QuestionProps) {
  const allowed = props.useAccess('session/aside')
  if (!allowed) return null
  return <Questions key={props.sessionId} {...props} />
}

function Questions({ locked, t, ask, renderSlot }: QuestionProps) {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<Kind>('btw')
  const [questions, setQuestions] = useState({ btw: '', side: '' })
  const [saving, setSaving] = useState(false)
  function show(next: Kind) {
    setKind(next)
    setOpen(true)
  }
  const quick = kind === 'btw'
  const question = questions[kind]
  const empty = question.trim() === ''
  const change = (value: string) => { setQuestions(current => ({ ...current, [kind]: value })) }
  const failure = t('dialog.submitFailed')
  return <>
    <TextActionButton label={t('dialog.quick')} icon={<IconNewChatOutlineRegular />}
      disabled={locked} onClick={() => { show('btw') }} />
    <TextActionButton label={t('dialog.side')} icon={<AsideIcon />}
      disabled={locked} onClick={() => { show('side') }} />
    <TextActionDialog open={open} title={t(quick ? 'dialog.quick' : 'dialog.side')}
      description={t(quick ? 'dialog.quickDescription' : 'dialog.sideDescription')}
      inputLabel={t('dialog.question')} placeholder={t('dialog.placeholder')}
      value={question} onChange={change} failure={failure}
      disabled={locked || saving || (quick && empty)}
      closeLabel={t('close')} cancelLabel={t('dialog.cancel')} submitLabel={t(!quick && empty ? 'dialog.openSide' : 'dialog.ask')}
      onDismiss={() => { setOpen(false) }} onSuccess={() => { change(''); setOpen(false) }}
      onSubmit={async () => {
        const result = await ask(kind, question.trim())
        return result.kind === 'success' ? undefined : failure
      }}>
      {renderSlot('conversation.questions.preference', { kind, onSaving: setSaving })}
    </TextActionDialog>
  </>
}
