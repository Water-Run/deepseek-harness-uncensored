/** Built-in YAML configuration file editor modal for Android, headless Linux, and Web hosts. */

import { useSyncExternalStore } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Button, Modal, StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SettingsDocumentStore } from './settings-document-store.ts'
import css from './SettingsDocumentEditor.module.css'

/** Props for {@link SettingsDocumentEditor}. */
export interface SettingsDocumentEditorProps {
  /** Shared document store managing read/write/validation state. */
  controller: SettingsDocumentStore
  /** Localized `settings` dictionary lookup. */
  t: PropsLocale<'settings'>['t']
}

/**
 * Render the in-app configuration editor dialog whenever the store opens it.
 * Supports Tab indentation, Ctrl/Cmd+S saving, Reset, inline validation/rollback errors,
 * and mobile bottom-sheet presentation on phones.
 * @param props - document store and locale lookup.
 * @returns modal editor while open, or null while closed.
 */
export function SettingsDocumentEditor({ controller, t }: SettingsDocumentEditorProps): ReactNode {
  const editor = useSyncExternalStore(
    listener => controller.editorStore.subscribe(listener),
    () => controller.editorStore.getSnapshot(),
  )
  const dirty = editor.draft !== editor.savedContent
  const canSave = !editor.loading && !editor.saving && dirty && editor.error?.kind !== 'load'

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
      title={t('editor.title')}
      closeLabel={t('close')}
      className={css.dialog ?? ''}
      contentClassName={css.content ?? ''}
      enter="fade"
      mobileSheet
      footer={(
        <div className={css.footerBar}>
          {dirty && (
            <Button
              variant="ghost"
              size="sm"
              disabled={editor.saving || editor.loading}
              onClick={() => { controller.resetDraft() }}
            >
              {t('editor.reset')}
            </Button>
          )}
          <span className={css.footerSpacer} />
          <Button
            variant="outline"
            disabled={editor.saving}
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
        </div>
      )}
    >
      <div className={css.metaBar}>
        {editor.fileName !== '' && <span className={css.fileBadge}>{editor.fileName}</span>}
        {dirty && <span className={css.dirtyBadge}>{t('editor.unsaved')}</span>}
      </div>
      <div className={css.editorWrap}>
        {editor.error !== null && (
          <div className={css.errorBanner} role="alert">
            <span>
              {t(editor.error.kind === 'load' ? 'editor.loadFailed' : 'editor.saveFailed', { message: editor.error.message })}
            </span>
            {editor.error.kind === 'load' && (
              <Button variant="outline" size="sm" onClick={() => { void controller.openEditor() }}>
                {t('editor.retry')}
              </Button>
            )}
          </div>
        )}
        {editor.loading
          ? (
            <div className={css.statusRow} role="status">
              <StateDot state="ongoing" size={16} />
              <span>{t('editor.loading')}</span>
            </div>
          )
          : editor.error?.kind === 'load'
            ? null
            : (
              <textarea
                className={css.textarea}
                aria-label={t('editor.fieldLabel')}
                value={editor.draft}
                disabled={editor.saving}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                onChange={(event) => { controller.setDraft(event.target.value) }}
                onKeyDown={handleKeyDown}
              />
            )}
      </div>
    </Modal>
  )
}
