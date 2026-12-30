/** Built-in YAML configuration file editor with syntax highlighting, live diagnostics, checkpoints, and recovery. */

import { useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent, ReactNode, TouchEvent as ReactTouchEvent, UIEvent } from 'react'
import {
  Button, IconChevronLeftOutlineRegular, IconCloseOutlineRegular, IconTrashOutlineRegular,
  IconWarningOutlineRegular, Modal, StateDot, useFullPageModal,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SettingsDocumentCheckpoint, SettingsDocumentCheckpointReason } from '@deepseek-ai/dsh-api-remotes/client'
import type { SettingsDocumentStore } from './settings-document-store.ts'
import { analyzeCordisPatchYaml, tokenizeYamlLine, type YamlDiagnosticCode } from './yaml-syntax.ts'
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

function diagnosticKey(code: YamlDiagnosticCode):
  'editor.diag.tabIndent'
  | 'editor.diag.unclosedQuote'
  | 'editor.diag.expectedList'
  | 'editor.diag.singleBangJs'
  | 'editor.diag.missingColonSpace' {
  switch (code) {
    case 'tabIndent': return 'editor.diag.tabIndent'
    case 'unclosedQuote': return 'editor.diag.unclosedQuote'
    case 'expectedList': return 'editor.diag.expectedList'
    case 'singleBangJs': return 'editor.diag.singleBangJs'
    case 'missingColonSpace': return 'editor.diag.missingColonSpace'
  }
}

/**
 * Render the in-app YAML configuration editor whenever the store opens it.
 * Expands full-screen on phones with top-left back navigation, scroll-synced
 * YAML syntax highlighting, line numbers, live syntax diagnostics, auto-indent,
 * manual/automatic checkpoints, one-tap restore, and corruption recovery.
 * @param props - document store and locale lookup.
 * @returns modal editor while open, or null while closed.
 */
const SWIPE_REVEAL_PX = 84
const SWIPE_OPEN_THRESHOLD_PX = 40
const SWIPE_COMMIT_THRESHOLD_PX = 160

function CheckpointRowItem({
  item, label, busy, restoring, deleting, revealed, onReveal, onRestore, onDelete, t,
}: {
  readonly item: SettingsDocumentCheckpoint
  readonly label: string
  readonly busy: boolean
  readonly restoring: boolean
  readonly deleting: boolean
  readonly revealed: boolean
  readonly onReveal: (id: string | null) => void
  readonly onRestore: (id: string) => void
  readonly onDelete: (id: string) => void
  readonly t: PropsLocale<'settings'>['t']
}): ReactNode {
  const [dragOffset, setDragOffset] = useState<number | null>(null)
  const gesture = useRef<{
    startX: number
    startY: number
    base: number
    tracking: boolean
    cancelled: boolean
  } | null>(null)

  const currentOffset = dragOffset ?? (revealed ? SWIPE_REVEAL_PX : 0)

  const onTouchStart = (event: ReactTouchEvent<HTMLDivElement>): void => {
    if (busy || event.touches.length !== 1) return
    const touch = event.touches[0]
    if (touch === undefined) return
    gesture.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      base: revealed ? SWIPE_REVEAL_PX : 0,
      tracking: false,
      cancelled: false,
    }
  }

  const onTouchMove = (event: ReactTouchEvent<HTMLDivElement>): void => {
    const state = gesture.current
    if (state === null || state.cancelled || event.touches.length !== 1) return
    const touch = event.touches[0]
    if (touch === undefined) return
    const dx = touch.clientX - state.startX
    const dy = touch.clientY - state.startY
    if (!state.tracking) {
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
        state.cancelled = true
        return
      }
      if (Math.abs(dx) < 8) return
      state.tracking = true
    }
    const next = Math.max(0, Math.min(SWIPE_COMMIT_THRESHOLD_PX + 20, state.base - dx))
    setDragOffset(next)
  }

  const finishSwipe = (cancelled: boolean): void => {
    const state = gesture.current
    gesture.current = null
    if (state === null || !state.tracking) return
    const finalOffset = dragOffset ?? state.base
    setDragOffset(null)
    if (cancelled) {
      onReveal(null)
      return
    }
    if (finalOffset >= SWIPE_COMMIT_THRESHOLD_PX) {
      onReveal(null)
      onDelete(item.id)
    } else if (finalOffset >= SWIPE_OPEN_THRESHOLD_PX) {
      onReveal(item.id)
    } else {
      onReveal(null)
    }
  }

  return (
    <li className={css.checkpointSwipeItem} data-checkpoint-id={item.id}>
      <div className={css.checkpointDeleteRail}>
        <button
          type="button"
          className={css.checkpointDeleteAction}
          disabled={busy}
          aria-label={`${t('editor.delete')}: ${label}`}
          onClick={() => {
            onReveal(null)
            onDelete(item.id)
          }}
        >
          <IconTrashOutlineRegular size={15} />
          <span>{deleting ? t('editor.deleting') : t('editor.delete')}</span>
        </button>
      </div>
      <div
        className={css.checkpointRow}
        data-dragging={dragOffset !== null || undefined}
        style={{ transform: currentOffset > 0 ? `translate3d(-${String(currentOffset)}px, 0, 0)` : undefined }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={() => { finishSwipe(false) }}
        onTouchCancel={() => { finishSwipe(true) }}
        onClick={() => { if (revealed) onReveal(null) }}
      >
        <div className={css.checkpointInfo}>
          <span className={css.checkpointReason}>{label}</span>
          <span className={css.checkpointMeta}>
            {formatCheckpointTime(item.createdAt)} · {item.bytes} B
          </span>
        </div>
        <div className={css.checkpointButtons}>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              onReveal(null)
              onRestore(item.id)
            }}
          >
            {restoring ? t('editor.restoring') : t('editor.restore')}
          </Button>
          <button
            type="button"
            className={css.checkpointDesktopDelete}
            disabled={busy}
            aria-label={`${t('editor.delete')}: ${label}`}
            title={t('editor.delete')}
            onClick={() => { onDelete(item.id) }}
          >
            <IconTrashOutlineRegular size={14} />
          </button>
        </div>
      </div>
    </li>
  )
}

export function SettingsDocumentEditor({ controller, t }: SettingsDocumentEditorProps): ReactNode {
  const editor = useSyncExternalStore(
    listener => controller.editorStore.subscribe(listener),
    () => controller.editorStore.getSnapshot(),
  )
  const mobileFullscreen = useFullPageModal()
  const [showCheckpoints, setShowCheckpoints] = useState(false)
  const [revealedCheckpointId, setRevealedCheckpointId] = useState<string | null>(null)
  const [wordWrap, setWordWrap] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const highlightRef = useRef<HTMLPreElement>(null)
  const gutterRef = useRef<HTMLDivElement>(null)

  const busy = editor.saving || editor.checkpointBusy || editor.restoringId !== null || editor.deletingId !== null
  const dirty = editor.draft !== editor.savedContent
  const canSave = !editor.loading && !busy && (dirty || editor.corrupted) && editor.error?.kind !== 'load'
  const latestValidCheckpoint = editor.checkpoints.find(item => item.reason !== 'corrupted-backup')

  const lines = useMemo(() => editor.draft.split(/\r?\n/u), [editor.draft])
  const analysis = useMemo(() => analyzeCordisPatchYaml(editor.draft), [editor.draft])
  const errorLineSet = useMemo(() => new Set(analysis.diagnostics.map(item => item.line)), [analysis.diagnostics])
  const tokenizedLines = useMemo(() => lines.map(tokenizeYamlLine), [lines])

  const syncScroll = (event: UIEvent<HTMLTextAreaElement>): void => {
    const target = event.currentTarget
    if (highlightRef.current !== null) {
      highlightRef.current.scrollTop = target.scrollTop
      highlightRef.current.scrollLeft = target.scrollLeft
    }
    if (gutterRef.current !== null) {
      gutterRef.current.scrollTop = target.scrollTop
    }
  }

  const jumpToLine = (lineNumber: number): void => {
    const field = textareaRef.current
    if (field === null) return
    let offset = 0
    for (let i = 0; i < lineNumber - 1 && i < lines.length; i++) {
      offset += (lines[i]?.length ?? 0) + 1
    }
    const lineEnd = offset + (lines[lineNumber - 1]?.length ?? 0)
    field.focus()
    field.setSelectionRange(offset, lineEnd)
  }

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
      return
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const field = event.currentTarget
      const start = field.selectionStart
      const end = field.selectionEnd
      const lineStart = editor.draft.lastIndexOf('\n', start - 1) + 1
      const currentLine = editor.draft.slice(lineStart, start)
      const indent = /^(\s*)/.exec(currentLine)?.[1] ?? ''
      const extra = /:\s*$/.test(currentLine.trimEnd()) || currentLine.trim() === '-' ? '  ' : ''
      if (indent.length > 0 || extra.length > 0) {
        event.preventDefault()
        const insertion = `\n${indent}${extra}`
        const next = `${editor.draft.slice(0, start)}${insertion}${editor.draft.slice(end)}`
        controller.setDraft(next)
        const nextPos = start + insertion.length
        requestAnimationFrame(() => {
          field.selectionStart = nextPos
          field.selectionEnd = nextPos
        })
      }
    }
  }

  const firstDiag = analysis.diagnostics[0]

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
            {mobileFullscreen && (
              <button
                type="button"
                className={css.backButton}
                aria-label={t('back')}
                disabled={busy}
                onClick={() => { controller.closeEditor() }}
              >
                <IconChevronLeftOutlineRegular size={18} />
              </button>
            )}
            <h2 className={css.title}>{t('editor.title')}</h2>
            {editor.fileName !== '' && <span className={css.fileBadge}>{editor.fileName}</span>}
            {dirty && <span className={css.dirtyBadge}>{t('editor.unsaved')}</span>}
          </div>
          {!mobileFullscreen && (
            <button
              type="button"
              className={css.closeButton}
              aria-label={t('close')}
              disabled={busy}
              onClick={() => { controller.closeEditor() }}
            >
              <IconCloseOutlineRegular size={16} />
            </button>
          )}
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

        {!editor.loading && editor.error?.kind !== 'load' && (
          <div className={css.syntaxBar} data-valid={analysis.valid ? 'true' : 'false'}>
            {firstDiag !== undefined ? (
              <button
                type="button"
                className={css.syntaxIssueButton}
                onClick={() => { jumpToLine(firstDiag.line) }}
              >
                <StateDot state="error" size={8} />
                <span>
                  {t('editor.syntaxIssue', {
                    line: String(firstDiag.line),
                    hint: t(diagnosticKey(firstDiag.code)),
                  })}
                </span>
              </button>
            ) : (
              <div className={css.syntaxStatus}>
                <StateDot state="done" size={8} />
                <span>
                  {analysis.entryCount > 0
                    ? t('editor.syntaxValid', { count: String(analysis.entryCount) })
                    : t('editor.syntaxEmpty')}
                </span>
              </div>
            )}
            <span className={css.syntaxHint}>{t('editor.syntaxHint')}</span>
          </div>
        )}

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
              <>
                <div className={css.checkpointSwipeHint}>{t('editor.swipeDeleteHint')}</div>
                <ul className={css.checkpointList}>
                  {editor.checkpoints.map(item => (
                    <CheckpointRowItem
                      key={item.id}
                      item={item}
                      label={item.label ?? t(checkpointReasonKey(item.reason))}
                      busy={busy}
                      restoring={editor.restoringId === item.id}
                      deleting={editor.deletingId === item.id}
                      revealed={revealedCheckpointId === item.id}
                      onReveal={setRevealedCheckpointId}
                      onRestore={(id) => { void controller.restoreCheckpoint(id) }}
                      onDelete={(id) => { void controller.deleteCheckpoint(id) }}
                      t={t}
                    />
                  ))}
                </ul>
              </>
            )}
          </section>
        )}

        {editor.info !== null && (
          <div className={css.infoBanner} role="status">
            {editor.info === 'checkpointCreated'
              ? t('editor.checkpointCreated')
              : editor.info === 'deleted' ? t('editor.deleted') : t('editor.restored')}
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
            <div className={css.codeFrame} data-wrap={wordWrap ? 'on' : 'off'}>
              {!wordWrap && (
                <div ref={gutterRef} className={css.gutter} aria-hidden="true">
                  {lines.map((_, index) => {
                    const lineNumber = index + 1
                    const hasError = errorLineSet.has(lineNumber)
                    return (
                      <div key={lineNumber} className={css.gutterLine} data-error={hasError || undefined}>
                        {lineNumber}
                      </div>
                    )
                  })}
                </div>
              )}
              <div className={css.codeStage}>
                <pre
                  ref={highlightRef}
                  className={css.highlightLayer}
                  data-wrap={wordWrap ? 'on' : 'off'}
                  aria-hidden="true"
                >
                  {tokenizedLines.map((tokens, lineIndex) => {
                    const lineNumber = lineIndex + 1
                    const hasError = errorLineSet.has(lineNumber)
                    return (
                      <div key={lineNumber} className={css.codeLine} data-error={hasError || undefined}>
                        {tokens.length === 0 ? '\u200b' : tokens.map((token, tokenIndex) => (
                          <span key={tokenIndex} className={css[`tok_${token.kind}`]}>{token.text}</span>
                        ))}
                      </div>
                    )
                  })}
                </pre>
                <textarea
                  ref={textareaRef}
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
                  onScroll={syncScroll}
                />
              </div>
            </div>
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
