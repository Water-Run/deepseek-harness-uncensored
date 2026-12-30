/**
 * Writing materials panel: the registry, its selection, and the documents.
 *
 * Every row opens a reader that renders the Markdown document or shows its
 * source; an editor keeps the same switch over the text it edits, and a
 * section header selects or clears all of its usable materials at once.
 *
 * The panel edits documents through the version they were opened at, and a
 * failed save keeps the dialog and its text. Deleting a record removes the
 * registry entry only; the dialog says so before the action.
 */

import { useMemo, useState, type ReactNode } from 'react'
import {
  Button, Checkbox, Input, MarkdownText, Modal, PathLabel, SegmentedControl, Tag,
  IconEditOutlineRegular, IconPlusOutlineRegular, IconTrashOutlineRegular,
  type MarkdownLabels,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { StoryEntryView, StoryListing, StorySection } from '@deepseek-ai/dsh-api-mode-dossiers/types'
import type { MaterialsFailure, MaterialsOperations, MaterialScope } from './contract.ts'
import { Field, FormModal, FailureNote, ProblemNote, type Translate } from './ui.tsx'
import css from './ModeMaterials.module.css'

/** Everything the writing panel needs from its registration. */
export interface WritingPanelProps {
  readonly operations: MaterialsOperations
  readonly t: Translate
  readonly scope: MaterialScope | undefined
  readonly listing: StoryListing | undefined
}

/** How the reader shows a document: rendered Markdown or its source. */
type ReaderView = 'rendered' | 'source'

/** How an editor shows the body it edits: its source, a preview, or both. */
type EditorView = 'edit' | 'preview' | 'split'

/** One document open in the reader or in an editor. */
interface OpenDocument {
  readonly workspaceId: string
  readonly path: string
  readonly title: string
  readonly version: string
  readonly markdown: string
  /** Markdown as last read or saved; an editor compares it with `markdown`. */
  readonly saved: string
}

/** One pending new material. */
interface NewMaterial {
  readonly section: StorySection
  readonly name: string
  readonly title: string
  readonly markdown: string
}

/** Failure from a rejected operation. */
function failureOf(error: unknown): MaterialsFailure {
  if (typeof error === 'object' && error !== null && 'code' in error && 'message' in error
    && typeof error.code === 'string' && typeof error.message === 'string') {
    return { code: error.code, message: error.message }
  }
  return { code: 'mode-dossier/unreadable', message: error instanceof Error ? error.message : String(error) }
}

/** Localized Markdown chrome, memoized so the renderer keeps its cache. */
function useMarkdownLabels(t: Translate): MarkdownLabels {
  const codeLabel = t('writing.codeLabel')
  const copyLabel = t('writing.codeCopy')
  const copiedLabel = t('writing.codeCopied')
  const wrapLabel = t('writing.codeWrap')
  const unwrapLabel = t('writing.codeUnwrap')
  const footnotes = t('writing.footnotes')
  return useMemo(() => ({
    code: { copyLabel, copiedLabel, toolbarLabels: { codeLabel, wrapLabel, unwrapLabel } },
    footnotes,
  }), [codeLabel, copyLabel, copiedLabel, wrapLabel, unwrapLabel, footnotes])
}

/** One material row: its selection, its document, and its record actions. */
function MaterialRow({ entry, t, busy, onToggle, onRead, onEdit, onDelete }: {
  readonly entry: StoryEntryView
  readonly t: Translate
  readonly busy: boolean
  readonly onToggle: (next: boolean) => void
  readonly onRead: () => void
  readonly onEdit: () => void
  readonly onDelete: () => void
}): ReactNode {
  const locked = busy || entry.missing
  return <li className={entry.selected ? `${css.materialRow} ${css.materialRowSelected}` : css.materialRow}
    data-material-path={entry.path}>
    <Checkbox checked={entry.selected} disabled={locked} label={t('writing.select')} className={css.rowSelect}
      title={entry.missing ? t('writing.missingHint') : t('writing.select')} onChange={onToggle} />
    <button type="button" className={css.rowButton} disabled={locked} title={t('writing.openHint')} onClick={onRead}>
      <span className={css.rowTitle}>{entry.title}</span>
      <span className={css.rowMeta}>
        <PathLabel path={entry.path} />
        {entry.bytes === undefined ? null : <span>{` · ${t('writing.bytes', { count: entry.bytes })}`}</span>}
      </span>
    </button>
    {entry.missing ? <Tag tone="warning">{t('writing.missing')}</Tag> : null}
    <span className={css.rowActions}>
      <Button variant="ghost" size="sm" icon={<IconEditOutlineRegular size={16} />} disabled={locked}
        onClick={onEdit}>{t('edit')}</Button>
      <Button variant="ghost" size="sm" icon={<IconTrashOutlineRegular size={16} />} disabled={busy}
        onClick={onDelete}>{t('delete')}</Button>
    </span>
  </li>
}

/** One document's body in the reader: rendered Markdown or its source. */
function ReaderPanel({ view, markdown, t, labels }: {
  readonly view: ReaderView
  readonly markdown: string
  readonly t: Translate
  readonly labels: MarkdownLabels
}): ReactNode {
  if (markdown.trim() === '') return <p className={css.hint}>{t('writing.emptyBody')}</p>
  return view === 'rendered'
    ? <MarkdownText text={markdown} labels={labels} />
    : <pre className={css.source}>{markdown}</pre>
}

/** The body an editor works on: its source, its rendered form, or both. */
function BodyField({ id, label, value, rows, view, dirty, t, labels, onView, onChange }: {
  readonly id: string
  readonly label: string
  readonly value: string
  readonly rows: number
  readonly view: EditorView
  readonly dirty: boolean
  readonly t: Translate
  readonly labels: MarkdownLabels
  readonly onView: (next: EditorView) => void
  readonly onChange: (next: string) => void
}): ReactNode {
  const showsSource = view !== 'preview'
  const showsPreview = view !== 'edit'
  const empty = value.trim() === ''
  return <div className={css.bodyField}>
    <div className={css.bodyHead}>
      <span className={css.fieldLabel}>{label}</span>
      {dirty ? <span className={css.dirty}>{t('unsaved')}</span> : null}
      <span className={css.spacer} />
      <SegmentedControl id={id} value={view} label={t('writing.editorView')} onChange={onView} className={css.viewSwitch}
        options={[
          { value: 'edit', label: t('edit') },
          { value: 'preview', label: t('writing.preview') },
          { value: 'split', label: t('writing.split') },
        ]} />
    </div>
    <div className={css.bodyPanel} data-view={view} id={`${id}-${view}-panel`} aria-labelledby={`${id}-${view}`}>
      {showsSource
        ? <textarea className={css.textareaWide} rows={rows} value={value} aria-label={label}
          onChange={(event) => { onChange(event.target.value) }} />
        : null}
      {showsPreview
        ? (empty
          ? <p className={css.hint}>{t('writing.emptyBody')}</p>
          : <div className={css.preview}><MarkdownText text={value} labels={labels} /></div>)
        : null}
    </div>
  </div>
}

/** Render both material sections, the unregistered documents, and their dialogs. */
export function WritingPanel({ operations, t, scope, listing }: WritingPanelProps): ReactNode {
  const [editor, setEditor] = useState<OpenDocument | undefined>(undefined)
  const [editorView, setEditorView] = useState<EditorView>('edit')
  const [reading, setReading] = useState<OpenDocument | undefined>(undefined)
  const [readerView, setReaderView] = useState<ReaderView>('rendered')
  const [creating, setCreating] = useState<NewMaterial | undefined>(undefined)
  const [createView, setCreateView] = useState<EditorView>('edit')
  const [deleting, setDeleting] = useState<StoryEntryView | undefined>(undefined)
  const [failure, setFailure] = useState<MaterialsFailure | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const labels = useMarkdownLabels(t)
  const selected = listing?.selected ?? []
  const entries = listing?.entries ?? []

  const run = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setFailure(undefined)
    try {
      await work()
    } catch (error: unknown) {
      setFailure(failureOf(error))
    } finally {
      setBusy(false)
    }
  }

  const toggle = async (entry: StoryEntryView, next: boolean): Promise<void> => {
    if (scope === undefined) return
    await run(async () => {
      const paths = next
        ? [...selected, entry.path]
        : selected.filter(path => path !== entry.path)
      await operations.selectStory({ workspaceId: scope.workspaceId, selected: paths })
      await operations.load(scope.workspaceId)
    })
  }

  /** Select or clear every usable material of one section at once. */
  const toggleGroup = async (section: StorySection, use: boolean): Promise<void> => {
    if (scope === undefined) return
    const paths = entries.filter(entry => entry.section === section && !entry.missing).map(entry => entry.path)
    await run(async () => {
      const next = use
        ? [...selected, ...paths.filter(path => !selected.includes(path))]
        : selected.filter(path => !paths.includes(path))
      await operations.selectStory({ workspaceId: scope.workspaceId, selected: next })
      await operations.load(scope.workspaceId)
    })
  }

  /** Read one document into the reader or into the editor. */
  const open = async (entry: StoryEntryView, target: 'reader' | 'editor'): Promise<void> => {
    if (scope === undefined) return
    await run(async () => {
      const document = await operations.readStory({ workspaceId: scope.workspaceId, path: entry.path })
      const opened: OpenDocument = {
        workspaceId: scope.workspaceId,
        path: document.path,
        title: document.title,
        version: document.version,
        markdown: document.markdown,
        saved: document.markdown,
      }
      if (target === 'reader') {
        setReaderView('rendered')
        setReading(opened)
      } else {
        setEditorView('edit')
        setEditor(opened)
      }
    })
  }

  /** Hand the document the reader already loaded to the editor. */
  const editReading = (document: OpenDocument): void => {
    setEditorView('edit')
    setEditor(document)
    setReading(undefined)
  }

  const saveEditor = async (force: boolean): Promise<void> => {
    if (editor === undefined) return
    await run(async () => {
      let version = editor.version
      if (force) {
        // A conflict is resolved by taking the current file as the base on purpose.
        const current = await operations.readStory({ workspaceId: editor.workspaceId, path: editor.path })
        version = current.version
      }
      const document = await operations.writeStory({
        workspaceId: editor.workspaceId,
        path: editor.path,
        expectedVersion: version,
        markdown: editor.markdown,
      })
      setEditor({ ...editor, version: document.version, markdown: document.markdown, saved: document.markdown })
      await operations.load(editor.workspaceId)
    })
  }

  const startCreate = (section: StorySection): void => {
    setCreateView('edit')
    setCreating({ section, name: '', title: '', markdown: '' })
  }

  const create = async (): Promise<void> => {
    if (creating === undefined || scope === undefined) return
    await run(async () => {
      await operations.createStory({
        workspaceId: scope.workspaceId,
        section: creating.section,
        name: creating.name,
        title: creating.title,
        markdown: creating.markdown,
      })
      setCreating(undefined)
      await operations.load(scope.workspaceId)
    })
  }

  const remove = async (): Promise<void> => {
    if (deleting === undefined || scope === undefined) return
    await run(async () => {
      await operations.removeStory({ workspaceId: scope.workspaceId, path: deleting.path })
      setDeleting(undefined)
      await operations.load(scope.workspaceId)
    })
  }

  const adopt = async (entry: StoryEntryView): Promise<void> => {
    if (scope === undefined) return
    await run(async () => {
      await operations.adoptStory({ workspaceId: scope.workspaceId, path: entry.path })
      await operations.load(scope.workspaceId)
    })
  }

  const conflict = failure?.code === 'mode-dossier/conflict'
  const newName = creating?.name.trim() ?? ''
  const newPath = `story/${creating?.section ?? 'style'}/${newName === '' ? '' : `${newName}.md`}`

  return <section className={css.section}>
    <h3 className={css.title}>{t('writing.title')}</h3>
    <p className={css.intro}>{t('writing.intro')}</p>
    {listing?.problem === undefined ? null : <ProblemNote problem={listing.problem} t={t} />}
    {failure === undefined
      ? null
      : <FailureNote failure={failure} t={t} />}
    <div className={css.toolbar}>
      <span className={css.counts}>{t('writing.selectedSummary', { selected: selected.length, total: entries.length })}</span>
      <span className={css.spacer} />
      <Button variant="outline" size="sm" icon={<IconPlusOutlineRegular size={16} />}
        disabled={scope === undefined || busy} onClick={() => { startCreate('style') }}>
        {t('writing.new')}
      </Button>
    </div>
    <p className={css.hint}>{t('writing.selectionHint')}</p>
    <p className={css.hint}>{t('writing.injectionNote')}</p>

    {(['style', 'bible'] as const).map((section) => {
      const rows = entries.filter(entry => entry.section === section)
      const usable = rows.filter(entry => !entry.missing)
      const allUsed = usable.length > 0 && usable.every(entry => entry.selected)
      return <section key={section} className={css.group}>
        <div className={css.groupHead}>
          <h4 className={css.groupTitle}>{t(section === 'style' ? 'writing.style' : 'writing.bible')}</h4>
          <Tag tone="outline">{rows.length}</Tag>
          <span className={css.spacer} />
          {usable.length === 0 ? null
            : <Button variant="ghost" size="sm" disabled={busy} onClick={() => { void toggleGroup(section, !allUsed) }}>
              {allUsed ? t('writing.stopAll') : t('writing.useAll')}
            </Button>}
        </div>
        {rows.length === 0
          ? <div className={css.emptyGroup}>
            <p className={css.hint}>{t(section === 'style' ? 'writing.emptyStyle' : 'writing.emptyBible')}</p>
            <Button variant="outline" size="sm" icon={<IconPlusOutlineRegular size={16} />}
              disabled={scope === undefined || busy} onClick={() => { startCreate(section) }}>
              {t(section === 'style' ? 'writing.newStyle' : 'writing.newBible')}
            </Button>
          </div>
          : <ul className={css.list}>
            {rows.map(entry => <MaterialRow key={entry.path} entry={entry} t={t} busy={busy}
              onToggle={(next) => { void toggle(entry, next) }}
              onRead={() => { void open(entry, 'reader') }}
              onEdit={() => { void open(entry, 'editor') }}
              onDelete={() => { setDeleting(entry) }} />)}
          </ul>}
      </section>
    })}

    {(listing?.unregistered.length ?? 0) === 0 ? null : <section className={css.group}>
      <h4 className={css.groupTitle}>{t('writing.unregistered')}</h4>
      <ul className={css.list}>
        {listing?.unregistered.map(entry => <li key={entry.path} className={css.row}>
          <span className={css.rowMain}>
            <span className={css.rowTitle}>{entry.title}</span>
            <span className={css.rowMeta}>{entry.path}</span>
          </span>
          <span className={css.rowActions}>
            <Button variant="ghost" size="sm" disabled={busy}
              onClick={() => { void adopt(entry) }}>{t('writing.adopt')}</Button>
          </span>
        </li>)}
      </ul>
    </section>}

    <Modal open={reading !== undefined} mobileFullscreen onClose={() => { setReading(undefined) }} closeLabel={t('close')}
      title={reading?.title ?? ''} className={css.reportDialog as string}
      footer={<Button variant="outline" onClick={() => { setReading(undefined) }}>{t('close')}</Button>}>
      {reading === undefined ? null : <>
        <div className={css.readerHead}>
          <PathLabel path={reading.path} className={css.readerPath} />
          <span className={css.spacer} />
          <SegmentedControl id="writing-reader" value={readerView} label={t('writing.viewLabel')}
            onChange={setReaderView} className={css.viewSwitch}
            options={[
              { value: 'rendered', label: t('writing.rendered') },
              { value: 'source', label: t('writing.source') },
            ]} />
          <Button variant="outline" size="sm" icon={<IconEditOutlineRegular size={16} />}
            onClick={() => { editReading(reading) }}>
            {t('edit')}
          </Button>
        </div>
        <div className={css.readerBody} id={`writing-reader-${readerView}-panel`}
          aria-labelledby={`writing-reader-${readerView}`}>
          <ReaderPanel view={readerView} markdown={reading.markdown} t={t} labels={labels} />
        </div>
      </>}
    </Modal>

    <FormModal open={editor !== undefined} title={editor?.title ?? ''} className={css.reportDialog}
      confirmLabel={busy ? t('saving') : t('save')} cancelLabel={t('cancel')} busy={busy}
      confirmDisabled={editor === undefined}
      onClose={() => { setEditor(undefined) }} onConfirm={() => { void saveEditor(false) }}>
      {editor === undefined ? null : <>
        {conflict
          ? <div className={css.conflict} role="alert">
            <p className={css.failureHead}>{t('conflict')}</p>
            <p className={css.failureBody}>{t('conflictHint')}</p>
            <Button variant="outline" size="sm" disabled={busy}
              onClick={() => { void saveEditor(true) }}>{t('save')}</Button>
          </div>
          : null}
        <PathLabel path={editor.path} className={css.dialogPath} />
        <BodyField id="writing-editor" label={t('writing.content')} value={editor.markdown} rows={16}
          view={editorView} dirty={editor.markdown !== editor.saved} t={t} labels={labels}
          onView={setEditorView} onChange={(markdown) => { setEditor({ ...editor, markdown }) }} />
      </>}
    </FormModal>

    <FormModal open={creating !== undefined} title={t('writing.newTitle')} className={css.reportDialog}
      confirmLabel={t('save')} cancelLabel={t('cancel')} busy={busy}
      confirmDisabled={creating === undefined || newName === ''}
      onClose={() => { setCreating(undefined) }} onConfirm={() => { void create() }}>
      {creating === undefined ? null : <>
        <div className={css.field}>
          <span className={css.fieldLabel}>{t('writing.section')}</span>
          <SegmentedControl id="writing-new-section" value={creating.section} label={t('writing.section')}
            onChange={(section) => { setCreating({ ...creating, section }) }}
            options={[{ value: 'style', label: t('writing.style') }, { value: 'bible', label: t('writing.bible') }]} />
        </div>
        <div className={css.newFields}>
          <Field label={t('writing.name')} hint={t('writing.nameHint')}>
            <Input value={creating.name} data-modal-autofocus
              onChange={(event) => { setCreating({ ...creating, name: event.target.value }) }} />
          </Field>
          <Field label={t('writing.titleField')}>
            <Input value={creating.title}
              onChange={(event) => { setCreating({ ...creating, title: event.target.value }) }} />
          </Field>
        </div>
        <p className={css.pathPreview} id={`writing-new-section-${creating.section}-panel`}
          aria-labelledby={`writing-new-section-${creating.section}`}>
          <span className={css.pathPreviewLabel}>{t('writing.pathPreview')}</span>
          <code className={css.pathCode}>{newPath}</code>
        </p>
        <BodyField id="writing-new-body" label={t('writing.content')} value={creating.markdown} rows={10}
          view={createView} dirty={false} t={t} labels={labels}
          onView={setCreateView} onChange={(markdown) => { setCreating({ ...creating, markdown }) }} />
      </>}
    </FormModal>

    <Modal open={deleting !== undefined} mobileSheet onClose={() => { setDeleting(undefined) }}
      closeLabel={t('cancel')} title={t('writing.deleteTitle')} className={css.dialog as string}
      footer={<>
        <Button variant="outline" onClick={() => { setDeleting(undefined) }}>{t('cancel')}</Button>
        <Button variant="primary" disabled={busy} onClick={() => { void remove() }}>{t('delete')}</Button>
      </>}>
      <p className={css.intro}>{t('writing.deleteBody', { path: deleting?.path ?? '' })}</p>
    </Modal>
  </section>
}
