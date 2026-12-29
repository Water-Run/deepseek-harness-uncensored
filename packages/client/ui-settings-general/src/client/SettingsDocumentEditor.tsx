/** Built-in YAML configuration file editor with durable checkpoints, restore, and corruption recovery. */

import { useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import {
  Button, IconCloseOutlineRegular, IconWarningOutlineRegular, Modal, StateDot,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SettingsDocumentCheckpointReason } from '@deepseek-ai/dsh-api-remotes/client'
import type { SettingsDocumentStore } from './settings-document-store.ts'
import css from './SettingsDocumentEditor.module.css'

/** Props for {@link SettingsDocumentEditor}. */
export interface SettingsDocumentEditorProps {
  /** Shared document store managing read/write/checkpoint/recovery state. */
  controller: SettingsDocumentStore
  /** Localized `settings` dictionary lookup. */
  t: PropsLocale<'settings'>['t']
}

function formatCheckpointTime(epochMs: number): string {
  const date = new Date(epochMs)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function checkpointReasonKey(reason: SettingsDocumentCheckpointReason):
  'editor.reason.manual'
  | 'editor.reason.auto-before-save'
  | 'editor.reason.auto-before-restore'
  | 'editor.reason.corrupted-backup' {
  switch (reason) {
    case 'manual': return 'editor.reason.manual'
    case 'auto-before-save': return 'editor.reason.auto-before-save'
    case 'auto-before-restore': return 'editor.reason.auto-before-restore'
    case 'corrupted-backup': return 'editor.reason.corrupted-backup'
  }
}

/**
 * Render the in-app YAML configuration editor whenever the store opens it.
 * Expands full-screen on phones for comfortable editing, supports word-wrap toggle,
 * Tab indentation, Ctrl/Cmd+S saving, manual/automatic checkpoints, one-tap restore,
 * and robust corruption recovery without discarding user drafts.
 * @param props - document store and locale lookup.
 * @returns modal editor while open, or null while closed.
 */
export function SettingsDocumentEditor({ controller, t }: SettingsDocumentEditorProps): ReactNode {
  const editor = useSyncExternalStore(
    listener => controller.editorStore.subscribe(listener),
    () => controller.editorStore.getSnapshot(),
  )
  const [showCheckpoints, setShowCheckpoints] = useState(false)
  const [wordWrap, setWordWrap] = useState(true)

  const busy = editor.saving || editor.checkpointBusy || editor.restoringId !== null
  const dirty = editor.draft !== editor.savedContent
  const canSave = !editor.loading && !busy && (dirty || editor.corrupted) && editor.error?.kind !== 'load'
  const latestValidCheckpoint = editor.checkpoints.find(item => item.reason !== 'corrupted-backup')

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (canSave) void controller.saveEditor()
      return
    }
    if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      const field = event.currentTarget
      const start = field.selectionStart
      const end = field.selectionEnd
      const next = `${editor.draft.slice(0, start)}  ${editor.draft.slice(end)}`
      controller.setDraft(next)
      requestAnimationFrame(() => {
        field.selectionStart = start + 2
        field.selectionEnd = start + 2
      })
    }
  }

  return (
    <Modal
      open={editor.open}
      onClose={() => { controller.closeEditor() }}
      headless
      mobileFullscreen
      title={t('editor.title')}
      className={css.dialog ?? ''}
      enter="fade"
    >
      <div className={css.shell}>
        <header className={css.headerBar}>
          <div className={css.titleGroup}>
            <h2 className={css.title}>{t('editor.title')}</h2>
            {editor.fileName !== '' && <span className={css.fileBadge}>{editor.fileName}</span>}
            {dirty && <span className={css.dirtyBadge}>{t('editor.unsaved')}</span>}
          </div>
          <button
            type="button"
            className={css.closeButton}
            aria-label={t('close')}
            disabled={busy}
            onClick={() => { controller.closeEditor() }}
          >
            <IconCloseOutlineRegular size={16} />
          </button>
        </header>

        <div className={css.toolbar}>
          <Button
            variant="outline"
            size="sm"
            disabled={editor.loading || busy || editor.error?.kind === 'load'}
            onClick={() => { void controller.createCheckpoint() }}
          >
            {editor.checkpointBusy ? t('editor.checkpointSaving') : t('editor.checkpoint')}
          </Button>
          <Button
            variant={showCheckpoints ? 'primary' : 'outline'}
            size="sm"
            disabled={editor.loading}
            aria-expanded={showCheckpoints}
            onClick={() => { setShowCheckpoints(value => !value) }}
          >
            {t('editor.checkpoints', { count: String(editor.checkpoints.length) })}
          </Button>
          <span className={css.toolbarSpacer} />
          <button
            type="button"
            className={css.wrapToggle}
            data-active={wordWrap || undefined}
            aria-pressed={wordWrap}
            onClick={() => { setWordWrap(value => !value) }}
          >
            {t('editor.wrap')}
          </button>
        </div>

        {editor.corrupted && !editor.loading && (
          <div className={css.corruptedBanner} role="alert">
            <div className={css.corruptedHead}>
              <IconWarningOutlineRegular size={16} className={css.corruptedIcon} aria-hidden="true" />
              <div className={css.corruptedCopy}>
                <div className={css.corruptedTitle}>{t('editor.corruptedTitle')}</div>
                {editor.diagnostic !== null && <div className={css.corruptedDetail}>{editor.diagnostic}</div>}
              </div>
            </div>
            <div className={css.corruptedActions}>
              {latestValidCheckpoint !== undefined && (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  onClick={() => { void controller.restoreCheckpoint(latestValidCheckpoint.id) }}
                >
                  {editor.restoringId === latestValidCheckpoint.id ? t('editor.restoring') : t('editor.restoreLatestValid')}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => { void controller.resetCorruptedToEmpty() }}
              >
                {t('editor.resetEmpty')}
              </Button>
            </div>
          </div>
        )}

        {showCheckpoints && (
          <section className={css.checkpointPanel} aria-label={t('editor.checkpoints', { count: String(editor.checkpoints.length) })}>
            {editor.checkpoints.length === 0 ? (
              <div className={css.checkpointEmpty}>{t('editor.checkpointsEmpty')}</div>
            ) : (
              <ul className={css.checkpointList}>
                {editor.checkpoints.map(item => (
                  <li key={item.id} className={css.checkpointRow}>
                    <div className={css.checkpointInfo}>
                      <span className={css.checkpointReason}>
                        {item.label ?? t(checkpointReasonKey(item.reason))}
                      </span>
                      <span className={css.checkpointMeta}>
                        {formatCheckpointTime(item.createdAt)} · {item.bytes} B
                      </span>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => { void controller.restoreCheckpoint(item.id) }}
                    >
                      {editor.restoringId === item.id ? t('editor.restoring') : t('editor.restore')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {editor.info !== null && (
          <div className={css.infoBanner} role="status">
            {editor.info === 'checkpointCreated' ? t('editor.checkpointCreated') : t('editor.restored')}
          </div>
        )}

        {editor.error !== null && (
          <div className={css.errorBanner} role="alert">
            <span>
              {editor.error.kind === 'load'
                ? t('editor.loadFailed', { message: editor.error.message })
                : t('editor.saveFailed', { message: editor.error.message })}
            </span>
            {editor.error.kind === 'load' && (
              <Button variant="outline" size="sm" onClick={() => { void controller.openEditor() }}>
                {t('editor.retry')}
              </Button>
            )}
          </div>
        )}

        <div className={css.editorArea}>
          {editor.loading ? (
            <div className={css.statusRow}>
              <StateDot state="ongoing" />
              <span>{t('editor.loading')}</span>
            </div>
          ) : editor.error?.kind !== 'load' ? (
            <textarea
              className={css.textarea}
              data-wrap={wordWrap ? 'on' : 'off'}
              aria-label={t('editor.fieldLabel')}
              value={editor.draft}
              disabled={busy}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              data-modal-autofocus=""
              onChange={(event) => { controller.setDraft(event.target.value) }}
              onKeyDown={handleKeyDown}
            />
          ) : null}
        </div>

        <footer className={css.footerBar}>
          {dirty && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy || editor.loading}
              onClick={() => { controller.resetDraft() }}
            >
              {t('editor.reset')}
            </Button>
          )}
          <span className={css.footerSpacer} />
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => { controller.closeEditor() }}
          >
            {t('editor.cancel')}
          </Button>
          <Button
            variant="primary"
            disabled={!canSave}
            onClick={() => { void controller.saveEditor() }}
          >
            {editor.saving ? t('editor.saving') : t('editor.save')}
          </Button>
        </footer>
      </div>
    </Modal>
  )
}
