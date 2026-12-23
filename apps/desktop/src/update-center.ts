/** Non-modal update progress and version-bound actions for optional Desktop releases. */
import { BrowserWindow, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { displayProductVersion, parseCalendarVersion } from '@deepseek-ai/dsh-product-version/bootstrap'
import type { DesktopLocale } from './locale.ts'
import type { DesktopUpdateCoordinator } from './update-coordinator.ts'
import { desktopUpdateErrorSummary } from './update-presentation.ts'
import { UpdateLanguage, updateLanguages } from './update-languages.ts'
import { UPDATE_CENTER } from './update-center-ipc.ts'
import { downloadRoute } from './updates/installer-transfer.ts'

type Action = 'check' | 'notes' | 'download' | 'pause' | 'resume' | 'cancel' | 'restart' | 'install'

interface Options {
  readonly userData?: string
  readonly preload: string
  readonly installed: string
  readonly locale: () => DesktopLocale
  readonly blocked: () => boolean
  readonly updates: Pick<DesktopUpdateCoordinator, 'state' | 'revision' | 'checkedInfo' | 'installerExtension' | 'canPause'
    | 'downloadRoute' | 'download' | 'install' | 'pause' | 'selectRoute' | 'cancelDownload'>
  readonly check: () => Promise<void>
  readonly downloading: () => void
}

/** The renderer can choose a displayed action but cannot supply an installer, version or release URL. */
export class DesktopUpdateCenter {
  private window: BrowserWindow | undefined
  private revision = 0
  private previous = ''
  private readonly language: UpdateLanguage
  private checking = false
  private active = false
  private disposed = false

  /** @param options - Main-owned coordinator, lifecycle policy and window configuration. */
  constructor(private readonly options: Options) {
    this.language = new UpdateLanguage(options.userData)
    ipcMain.handle(UPDATE_CENTER.language, (event, choice: unknown) => {
      this.owned(event)
      if (!this.language.set(choice)) return false
      this.sync()
      return true
    })
    ipcMain.handle(UPDATE_CENTER.status, (event) => { this.owned(event); return this.snapshot() })
    ipcMain.handle(UPDATE_CENTER.action, (event, revision: unknown, action: unknown, route: unknown) => {
      this.owned(event)
      const view = this.snapshot()
      if (revision !== view.revision || !view.actions.some(id => id === action)) return false
      return this.act(action as Action, route)
    })
  }

  /** Whether the independent update window owns the current presentation. */
  get isOpen(): boolean { return this.window !== undefined && !this.window.isDestroyed() }

  /** Open or focus the window. Closing it does not affect the transfer.
   * @param manual - Explicit menu check, including when the last check found no update.
   * @returns False if the ordinary confirmation fallback must handle the request.
   */
  async open(manual: boolean): Promise<boolean> {
    if (this.unavailable()) return false
    if (!this.isOpen) {
      try {
        const window = new BrowserWindow({
          title: this.options.locale().messages.updateTitle, width: 520, height: 610, minWidth: 360, minHeight: 440,
          show: false, autoHideMenuBar: true, minimizable: true, maximizable: false,
          webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: this.options.preload },
        })
        this.window = window
        this.revision++
        window.once('closed', () => { if (this.window === window) this.window = undefined })
        window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
        window.webContents.on('will-navigate', (event) => { event.preventDefault() })
        await window.loadURL(UPDATE_CENTER.url)
        if (window !== this.window || window.isDestroyed() || this.options.blocked()) return true
      } catch (error) {
        if (this.unavailable()) return true
        console.error('desktop update: independent window failed to load', error)
        this.close()
        return false
      }
    }
    const phase = this.options.updates.state.phase
    if (phase === 'idle' || (manual && (phase === 'available' || this.options.updates.state.failedOperation === 'check'))) {
      void this.act('check').catch((error: unknown) => { console.error('desktop update: manual check failed', error) })
    }
    this.sync()
    this.window?.show()
    this.window?.focus()
    return true
  }

  /** Refresh an open window only. The coordinator retains the state while it is closed. */
  sync(): void {
    if (!this.isOpen) return
    if (this.options.blocked()) { this.close(); return }
    this.window?.webContents.send(UPDATE_CENTER.changed, this.snapshot())
  }

  /** Withdraw the window on mandatory policy or installation confirmation. */
  close(): void {
    const window = this.window
    this.window = undefined
    if (window && !window.isDestroyed()) window.destroy()
  }

  /** Withdraw private IPC handlers and release the window. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.close()
    ipcMain.removeHandler(UPDATE_CENTER.language)
    ipcMain.removeHandler(UPDATE_CENTER.status)
    ipcMain.removeHandler(UPDATE_CENTER.action)
  }

  private unavailable(): boolean { return this.disposed || this.options.blocked() }

  private owned(event: IpcMainInvokeEvent): void {
    const contents = this.window?.webContents
    if (!contents || this.options.blocked() || event.sender !== contents || event.senderFrame !== contents.mainFrame
      || event.senderFrame.url !== UPDATE_CENTER.url) throw new Error('desktop update: rejected unowned update window action')
  }

  private snapshot() {
    const { updates } = this.options
    const fallback = this.options.locale()
    const id = this.language.value || fallback.id
    const language = updateLanguages[id]
    const m = language?.messages ?? fallback.messages
    const state = updates.state
    const phase = this.checking ? 'checking' : state.phase
    const version = state.version && displayProductVersion(state.version)
    const info = updates.checkedInfo
    const files = info?.files ?? []
    const file = files.length === 1 ? files[0] : files.find(item => item.url.endsWith(updates.installerExtension))
    const notes = typeof info?.releaseNotes === 'string' ? info.releaseNotes.trim().slice(0, 16000) : ''
    const actions: Action[] = []
    const labels: Record<Action, string> = {
      check: m.updateCheckTitle, notes: m.transferFullNotes, download: m.updateDownload,
      pause: m.transferPause, resume: m.transferResume, cancel: m.transferCancel, restart: m.transferRestart,
      install: m.installAndRestart,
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
        heading = state.checkRetryAt && state.checkRetryAt > Date.now() && language
          ? `${language.limited} · ${new Date(state.checkRetryAt).toLocaleTimeString(id)}`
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
      language: this.language.value, languageLabel: language?.label, followLabel: language?.follow,
      languages: Object.entries(updateLanguages).map(([value, item]) => ({ value, name: item.name })),
      installed: displayProductVersion(this.options.installed), total: state.total ?? file?.size,
      transferred: state.transferred, speed: state.bytesPerSecond, percent: state.percent, paused: state.paused,
      route: updates.downloadRoute, notes,
      detail: phase === 'ready' ? m.updateDownloadedDetail : state.paused ? m.transferResumeHint
        : phase === 'downloading' ? m.transferKeep
          : phase === 'available' ? m.updateDetail : '',
      text: {
        product: m.transferProduct, perSecond: m.transferPerSecond,
        title: m.updateTitle, close: m.updateClose, now: m.transferNow, size: m.transferSize, notes: m.transferNotes,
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
      const route = downloadRoute(selection)
      const settled = await updates.cancelDownload()
      if (this.unavailable() || revision !== updates.revision
        || settled.phase !== 'available' || settled.version !== version) return false
      updates.selectRoute(route)
    } else if (this.active) return false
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
      this.active = false
      this.checking = false
      this.sync()
    }
  }
}
