/** In-window update card and version-bound actions for optional Desktop releases. */
import { ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { displayProductVersion, parseCalendarVersion } from '@deepseek-ai/dsh-product-version/bootstrap'
import type { DesktopLocale } from './locale.ts'
import type { DesktopUpdateCoordinator } from './update-coordinator.ts'
import { desktopUpdateErrorSummary } from './update-presentation.ts'
import { updateLanguages } from './update-languages.ts'
import { UPDATE_CENTER } from './update-center-ipc.ts'
import type { DesktopUpdateOverlay } from './update-overlay.ts'
import { downloadRoute } from './updates/installer-transfer.ts'

type Action = 'check' | 'notes' | 'download' | 'pause' | 'resume' | 'cancel' | 'restart' | 'install' | 'close'

type OverlayWebContents = {
  readonly mainFrame: WebContents['mainFrame']
  send(channel: string, ...args: unknown[]): void
  setWindowOpenHandler(handler: () => { action: 'deny' }): void
  once(event: 'destroyed', listener: () => void): unknown
  on(event: 'will-navigate', listener: (event: { preventDefault(): void }) => void): unknown
}

type OverlaySurface = Omit<DesktopUpdateOverlay, 'webContents'> & {
  readonly webContents: OverlayWebContents
}

interface Options<Owner extends { isDestroyed(): boolean } = BrowserWindow, Overlay extends OverlaySurface = DesktopUpdateOverlay> {
  readonly preload: string
  readonly installed: string
  readonly locale: () => DesktopLocale
  readonly blocked: () => boolean
  readonly overlays: { create(parent: Owner, preload: string): Overlay }
  readonly parent: () => Owner | undefined
  readonly updates: Pick<DesktopUpdateCoordinator, 'state' | 'revision' | 'checkedInfo' | 'installerExtension' | 'canPause'
    | 'downloadRoute' | 'download' | 'install' | 'pause' | 'selectRoute' | 'cancelDownload'>
  readonly check: () => Promise<void>
  readonly downloading: () => void
}

/** The renderer can choose a displayed action but cannot supply an installer, version or release URL. */
export class DesktopUpdateCenter<
  Owner extends { isDestroyed(): boolean } = BrowserWindow,
  Overlay extends OverlaySurface = DesktopUpdateOverlay,
> {
  private view: Overlay | undefined
  private revision = 0
  private previous = ''
  private checking = false
  private active = false
  private restarting = false
  private operation = 0
  private disposed = false

  /** @param options - Main-owned coordinator, lifecycle policy and card configuration. */
  constructor(private readonly options: Options<Owner, Overlay>) {
    ipcMain.handle(UPDATE_CENTER.status, (event) => { this.owned(event); return this.snapshot() })
    ipcMain.handle(UPDATE_CENTER.action, (event, revision: unknown, action: unknown, route: unknown) => {
      this.owned(event)
      const view = this.snapshot()
      if (revision !== view.revision || !view.actions.some(id => id === action)) return false
      return this.act(action as Action, route)
    })
  }

  /** Whether the update card owns the current presentation. */
  get isOpen(): boolean { return this.view !== undefined && !this.view.isDestroyed() }

  /** Open or focus the card. Collapsing it does not affect the transfer.
   * @param manual - Explicit menu check, including when the last check found no update.
   * @returns False if the ordinary confirmation fallback must handle the request.
   */
  async open(manual: boolean): Promise<boolean> {
    if (this.unavailable()) return false
    const parent = this.options.parent()
    if (parent === undefined || parent.isDestroyed()) return false
    if (!this.isOpen) {
      try {
        const view = this.options.overlays.create(parent, this.options.preload)
        this.view = view
        this.revision++
        view.webContents.once('destroyed', () => { if (this.view === view) this.view = undefined })
        view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
        view.webContents.on('will-navigate', (event) => { event.preventDefault() })
        await view.loadURL(UPDATE_CENTER.url)
        if (this.view !== view || view.isDestroyed() || this.options.blocked()) return true
      } catch (error) {
        if (this.unavailable()) return true
        console.error('desktop update: card failed to load', error)
        this.close()
        return false
      }
    }
    const phase = this.options.updates.state.phase
    if (phase === 'idle' || (manual && (phase === 'available' || this.options.updates.state.failedOperation === 'check'))) {
      void this.act('check').catch((error: unknown) => { console.error('desktop update: manual check failed', error) })
    }
    this.sync()
    this.view?.focus()
    return true
  }

  /** Refresh an open card only. The coordinator retains the state while it is collapsed. */
  sync(): void {
    if (!this.isOpen) return
    if (this.options.blocked()) { this.close(); return }
    this.view?.webContents.send(UPDATE_CENTER.changed, this.snapshot())
  }

  /** Collapse the card on mandatory policy or installation confirmation. */
  close(): void {
    const view = this.view
    this.view = undefined
    if (view !== undefined && !view.isDestroyed()) view.destroy()
  }

  /** Withdraw private IPC handlers and release the card. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.close()
    ipcMain.removeHandler(UPDATE_CENTER.status)
    ipcMain.removeHandler(UPDATE_CENTER.action)
  }

  private unavailable(): boolean { return this.disposed || this.options.blocked() }

  private owned(event: IpcMainInvokeEvent): void {
    const contents = this.view?.webContents
    if (!contents || this.options.blocked() || event.sender !== contents || event.senderFrame !== contents.mainFrame
      || event.senderFrame.url !== UPDATE_CENTER.url) throw new Error('desktop update: rejected unowned update card action')
  }

  private snapshot() {
    const { updates } = this.options
    const fallback = this.options.locale()
    const id = fallback.id
    const m = fallback.messages
    const limited = updateLanguages[id]?.limited
    const state = updates.state
    const phase = this.checking ? 'checking' : state.phase
    const version = state.version && displayProductVersion(state.version)
    const info = updates.checkedInfo
    const files = info?.files ?? []
    const file = files.length === 1 ? files[0] : files.find(item => item.url.endsWith(updates.installerExtension))
    const notes = typeof info?.releaseNotes === 'string' ? info.releaseNotes.trim().slice(0, 16000) : ''
    const actions: Action[] = ['close']
    const labels: Record<Action, string> = {
      check: m.updateCheckTitle, notes: m.transferFullNotes, download: m.updateDownload,
      pause: m.transferPause, resume: m.transferResume, cancel: m.transferCancel, restart: m.transferRestart,
      install: m.installAndRestart, close: m.updateClose,
    }
    let heading: string
    switch (phase) {
      case 'idle': heading = m.updateCurrent; actions.push('check'); break
      case 'checking': heading = m.updateChecking; break
      case 'available':
        heading = m.transferAvailable
        actions.push('download')
        break
      case 'downloading':
        heading = state.paused ? m.transferPaused : m.updateDownloadInProgress
        if (updates.canPause) actions.push(state.paused ? 'resume' : 'pause')
        actions.push('cancel', 'restart')
        break
      case 'verifying': heading = m.updateVerifying; break
      case 'ready':
        heading = m.transferReady
        actions.push('install')
        break
      case 'installing': heading = m.updateInstalling; break
      case 'error':
        heading = state.checkRetryAt && state.checkRetryAt > Date.now() && limited
          ? `${limited} · ${new Date(state.checkRetryAt).toLocaleTimeString(id)}`
          : desktopUpdateErrorSummary(state, m)
        if (state.preparationFailure !== 'installer-handoff' && state.failedOperation !== 'configuration') {
          const retry = state.failedOperation === 'download' || state.preparationFailure === 'installer-integrity' ? 'download'
            : state.failedOperation === 'install' ? 'install' : 'check'
          labels[retry] = m.transferRetry
          actions.push(retry)
        }
        break
    }
    if (version && parseCalendarVersion(version)) actions.push('notes')
    const identity = JSON.stringify([updates.revision, version, phase, actions])
    if (identity !== this.previous) { this.previous = identity; this.revision++ }
    return {
      revision: this.revision, locale: id, phase, heading, labels, actions, version,
      installed: displayProductVersion(this.options.installed), total: state.total ?? file?.size,
      transferred: state.transferred, speed: state.bytesPerSecond, percent: state.percent, paused: state.paused,
      route: updates.downloadRoute, notes,
      released: typeof info?.releaseDate === 'string' ? info.releaseDate : '',
      detail: phase === 'ready' ? m.updateDownloadedDetail : state.paused ? m.transferResumeHint
        : phase === 'downloading' ? m.transferKeep
          : phase === 'available' ? m.updateDetail : '',
      text: {
        product: m.transferProduct, perSecond: m.transferPerSecond,
        title: m.updateTitle, close: m.updateClose, now: m.transferNow,
        versionChange: m.transferVersionChange, wordmark: m.transferWordmark,
        size: m.transferSize, notes: m.transferNotes,
        released: m.transferReleased,
        speed: m.transferSpeed, eta: m.transferEta, remaining: m.transferRemaining, connecting: m.transferConnecting,
        route: m.transferRoute, system: m.transferSystem, direct: m.transferDirect, proxy: m.transferProxy,
        invalidProxy: m.transferInvalidProxy, error: m.updateFailedTitle,
      },
    }
  }

  private async act(action: Action, selection?: unknown): Promise<boolean> {
    const { updates } = this.options
    const { version } = updates.state
    const revision = updates.revision
    if (this.unavailable()) return false
    if (action === 'close') { this.close(); return true }
    if (action === 'notes' && version) {
      const tag = parseCalendarVersion(version)
      if (!tag) return false
      await shell.openExternal('https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v' + tag.display)
      return true
    }
    if (action === 'pause') { updates.pause(); return true }
    if (action === 'resume') { updates.selectRoute(downloadRoute(selection)); return true }
    if (action === 'cancel') { await updates.cancelDownload(); return true }
    if (action === 'restart') {
      if (this.restarting) return false
      const route = downloadRoute(selection)
      this.restarting = true
      try {
        const settled = await updates.cancelDownload()
        if (this.unavailable() || revision !== updates.revision
          || settled.phase !== 'available' || settled.version !== version) return false
        updates.selectRoute(route)
      } finally {
        this.restarting = false
      }
    } else if (this.active) return false
    const current = ++this.operation
    this.active = true
    try {
      if (action === 'check') {
        if (selection !== undefined) updates.selectRoute(downloadRoute(selection))
        this.checking = true
        this.sync()
        await this.options.check()
      } else if (action === 'install' && version) {
        this.close()
        await updates.install(version, revision)
      } else if ((action === 'download' || action === 'restart') && version) {
        if (action === 'download') updates.selectRoute(downloadRoute(selection))
        this.options.downloading()
        await updates.download(version, revision)
      }
      return true
    } finally {
      if (this.operation === current) {
        this.active = false
        this.checking = false
      }
      this.sync()
    }
  }
}
