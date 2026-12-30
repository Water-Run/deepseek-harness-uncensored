/** State owner for the optional local settings-document action and built-in YAML editor. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Pulls the ctx.remote merge into this program and checkpoint types.
import type { SettingsDocumentCheckpoint } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { isMobileDevice } from '@deepseek-ai/dsh-client-ui-primitives/client'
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
  /** Whether a manual checkpoint creation is in flight. */
  checkpointBusy: boolean
  /** Checkpoint id currently being restored, or null when idle. */
  restoringId: string | null
  /** Checkpoint id currently being deleted, or null when idle. */
  deletingId: string | null
  /** Basename of the active profile patch file. */
  fileName: string
  /** Last persisted YAML text loaded from or saved to the Host. */
  savedContent: string
  /** Unsaved YAML draft in the editor textarea. */
  draft: string
  /** Whether the persisted file on disk currently fails YAML/patch validation. */
  corrupted: boolean
  /** Validation diagnostic when `corrupted` is true. */
  diagnostic: string | null
  /** Durable checkpoints recorded on the Host, newest first. */
  checkpoints: readonly SettingsDocumentCheckpoint[]
  /** Last read, save, checkpoint, or restore failure shown inline without discarding the draft. */
  error: { kind: 'load' | 'save'; message: string } | null
  /** Inline confirmation notice inside the editor (checkpoint created / restored / deleted). */
  info: 'checkpointCreated' | 'restored' | 'deleted' | null
}

/** Derives local-document availability from the shared mirror and invokes either the native opener or built-in editor. */
export class SettingsDocumentStore {
  /** uSES-safe state source shared by the registered header action. */
  readonly store: SnapshotStore<SettingsDocumentState> = createSnapshotStore({
    status: 'idle', opening: false, error: null, notice: null,
  })

  /** uSES-safe state source for the built-in configuration editor modal. */
  readonly editorStore: SnapshotStore<SettingsDocumentEditorState> = createSnapshotStore({
    open: false,
    loading: false,
    saving: false,
    checkpointBusy: false,
    restoringId: null,
    deletingId: null,
    fileName: '',
    savedContent: '',
    draft: '',
    corrupted: false,
    diagnostic: null,
    checkpoints: [],
    error: null,
    info: null,
  })

  private following: (() => void) | undefined
  private noticeId = 0
  private canOpenNatively = true
  private editorSession = 0

  /**
   * @param ctx - the plugin's context, whose loopback `remote.settings`
   * namespace opens, reads, saves, and manages checkpoints for the provider document.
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
    if (!this.canOpenNatively || isMobileDevice()) {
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
   * Open the built-in configuration editor and inspect the latest YAML content,
   * corruption state, and checkpoints from the Host.
   * @returns settlement once the document read finishes.
   */
  async openEditor(): Promise<void> {
    const session = ++this.editorSession
    this.editorStore.update((state) => {
      state.open = true
      state.loading = true
      state.saving = false
      state.checkpointBusy = false
      state.restoringId = null
      state.deletingId = null
      state.error = null
      state.info = null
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
          state.corrupted = result.value.corrupted === true
          state.diagnostic = result.value.diagnostic ?? null
          state.checkpoints = result.value.checkpoints ?? []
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
      state.info = null
      if (state.error?.kind === 'save') state.error = null
    })
  }

  /** Revert the unsaved draft back to the last loaded or saved content. */
  resetDraft(): void {
    this.editorStore.update((state) => {
      state.draft = state.savedContent
      state.info = null
      if (state.error?.kind === 'save') state.error = null
    })
  }

  /** Close the built-in editor unless a save, checkpoint, or restore is currently in flight. */
  closeEditor(): void {
    const current = this.editorStore.getSnapshot()
    if (current.saving || current.checkpointBusy || current.restoringId !== null || current.deletingId !== null) return
    this.editorSession += 1
    this.editorStore.update((state) => {
      state.open = false
      state.loading = false
      state.error = null
      state.info = null
    })
  }

  private editorBusy(state: SettingsDocumentEditorState): boolean {
    return state.loading || state.saving || state.checkpointBusy
      || state.restoringId !== null || state.deletingId !== null
  }

  /**
   * Create a manual checkpoint of the current persisted configuration on the Host.
   * @param label - optional short checkpoint label.
   * @returns settlement after the checkpoint is recorded.
   */
  async createCheckpoint(label?: string): Promise<void> {
    const current = this.editorStore.getSnapshot()
    if (!current.open || this.editorBusy(current)) return
    const session = this.editorSession
    this.editorStore.update((state) => {
      state.checkpointBusy = true
      state.error = null
      state.info = null
    })
    try {
      const result = await this.ctx.remote.settings.createSettingsCheckpoint(label)
      if (session !== this.editorSession) return
      if (result.ok) {
        this.editorStore.update((state) => {
          state.checkpointBusy = false
          state.checkpoints = result.value.checkpoints
          state.info = 'checkpointCreated'
        })
      } else {
        this.editorStore.update((state) => {
          state.checkpointBusy = false
          state.error = { kind: 'save', message: result.error.message }
        })
      }
    } catch (error) {
      if (session !== this.editorSession) return
      this.editorStore.update((state) => {
        state.checkpointBusy = false
        state.error = { kind: 'save', message: error instanceof Error ? error.message : String(error) }
      })
    }
  }

  /**
   * Restore a recorded checkpoint, validating and applying it live on the Host.
   * @param id - checkpoint identifier to restore.
   * @returns settlement once the restore finishes.
   */
  async restoreCheckpoint(id: string): Promise<void> {
    const current = this.editorStore.getSnapshot()
    if (!current.open || this.editorBusy(current)) return
    const session = this.editorSession
    this.editorStore.update((state) => {
      state.restoringId = id
      state.error = null
      state.info = null
    })
    try {
      const result = await this.ctx.remote.settings.restoreSettingsCheckpoint(id)
      if (session !== this.editorSession) return
      if (result.ok) {
        this.editorStore.update((state) => {
          state.restoringId = null
          state.fileName = result.value.fileName
          state.savedContent = result.value.content
          state.draft = result.value.content
          state.corrupted = result.value.corrupted === true
          state.diagnostic = result.value.diagnostic ?? null
          state.checkpoints = result.value.checkpoints ?? state.checkpoints
          state.error = null
          state.info = 'restored'
        })
        void this.describeFace.ensure({ refresh: true })
      } else {
        this.editorStore.update((state) => {
          state.restoringId = null
          state.error = { kind: 'save', message: result.error.message }
        })
      }
    } catch (error) {
      if (session !== this.editorSession) return
      this.editorStore.update((state) => {
        state.restoringId = null
        state.error = { kind: 'save', message: error instanceof Error ? error.message : String(error) }
      })
    }
  }

  /**
   * Delete one recorded configuration checkpoint on the Host.
   * @param id - checkpoint identifier to delete.
   * @returns settlement once deletion completes.
   */
  async deleteCheckpoint(id: string): Promise<void> {
    const current = this.editorStore.getSnapshot()
    if (!current.open || this.editorBusy(current)) return
    const session = this.editorSession
    this.editorStore.update((state) => {
      state.deletingId = id
      state.error = null
      state.info = null
    })
    try {
      const result = await this.ctx.remote.settings.deleteSettingsCheckpoint(id)
      if (session !== this.editorSession) return
      if (result.ok) {
        this.editorStore.update((state) => {
          state.deletingId = null
          state.checkpoints = result.value.checkpoints
          state.error = null
          state.info = 'deleted'
        })
      } else {
        this.editorStore.update((state) => {
          state.deletingId = null
          state.error = { kind: 'save', message: result.error.message }
        })
      }
    } catch (error) {
      if (session !== this.editorSession) return
      this.editorStore.update((state) => {
        state.deletingId = null
        state.error = { kind: 'save', message: error instanceof Error ? error.message : String(error) }
      })
    }
  }

  /**
   * Back up a corrupted configuration document automatically and reset it to an empty valid YAML sequence.
   * @returns settlement after the reset completes.
   */
  async resetCorruptedToEmpty(): Promise<void> {
    const current = this.editorStore.getSnapshot()
    if (!current.open || this.editorBusy(current)) return
    const session = this.editorSession
    const cleanContent = '[]\n'
    this.editorStore.update((state) => {
      state.saving = true
      state.error = null
      state.info = null
    })
    try {
      const result = await this.ctx.remote.settings.writeSettingsDocument(cleanContent)
      if (session !== this.editorSession) return
      if (result.ok) {
        this.editorStore.update((state) => {
          state.saving = false
          state.savedContent = cleanContent
          state.draft = cleanContent
          state.corrupted = false
          state.diagnostic = null
          state.checkpoints = result.value.checkpoints ?? state.checkpoints
          state.info = 'restored'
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
   * Validate, save, and live-apply the current YAML draft on the Host.
   * Automatically records a pre-save checkpoint and keeps the editor open with
   * the user's draft intact on rejection.
   * @returns settlement after the Host save completes.
   */
  async saveEditor(): Promise<void> {
    const current = this.editorStore.getSnapshot()
    if (
      !current.open
      || current.loading
      || current.saving
      || current.checkpointBusy
      || current.restoringId !== null
      || current.deletingId !== null
      || (!current.corrupted && current.draft === current.savedContent)
    ) return
    const session = this.editorSession
    const content = current.draft
    this.editorStore.update((state) => {
      state.saving = true
      state.error = null
      state.info = null
    })
    try {
      const result = await this.ctx.remote.settings.writeSettingsDocument(content)
      if (session !== this.editorSession) return
      if (result.ok) {
        this.editorStore.update((state) => {
          state.saving = false
          state.savedContent = content
          state.draft = content
          state.corrupted = false
          state.diagnostic = null
          state.checkpoints = result.value.checkpoints ?? state.checkpoints
          state.open = false
          state.error = null
          state.info = null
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
