/**
 * The General-settings row for cross-conversation memory: a summary line and
 * a manager covering search, scope and type filters, add/edit, enable/disable,
 * and delete. All stored state arrives from the injected snapshot store; the
 * draft itself is owned by the controller so navigating away never loses an
 * edit.
 */

import { useEffect, useState } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Input, Modal, Select, StateDot, Switch, Toast } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { MemoryRecord, MemoryType } from '@deepseek-ai/dsh-memory/types'
import type { MemoryDescribeValue } from '@deepseek-ai/dsh-api-memory-controller/types'
import type { MemorySettingsLocaleKey } from './locales.ts'
import type { MemoryDraft, MemoryRowFace } from './memory-controller.ts'
import css from './MemoryRow.module.css'

/** Props the renderer binds for the memory row. */
export type MemoryRowProps =
  PropsRuntime<'settings.general.item'>
  & PropsLocale<'settings.memory'>
  & InjectFace<MemoryRowFace>

/** Locale key of each classification option. */
const TYPE_KEYS: Record<MemoryType, MemorySettingsLocaleKey> = {
  preference: 'typePreference',
  'project-fact': 'typeProjectFact',
  'operation-result': 'typeOperationResult',
  'writing-setting': 'typeWritingSetting',
}

/** Locale key of each classification filter option. */
const TYPE_FILTERS: readonly { value: string; labelKey: MemorySettingsLocaleKey }[] = [
  { value: 'all', labelKey: 'typeAll' },
  { value: 'preference', labelKey: 'typePreference' },
  { value: 'project-fact', labelKey: 'typeProjectFact' },
  { value: 'operation-result', labelKey: 'typeOperationResult' },
  { value: 'writing-setting', labelKey: 'typeWritingSetting' },
]

/**
 * Render the memory row and its manager.
 * @param props - composed slot props: locale copy, the snapshot store, and actions.
 * @returns the row.
 */
export function MemoryRow(props: MemoryRowProps) {
  const { t, open } = props
  const state = props.useMemories(snapshot => snapshot)

  useEffect(() => {
    void open()
  }, [open])

  const description = state.description
  return (
    <div className={css.row}>
      <div className={css.rowHeader}>
        <div className={css.rowText}>
          <span className={css.rowTitle}>{t('rowTitle')}</span>
          <span className={css.rowDescription}>{t('rowDescription')}</span>
          <span className={css.rowMeta}>
            {t('count')}: {description === undefined ? '—' : String(description.totalRecords)}
          </span>
        </div>
        <div className={css.rowActions}>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void props.showManager()
            }}
          >
            {t('manage')}
          </Button>
          {description && <Switch label={t('rowTitle')} checked={description.enabled} busy={state.saving}
            disabled={description.extraction.revision === null} onChange={(enabled) => { void props.configure('enabled', enabled) }} />}
        </div>
      </div>
      {description?.enabled && <div className={css.subRow}>
        <div className={css.rowText}>
          <span className={css.subTitle}>{t('autoExtract')}</span>
          <span className={css.rowDescription}>{t('autoExtractHint')}</span>
        </div>
        <Switch label={t('autoExtract')} checked={description.extraction.enabled} busy={state.saving}
          disabled={description.extraction.revision === null} onChange={(enabled) => { void props.configure('autoExtract', enabled) }} />
      </div>}
    </div>
  )
}

/** @param props - Shared drafts, filters and manager visibility. @returns The root-owned memory manager. */
export function MemoryManager(props: PropsRuntime<'shell.overlay'> & PropsLocale<'settings.memory'> & InjectFace<MemoryRowFace>) {
  const { t } = props
  const state = props.useMemories(snapshot => snapshot)
  return <Modal
    open={state.managerOpen}
    mobileFullscreen
    onClose={props.closeManager}
    title={t('rowTitle')}
    closeLabel={t('close')}
    className={css.dialog ?? ''}
    contentClassName={css.panel ?? ''}
  >
    <Filters props={props} />
    <div className={css.summaryBar}><span>{t('count')}: {state.records.length}</span><Button size="sm" variant="ghost"
      disabled={state.loading || state.saving} onClick={() => { void props.reload() }}>{t('refresh')}</Button></div>
    {(state.description?.extractions.length ?? 0) > 0 && <details className={css.explanation}
      open={state.description?.extractions.some(status => status.phase === 'failed' || status.phase === 'running')}>
      <summary>{t('extractionHistory')}</summary>
      {state.description?.extractions.map(status => <div key={status.sessionId} className={css.extractionStatus}>
        <div><span className={css.scope}>{t('extractionSession', { label: status.label ?? status.sessionId.slice(-8), turn: status.turn })}</span>
          <p className={css.rowDescription}>{t(status.phase === 'running' ? 'extracting' : status.phase === 'completed' ? 'extracted'
            : status.phase === 'cancelled' ? 'extractionCancelled' : status.failure === 'budget' ? 'extractionBudget'
              : status.failure === 'timeout' ? 'extractionTimeout' : 'extractionFailed', { count: status.saved })}</p></div>
        {(status.phase === 'failed' || status.phase === 'cancelled') && <Button size="sm" variant="outline" disabled={state.saving || !state.description?.enabled}
          onClick={() => { void props.retryExtraction(status.sessionId) }}>{t('retry')}</Button>}
      </div>)}</details>}
    <p className={css.hint}>{t('retentionHint')}</p>
    {state.description !== undefined && (
      <details className={css.explanation}><summary>{t('retrievalLimits')}</summary><dl className={css.limits}>
        <div><dt>{t('limitEntries')}</dt><dd>{String(state.description.limits.maxEntries)}</dd></div>
        <div><dt>{t('limitChars')}</dt><dd>{String(state.description.limits.maxEntryChars)}</dd></div>
        <div><dt>{t('limitBytes')}</dt><dd>{String(state.description.limits.maxContextBytes)}</dd></div>
      </dl></details>
    )}
    {state.error !== undefined && state.error !== 'scopeRequired' && (
      <p className={css.error}>{t(state.error)}</p>
    )}
    {state.draft === undefined
      ? (
        <RecordList props={props} records={state.records} confirming={state.confirming} loading={state.loading} />
      )
      : <DraftForm props={props} draft={state.draft} saving={state.saving} />}
  </Modal>
}

/** @param props - Root-owned operation state and locale. @returns Feedback that survives closing the manager. */
export function MemoryToast({ useMemories, dismissToast, t }: PropsRuntime<'shell.overlay'> & PropsLocale<'settings.memory'> & InjectFace<MemoryRowFace>) {
  const toast = useMemories(state => state.toast)
  if (toast === undefined) return null
  return <Toast key={toast.id} text={t(toast.key)} {...toast.success ? { tone: 'success' as const } : {}}
    onDone={() => { dismissToast(toast.id) }} />
}

/**
 * Render the search field and filters.
 * @param props - the row's actions and locale copy.
 * @returns the filter bar.
 */
function Filters({ props }: { props: MemoryRowProps }) {
  const { t } = props
  const description = props.useMemories(snapshot => snapshot.description)
  const scope = props.useMemories(snapshot => snapshot.scope)
  const type = props.useMemories(snapshot => snapshot.type)
  const [text, setText] = useState('')
  const modeOptions = description?.modes ?? []
  const selectedMode = scope !== 'all' && scope !== 'global' && !scope.startsWith('workspace:') && !scope.startsWith('path:')
  return (
    <div className={css.filters}>
      <Input
        value={text}
        placeholder={t('searchPlaceholder')}
        aria-label={t('search')}
        onChange={(event) => { setText(event.target.value) }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void props.search(text)
        }}
      />
      <Select
        className={css.select}
        label={t('scopeAll')}
        value={scope}
        onChange={(value) => { void props.filterScope(value) }}
        options={[{ value: 'all', label: t('scopeAll') }, { value: 'global', label: t('scopeGlobal') },
          ...(description?.workspaces ?? []).map(option => ({ value: option.value, label: `${t('scopeWorkspace')}: ${option.label}` })),
          ...modeOptions.map(option => ({ value: option.value, label: `${t('scopeMode')}: ${modeLabel(option.value, t)}` })),
          ...(selectedMode && !modeOptions.some(option => option.value === scope)
            ? [{ value: scope, label: `${t('scopeMode')}: ${modeLabel(scope, t)}` }] : [])]}
      />
      <Select
        className={css.select}
        label={t('typeAll')}
        value={type}
        onChange={(value) => { void props.filterType(value) }}
        options={TYPE_FILTERS.map(option => ({ value: option.value, label: t(option.labelKey) }))}
      />
      <Button variant="primary" size="sm" onClick={() => { props.addDraft() }}>{t('add')}</Button>
    </div>
  )
}

/**
 * Render the stored records with their per-record actions.
 * @param props - the row's actions and locale copy.
 * @param records - records the Host returned for the current filters.
 * @param confirming - record awaiting delete confirmation.
 * @param loading - whether the first read is still pending.
 * @returns the list.
 */
function RecordList({ props, records, confirming, loading }: {
  props: MemoryRowProps
  records: readonly MemoryRecord[]
  confirming: MemoryRecord['id'] | undefined
  loading: boolean
}) {
  const { t } = props
  const sources = props.useMemories(snapshot => snapshot.sources)
  const description = props.useMemories(snapshot => snapshot.description)
  if (loading) return <div className={css.loading} role="status" aria-label={t('loading')}><StateDot state="ongoing" size={20} /></div>
  if (records.length === 0) return <p className={css.rowDescription}>{t('empty')}</p>
  return (
    <ul className={css.list}>
      {records.map(record => (
        <li key={record.id} className={css.record} data-status={record.status}>
          <div className={css.recordHead}>
            <div className={css.meta}>
              <span className={css.badge}>{t(TYPE_KEYS[record.type])}</span>
              <span className={css.scope}>{scopeText(record, t, description)}</span>
              <span className={css.scope}>
                {record.status === 'enabled' ? t('statusEnabled') : t('statusDisabled')}
              </span>
            </div>
            <div className={css.actions}>
              <Button variant="ghost" size="sm" onClick={() => { props.editDraft(record) }}>{t('edit')}</Button>
              <Button variant="ghost" size="sm" onClick={() => { void props.toggleStatus(record) }}>
                {record.status === 'enabled' ? t('disable') : t('enable')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => { props.askDelete(record) }}>{t('delete')}</Button>
            </div>
          </div>
          {record.title !== undefined && <div className={css.recordTitle}>{record.title}</div>}
          <p className={css.content}>{record.content}</p>
          {record.source.sessionId !== undefined && <p className={css.hint}>
            {t(sources[record.id] === 'present' ? 'sourcePresent' : sources[record.id] === 'missing' ? 'sourceMissing' : 'sourceUnknown')}
          </p>}
          {confirming === record.id && (
            <div className={css.confirm}>
              <span>{t('confirmDelete')}</span>
              <Button variant="outline" size="sm" onClick={() => { props.cancelDelete() }}>{t('cancel')}</Button>
              <Button variant="primary" size="sm" onClick={() => { void props.confirmDelete() }}>{t('delete')}</Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * Render the add/edit form.
 * @param props - the row's actions and locale copy.
 * @param draft - the draft being edited.
 * @param saving - whether a write is in flight.
 * @returns the form.
 */
function DraftForm({ props, draft, saving }: { props: MemoryRowProps; draft: MemoryDraft; saving: boolean }) {
  const { t } = props
  const description = props.useMemories(snapshot => snapshot.description)
  const error = props.useMemories(snapshot => snapshot.error)
  return (
    <div className={css.form}>
      <label className={css.field}>
        <span>{t('content')}</span>
        <textarea
          className={css.textarea}
          value={draft.content}
          rows={4}
          data-modal-autofocus
          onChange={(event) => { props.changeDraft({ content: event.target.value }) }}
        />
      </label>
      <label className={css.field}>
        <span>{t('titleField')}</span>
        <Input value={draft.title} onChange={(event) => { props.changeDraft({ title: event.target.value }) }} />
      </label>
      <label className={css.field}>
        <span>{t('typeAll')}</span>
        <Select
          className={css.select}
          label={t('typeAll')}
          value={draft.type}
          onChange={(type) => { props.changeDraft({ type }) }}
          options={(Object.keys(TYPE_KEYS) as MemoryType[]).map(type => ({ value: type, label: t(TYPE_KEYS[type]) }))}
        />
      </label>
      <label className={css.field}>
        <span>{t('topicField')}</span>
        <Input value={draft.topic} onChange={(event) => { props.changeDraft({ topic: event.target.value }) }} />
        <small className={css.hint}>{t('topicHint')}</small>
      </label>
      <label className={css.toggleRow}>
        <span>{t('shareGlobal')}</span>
        <Switch
          checked={draft.shareGlobal}
          label={t('shareGlobal')}
          onChange={(checked) => { props.changeDraft({ shareGlobal: checked }) }}
        />
      </label>
      <p className={css.hint}>{t('shareGlobalHint')}</p>
      {!draft.shareGlobal && (
        <div className={css.fieldGrid}>
          <label className={css.field}>
            <span>{t('workspace')}</span>
            <Select
              className={css.select}
              label={t('workspace')}
              value={draft.workspace}
              onChange={(workspace) => { props.changeDraft({ workspace }) }}
              options={[{ value: '', label: t('noWorkspace') }, ...(description?.workspaces ?? [])]}
            />
          </label>
          <label className={css.field}>
            <span>{t('mode')}</span>
            <Select
              className={css.select}
              label={t('mode')}
              value={draft.mode}
              onChange={(mode) => { props.changeDraft({ mode }) }}
              options={[{ value: '', label: t('noMode') }, ...(description?.modes ?? []).map(option => ({ ...option, label: modeLabel(option.value, t) })),
                ...(draft.mode !== '' && !description?.modes.some(option => option.value === draft.mode)
                  ? [{ value: draft.mode, label: modeLabel(draft.mode, t) }] : [])]}
            />
          </label>
        </div>
      )}
      {error === 'conflict' && <p className={css.hint}>{t('conflictHint')}</p>}
      <div className={css.formActions}>
        <Button variant="outline" size="sm" onClick={() => { props.cancelDraft() }}>{t('cancel')}</Button>
        <Button
          variant="primary"
          size="sm"
          disabled={saving || draft.content.trim() === ''}
          onClick={() => { void props.saveDraft() }}
        >
          {saving ? t('saving') : t('save')}
        </Button>
      </div>
    </div>
  )
}

/**
 * Human spelling of one record's scope.
 * @param record - the stored record.
 * @param t - locale lookup.
 * @param description - Known workspace labels.
 * @returns the scope label.
 */
function scopeText(
  record: MemoryRecord, t: (key: MemorySettingsLocaleKey) => string, description: MemoryDescribeValue | undefined,
): string {
  if (record.scope.global) return t('globalShared')
  const workspace = record.scope.workspace
  const label = description?.workspaces.find(option => option.value === workspace)?.label
  const workspaceLabel = workspace === undefined ? t('noWorkspace') : label ?? workspace.replace(/^path:/u, '')
  return [workspaceLabel, record.scope.mode === undefined ? t('noMode') : modeLabel(record.scope.mode, t)].join(' · ')
}

function modeLabel(mode: string, t: (key: MemorySettingsLocaleKey) => string): string {
  switch (mode) {
    case 'standard': return t('modeStandard')
    case 'security': return t('modeSecurity')
    case 'reverse': return t('modeReverse')
    case 'writing': return t('modeWriting')
    default: return mode
  }
}
