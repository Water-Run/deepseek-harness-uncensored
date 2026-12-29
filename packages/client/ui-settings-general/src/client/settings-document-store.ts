/** State owner for the optional local settings-document action. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: pulls the ctx.remote merge into this program.
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SettingsDescribeFace } from '@deepseek-ai/dsh-client-ui-settings/client'

/** Browser state of the Host-owned settings document. */
export interface SettingsDocumentState {
  /** Metadata-loading phase; unavailable means the provider has no local document or the read failed. */
  status: 'idle' | 'loading' | 'ready' | 'unavailable'
  /** Whether one native-open request is in flight. */
  opening: boolean
  /** Last metadata/native-open diagnostic; UI exposes only localized copy. */
  error: string | null
  /** Last explicit open/save result, presented outside the settings dialog. */
  notice: { id: number; opened: boolean; saved?: true } | null
}

/** Browser state of the built-in YAML configuration file editor. */
export interface SettingsDocumentEditorState {
  /** Whether the built-in editor modal is open. */
  open: boolean
  /** Whether the document text is currently loading from the Host. */
  loading: boolean
  /** Whether a validated save + Loader reconciliation is in flight. */
  saving: boolean
  /** Basename of the active profile patch file. */
  fileName: string
  /** Last persisted YAML text loaded from or saved to the Host. */
  savedContent: string
  /** Unsaved YAML draft in the editor textarea. */
  draft: string
  /** Last read or save/validation failure shown inline without discarding the draft. */
  error: { kind: 'load' | 'save'; message: string } | null
}

/** Derives local-document availability from the shared mirror and invokes either the native opener or built-in editor. */
export class SettingsDocumentStore {
  /** uSES-safe state source shared by the registered header action. */
  readonly store: SnapshotStore<SettingsDocumentState> = createSnapshotStore({
    status: 'idle', opening: false, error: null, notice: null,
  })

  /** uSES-safe state source for the built-in configuration editor modal. */
  readonly editorStore: SnapshotStore<SettingsDocumentEditorState> = createSnapshotStore({
    open: false, loading: false, saving: false, fileName: '', savedContent: '', draft: '', error: null,
  })

  private following: (() => void) | undefined
  private noticeId = 0
  private canOpenNatively = true
  private editorSession = 0

  /**
   * @param ctx - the plugin's context, whose loopback `remote.settings`
   * namespace opens, reads, or saves the provider document.
   * @param describeFace - the shared mirror's describe face (`hasDocument` source).
   */
  constructor(
    private readonly ctx: ClientContext,
    private readonly describeFace: SettingsDescribeFace,
  ) {}

  /**
   * Begin following the mirror (idempotent) and reflect whether the current
   * provider owns a local document.
   * @returns settlement once the snapshot reflects the mirror.
   */
  async load(): Promise<void> {
    this.following ??= this.describeFace.subscribe(() => { this.derive() })
    this.store.update((state) => {
      state.status = 'loading'
      state.error = null
    })
    await this.describeFace.ensure()
    this.derive()
  }

  /**
   * Open the loaded document: launches the native OS text editor when the Host
   * has a desktop environment, or opens the built-in YAML editor on Android and
   * headless hosts.
   * @returns after the open request settles, or immediately when unavailable/already opening.
   */
  async open(): Promise<void> {
    const current = this.store.getSnapshot()
    if (current.status !== 'ready' || current.opening) return
    if (!this.canOpenNatively) {
      await this.openEditor()
      return
    }
    this.store.update((state) => {
      state.opening = true
      state.error = null
    })
    try {
      const result = await this.ctx.remote.settings.openSettingsDocument()
      this.store.update((state) => {
        state.error = result.ok ? null : result.error.message
        state.notice = { id: ++this.noticeId, opened: result.ok }
      })
    } catch (error) {
      this.store.update((state) => {
        state.error = error instanceof Error ? error.message : String(error)
        state.notice = { id: ++this.noticeId, opened: false }
      })
    } finally {
      this.store.update((state) => { state.opening = false })
    }
  }

  /**
   * Open the built-in configuration editor and read the latest YAML content from the Host.
   * @returns settlement once the document read finishes.
   */
  async openEditor(): Promise<void> {
    const session = ++this.editorSession
    this.editorStore.update((state) => {
      state.open = true
      state.loading = true
      state.saving = false
      state.error = null
    })
    try {
      const result = await this.ctx.remote.settings.readSettingsDocument()
      if (session !== this.editorSession) return
      if (result.ok) {
        this.editorStore.update((state) => {
          state.loading = false
          state.fileName = result.value.fileName
          state.savedContent = result.value.content
          state.draft = result.value.content
          state.error = null
        })
      } else {
        this.editorStore.update((state) => {
          state.loading = false
          state.error = { kind: 'load', message: result.error.message }
        })
      }
    } catch (error) {
      if (session !== this.editorSession) return
      this.editorStore.update((state) => {
        state.loading = false
        state.error = { kind: 'load', message: error instanceof Error ? error.message : String(error) }
      })
    }
  }

  /** Update the unsaved YAML draft in the built-in editor.
   * @param draft - updated text from the editor textarea.
   */
  setDraft(draft: string): void {
    this.editorStore.update((state) => {
      state.draft = draft
      if (state.error?.kind === 'save') state.error = null
    })
  }

  /** Revert the unsaved draft back to the last loaded or saved content. */
  resetDraft(): void {
    this.editorStore.update((state) => {
      state.draft = state.savedContent
      if (state.error?.kind === 'save') state.error = null
    })
  }

  /** Close the built-in editor unless a save is currently in flight. */
  closeEditor(): void {
    if (this.editorStore.getSnapshot().saving) return
    this.editorSession += 1
    this.editorStore.update((state) => {
      state.open = false
      state.loading = false
      state.error = null
    })
  }

  /**
   * Validate, save, and live-apply the current YAML draft on the Host.
   * Keeps the editor open with the user's draft intact on rejection.
   * @returns settlement after the Host save completes.
   */
  async saveEditor(): Promise<void> {
    const current = this.editorStore.getSnapshot()
    if (!current.open || current.loading || current.saving || current.draft === current.savedContent) return
    const session = this.editorSession
    const content = current.draft
    this.editorStore.update((state) => {
      state.saving = true
      state.error = null
    })
    try {
      const result = await this.ctx.remote.settings.writeSettingsDocument(content)
      if (session !== this.editorSession) return
      if (result.ok) {
        this.editorStore.update((state) => {
          state.saving = false
          state.savedContent = content
          state.draft = content
          state.open = false
          state.error = null
        })
        this.store.update((state) => {
          state.error = null
          state.notice = { id: ++this.noticeId, opened: true, saved: true }
        })
        void this.describeFace.ensure({ refresh: true })
      } else {
        this.editorStore.update((state) => {
          state.saving = false
          state.error = { kind: 'save', message: result.error.message }
        })
      }
    } catch (error) {
      if (session !== this.editorSession) return
      this.editorStore.update((state) => {
        state.saving = false
        state.error = { kind: 'save', message: error instanceof Error ? error.message : String(error) }
      })
    }
  }

  /**
   * Dismiss only the result whose notification has finished.
   * @param id - Notification identity.
   */
  dismissNotice(id: number): void {
    this.store.update((state) => { if (state.notice?.id === id) state.notice = null })
  }

  /** Stop following the mirror. */
  dispose(): void {
    this.editorSession += 1
    this.following?.()
    this.following = undefined
  }

  private derive(): void {
    const mirrored = this.describeFace.getSnapshot()
    if (mirrored.view === undefined) {
      // A held failure with no answer means the document cannot be located;
      // without one the read is still in flight and loading stands.
      if (mirrored.error !== null) {
        this.store.update((state) => {
          state.status = 'unavailable'
          state.error = mirrored.error
        })
      }
      return
    }
    const { hasDocument, canOpenDocumentNatively } = mirrored.view
    this.canOpenNatively = canOpenDocumentNatively ?? true
    this.store.update((state) => {
      state.status = hasDocument ? 'ready' : 'unavailable'
      state.error = null
    })
  }
}
