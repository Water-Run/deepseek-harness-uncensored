/** Open a separate objective editor without claiming the conversation draft. */
import { useState } from 'react'
import type { GoalRef } from '@deepseek-ai/dsh-goal/client'
import {
  IconGoalOutlineRegular, Input, PreferenceControlRow, TextActionButton, TextActionDialog,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { GoalActionResult } from './slots.ts'
import css from './GoalShortcut.module.css'

/** Mutations use the revision shown when the editor opened. */
export interface GoalShortcutActions {
  /** Save a new objective or edit the exact goal that supplied the draft. */
  save: (ref: GoalRef | undefined, objective: string, rounds: number | undefined) => Promise<GoalActionResult>
}

type Props = PropsRuntime<'conversation.input.shortcuts'> & PropsLocale<'goal'> & InjectFace<GoalShortcutActions>

/** @param props - Main Session, projected goal and mutation callback. @returns The goal trigger and its editor. */
export function GoalShortcut(props: Props) {
  return <Editor key={props.sessionId} {...props} />
}

function Editor({ locked, t, useProjection, useAccess, save }: Props) {
  const current = useProjection('goal')
  const goal = current?.goal.phase === 'complete' ? undefined : current?.goal
  const canCreate = useAccess('goals/create')
  const canEdit = useAccess('goals/edit')
  const [open, setOpen] = useState(false)
  const [ref, setRef] = useState<GoalRef>()
  const [objective, setObjective] = useState('')
  const [rounds, setRounds] = useState('')
  if (goal === undefined ? !canCreate : !canEdit) return null

  function begin() {
    setRef(goal === undefined ? undefined : { id: goal.id, revision: goal.revision })
    setObjective(goal?.objective ?? '')
    setRounds(goal === undefined ? '' : String(goal.maxGoalRounds))
    setOpen(true)
  }

  const close = () => { setOpen(false) }
  const stale = ref?.id !== goal?.id || ref?.revision !== goal?.revision
  const limit = rounds.trim() === '' ? undefined : Number(rounds)
  const minimum = goal === undefined ? 1 : Math.max(1, current?.roundsStarted ?? 0)
  const invalid = limit === undefined ? ref !== undefined
    : !/^\d+$/.test(rounds.trim()) || !Number.isSafeInteger(limit) || limit < minimum
  const unchanged = goal !== undefined && objective.trim() === goal.objective && limit === goal.maxGoalRounds
  const failure = t('dialog.failure')
  return <>
    <TextActionButton label={t('dialog.goal')} icon={<IconGoalOutlineRegular />} active={goal !== undefined}
      disabled={locked} onClick={begin} />
    <TextActionDialog open={open} title={t(ref === undefined ? 'dialog.create' : 'action.edit')}
      description={t('dialog.description')} closeLabel={t('close')} cancelLabel={t('dialog.cancel')} submitLabel={t('action.save')}
      inputLabel={t('objective.aria')} placeholder={t('dialog.placeholder')}
      value={objective} onChange={setObjective} disabled={locked || stale || invalid || unchanged || !objective.trim()}
      failure={failure} onDismiss={close} onSuccess={close}
      onSubmit={async () => (await save(ref, objective.trim(), limit)).ok ? undefined : failure}>
      <PreferenceControlRow title={t('dialog.rounds')} layout="inline"
        feedback={stale ? t('dialog.changed') : invalid ? t('dialog.invalid', { minimum }) : undefined}>
        <span className={css.limit}><Input inputMode="numeric" aria-label={t('dialog.rounds')}
          placeholder={t('dialog.default')} aria-invalid={invalid}
          value={rounds} onChange={(event) => { setRounds(event.currentTarget.value) }} /></span>
      </PreferenceControlRow>
    </TextActionDialog>
  </>
}
