/** User-authorized downloads and separate installation of one version-bound Desktop release. */

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app, autoUpdater as nativeAutoUpdater, session } from 'electron'
import electronUpdater, { type AppUpdater, type ProgressInfo, type UpdateInfo, type UpdateCheckResult } from 'electron-updater'
import { gt, valid } from 'semver'
import { runtimeProductVersion } from '@deepseek-ai/dsh-product-version/bootstrap'
import { DESKTOP_UPDATE_ERROR_CODES, type DesktopUpdateState } from './ipc.ts'
import { forkUpdateSource, readInstalledUpdateSource } from './update-source.ts'
import { DmgMacUpdater } from './updates/electron-updater/mac-dmg.ts'
import { InstallerTransfer, type DownloadRoute } from './updates/installer-transfer.ts'
import { GithubCooldown, UpdateCooldownError } from './updates/github-cooldown.ts'
import { GithubInstallerProvider } from './updates/github-release.ts'
import { DesktopUpdateHttpExecutor } from './updates/electron-updater/http-executor.ts'
import { DesktopUpdatePreparationError, downloadFailureDetails } from './update-error.ts'
import type { DesktopUpdateChannel } from './update-channel.ts'
import { selectUpdateChannel } from './updates/electron-updater/channel.ts'
import { discardDesktopUpdate } from './updates/electron-updater/discard.ts'
import { verifyLinuxUpdateInstaller, verifyWindowsUpdateInstaller } from './updates/electron-updater/verify-installer.ts'
import { launchWindowsUpdateInstaller } from './updates/electron-updater/launch-installer.ts'
import { verifyWindowsUpdatePublisher } from './updates/electron-updater/windows-publisher.ts'

const { DebUpdater, NsisUpdater, PacmanUpdater, RpmUpdater } = electronUpdater
const autoUpdater = process.platform === 'darwin' ? new DmgMacUpdater() : electronUpdater.autoUpdater

type RouteOpener = (route: DownloadRoute) => Promise<(url: string, init: RequestInit) => Promise<Response>>

async function defaultOpenRoute(route: DownloadRoute): Promise<(url: string, init: RequestInit) => Promise<Response>> {
  const network = session.fromPartition('dshu-update-installer', { cache: false })
  await network.closeAllConnections()
  await network.setProxy(typeof route === 'string' ? { mode: route } : { mode: 'fixed_servers', proxyRules: route.proxy })
  if (route === 'system') await network.forceReloadProxyConfig()
  return (url, init) => network.fetch(url, init)
}

function isLinuxPackageUpdater(updater: AppUpdater): boolean {
  return (typeof DebUpdater === 'function' && updater instanceof DebUpdater)
    || (typeof RpmUpdater === 'function' && updater instanceof RpmUpdater)
    || (typeof PacmanUpdater === 'function' && updater instanceof PacmanUpdater)
}

interface WindowsUpdateHandoff {
  launch(file: string): Promise<void>
  quit(): void
}

/** Owns one updater target until its download and installation settle. */
export class DesktopUpdateCoordinator {
  private current: DesktopUpdateState = { phase: 'idle' }
  private release: { kind: 'none' } | { kind: 'checked' | 'stale' | 'downloaded' | 'handed-off'; version: string } = { kind: 'none' }
  private disposed = false
  private generation = 0
  private switching = 0
  private downloadGeneration = 0
  private switchTail: Promise<void> = Promise.resolve()
  private cancellation: UpdateCheckResult['cancellationToken']
  private configurationError: 'startup' | 'cleanup' | undefined
  private checkOperation: Promise<DesktopUpdateState> | undefined
  private downloadOperation: Promise<DesktopUpdateState> | undefined
  private installOperation: Promise<DesktopUpdateState> | undefined

  private metadata: UpdateInfo | undefined
  private publicRelease = false
  private transfer: InstallerTransfer | undefined
  private cancelled = false
  private route: DownloadRoute = 'system'

  private readonly onProgress = (progress: ProgressInfo): void => {
    if (this.downloadGeneration !== this.generation || this.downloadOperation === undefined || this.downloaded) return
    if (this.cancelled || this.current.paused) return
    const percent = Math.min(100, Math.max(0, progress.percent))
    this.setState({ phase: percent >= 100 ? 'verifying' : 'downloading', ...this.target(), percent,
      ...(progress.total > 0 ? { total: progress.total, transferred: progress.transferred, bytesPerSecond: progress.bytesPerSecond } : {}),
    })
  }

  private readonly onDownloaded = (info: UpdateInfo): void => {
    if (this.cancelled || this.downloadGeneration !== this.generation
      || this.downloadOperation === undefined || info.version !== this.candidate) return
    this.release = { kind: 'downloaded', version: info.version }
  }

  private readonly onError = (error: Error): void => {
    // Check/download promises own their failures. Installation can fail after quitAndInstall returns.
    if (this.current.phase === 'installing') {
      this.setState(this.failure(error, 'install'))
    }
  }

  /**
   * @param publish - Receives observable states for every Desktop window.
   * @param beforeRestart - Completes task authorization, admission locking, and owned-process shutdown.
   * @param updater - Process-owned Electron updater, replaceable at the network/platform test boundary.
   * @param enabled - Whether this process has a packaged update source.
   * @param currentVersion - Actual installed application version.
   * @param downloadResult - Once per completed download attempt, including platform preparation failures.
   * @param channel - Installed package channel; defaults to the public release.
   * @param discard - Clears settled library targets and platform resources before another channel is used.
   * @param readSource - Installed update configuration, read and validated before any network request.
   * @param prepareHandoff - Supplies a callback that transfers quit ownership when the shell is able to start the handoff.
   * @param windowsHandoff - Starts the verified Windows installer and requests quit after it starts.
   * @param openRoute - Opens an isolated network fetcher configured with the selected update route.
   */
  constructor(
    private readonly publish: (state: DesktopUpdateState) => DesktopUpdateState,
    private readonly beforeRestart: () => Promise<boolean>,
    private readonly updater: AppUpdater = autoUpdater,
    private readonly enabled: () => boolean = () => app.isPackaged && existsSync(join(process.resourcesPath, 'app-update.yml')),
    private readonly currentVersion: () => string = () => app.getVersion(),
    private readonly downloadResult?: (success: boolean, reason?: string) => void,
    private channel: DesktopUpdateChannel = 'latest',
    private readonly discard: (updater: AppUpdater) => Promise<void> = discardDesktopUpdate,
    private readonly readSource: () => Promise<unknown> = readInstalledUpdateSource,
    private readonly prepareHandoff: () => (() => void) | undefined = () => () => {},
    private readonly windowsHandoff: WindowsUpdateHandoff = {
      launch: launchWindowsUpdateInstaller,
      quit() {
        nativeAutoUpdater.emit('before-quit-for-update')
        app.quit()
      },
    },
    private readonly openRoute: RouteOpener = defaultOpenRoute,
  ) {
    if (updater === autoUpdater) {
      if (app.isPackaged) GithubCooldown.forUpdater(updater, join(app.getPath('userData'), 'desktop'))
      // electron-updater omits this internal transport property from its public declarations.
      // Real-Electron qualification exercises the pinned dependency integration.
      const transportOwner = updater as AppUpdater & { httpExecutor: DesktopUpdateHttpExecutor }
      transportOwner.httpExecutor = new DesktopUpdateHttpExecutor(
        Number(process.env.DSH_DESKTOP_UPDATE_HTTP_IDLE_TIMEOUT_MS ?? 60_000),
        (authInfo, callback) => { updater.emit('login', authInfo, callback) },
      )
    }
    if (updater instanceof NsisUpdater) {
      updater.verifyUpdateCodeSignature = (publishers, file) => {
        updater.logger?.info('Verifying signature for Windows update')
        return verifyWindowsUpdatePublisher(publishers, file)
      }
    }
    this.updater.autoDownload = false
    this.updater.autoInstallOnAppQuit = false
    selectUpdateChannel(this.updater, channel)
    this.updater.on('download-progress', this.onProgress)
    this.updater.on('update-downloaded', this.onDownloaded)
    this.updater.on('error', this.onError)
  }

  /** Latest observable state; complete download identity remains main-process-owned. */
  get state(): DesktopUpdateState { return this.current }

  /** Metadata bound to the current checked version, without privileged transport headers. */
  get checkedInfo(): UpdateInfo | undefined { return this.metadata?.version === this.candidate ? this.metadata : undefined }

  /** Selected route for public update checks and installer requests. */
  get downloadRoute(): DownloadRoute { return this.route }

  /** Distinguish the Linux installers when several share an index. */
  get installerExtension(): string {
    if (process.platform !== 'linux') return '.deb'
    if (this.updater instanceof electronUpdater.RpmUpdater) return '.rpm'
    if (this.updater instanceof electronUpdater.PacmanUpdater) return '.pacman'
    return '.deb'
  }

  /** Whether the active downloader can retain bytes across a pause. */
  get canPause(): boolean { return this.transfer !== undefined && this.current.phase === 'downloading' && !this.cancelled }

  /** Hold the currently authorized download at its last written byte. */
  pause(): void {
    if (!this.canPause || this.current.paused) return
    this.transfer?.pause()
    this.setState({ ...this.current, paused: true, bytesPerSecond: 0 })
  }

  /** @param route - A validated installer route, applied immediately on resuming a paused transfer. */
  selectRoute(route: DownloadRoute): void {
    this.route = route
    if (!this.canPause || !this.current.paused) return
    this.setState({ ...this.current, paused: false })
    this.transfer?.resume(route)
  }

  /** Cancel only an active download and join the updater's temporary file cleanup.
   * @returns The settled state. A new download rechecks the previously approved version.
   */
  async cancelDownload(): Promise<DesktopUpdateState> {
    if (this.current.phase !== 'downloading' || !this.downloadOperation || this.downloaded) return this.current
    this.cancelled = true
    this.transfer?.cancel()
    this.cancellation?.cancel()
    return this.downloadOperation
  }

  /** Reason ordinary updates are suspended, independently of the last operation result. */
  get configurationFailure(): 'startup' | 'cleanup' | undefined { return this.configurationError }

  /** Selected runtime channel, including while a new feed is being checked. */
  get selectedChannel(): DesktopUpdateChannel { return this.channel }

  /** Revision captured by confirmations so channel changes invalidate old user actions. */
  get revision(): number { return this.generation }

  /**
   * Suspend ordinary updates when settings or previous-target cleanup are invalid.
   * @param detail - File path and safe diagnostic, without document contents.
   * @param reason - Startup validation or retirement of a previous target.
   */
  suspendConfiguration(detail: string, reason: 'startup' | 'cleanup' = 'startup'): void {
    this.configurationError = reason
    this.setState({ phase: 'error', failedOperation: 'configuration', message: detail })
  }

  /**
   * Persist a UI choice, retire the old target, and check the selected feed.
   * Accepted choices serialize; installation cannot start while any choice is pending.
   * Persistence failure leaves the previous channel and target intact. Cleanup failure
   * suspends updates until another explicit switch successfully retires the target.
   * @param channel - Validated UI choice.
   * @param persist - Atomic settings save; rejects before a choice is applied on failure.
   * @returns Whether the selection changed; healthy repeated choices preserve the current operation.
   */
  switchChannel(channel: DesktopUpdateChannel, persist: () => Promise<void>): Promise<'applied' | 'unchanged'> {
    this.assertLive()
    if (this.installOperation !== undefined || this.current.phase === 'installing' || this.release.kind === 'handed-off') {
      return Promise.reject(new Error('desktop update: installation is in progress'))
    }
    this.switching++
    const operation = this.switchTail.then(async () => {
      this.assertLive()
      if (channel === this.channel && this.configurationError === undefined) return 'unchanged' as const
      await persist()
      this.generation++
      this.transfer?.cancel()
      this.cancellation?.cancel()
      await Promise.allSettled([this.checkOperation, this.downloadOperation])
      this.assertLive()
      this.release = { kind: 'none' }
      this.cancellation = undefined
      try { await this.discard(this.updater) } catch (error) {
        this.suspendConfiguration('desktop update: could not retire the previous update', 'cleanup')
        throw error
      }
      this.channel = channel
      selectUpdateChannel(this.updater, channel)
      this.configurationError = undefined
      this.setState({ phase: 'checking' })
      const result = await this.doCheck()
      if (result.phase === 'error') this.setState(result)
      return 'applied' as const
    }).finally(() => { this.switching-- })
    this.switchTail = operation.then(() => {}).catch(() => { /* The caller reports this selection's failure; later choices may retry. */ })
    return operation
  }

  /**
   * Check metadata without downloading, joining any current check.
   * @param manual - Whether a failed check must remain visible in the status indicator.
   * @returns The check result, including a silent automatic failure when applicable.
   */
  async check(manual = false): Promise<DesktopUpdateState> {
    this.assertLive()
    if (this.configurationError !== undefined || this.switching > 0
      || this.downloadOperation !== undefined || this.installOperation !== undefined || this.downloaded) return this.current
    if (!manual && this.current.phase === 'error' && (this.current.failedOperation === 'download'
      || this.current.preparationFailure === 'installer-integrity')) return this.current
    const generation = this.generation
    this.checkOperation ??= Promise.resolve().then(() => this.doCheck())
      .finally(() => { this.checkOperation = undefined })
    const result = await this.checkOperation
    if (!this.isActiveGeneration(generation)) return this.current
    if (manual && result.phase === 'error') this.setState(result)
    return result
  }

  /**
   * @param version - Version shown in the user's download confirmation.
   * @param revision - Revision captured by the download confirmation; omitted uses the current target.
   * @returns Download readiness or failure, without authorizing installation.
   */
  async download(version: string, revision = this.generation): Promise<DesktopUpdateState> {
    this.assertLive()
    if (revision !== this.generation || this.configurationError !== undefined || this.switching > 0) return this.current
    if (this.downloaded || this.installOperation !== undefined) return this.current
    const generation = this.generation
    this.downloadGeneration = generation
    this.downloadOperation ??= Promise.resolve().then(async () => {
      const check = await this.checkOperation
      if (!this.isActiveGeneration(generation)) return this.current
      if (check?.phase === 'error') return this.setState(check)
      if (this.candidate === undefined) throw new Error('desktop update: no checked update is available')
      if (version !== this.candidate) throw new Error('desktop update: download confirmation is stale')
      if (this.release.kind === 'stale' || (this.current.phase === 'error' && (this.current.failedOperation === 'download'
        || this.current.preparationFailure === 'installer-integrity'))) {
        this.setState({ phase: 'checking' })
        const refreshed = await this.doCheck()
        if (!this.isActiveGeneration(generation)) return this.current
        if (refreshed.phase === 'error') return this.setState(refreshed)
        // A retry authorizes the previously shown version only.
        if (refreshed.phase !== 'available' || refreshed.version !== version) return refreshed
      }
      this.cancelled = false
      const files = this.checkedInfo?.files
      const transport = (this.updater as AppUpdater & { httpExecutor?: DesktopUpdateHttpExecutor }).httpExecutor
      if (this.publicRelease && files?.length && transport instanceof DesktopUpdateHttpExecutor) {
        const targets = files.flatMap(file => file.size && file.sha512
          ? [{ url: file.url, size: file.size, sha512: file.sha512 }] : [])
        this.transfer = new InstallerTransfer(targets, this.route, route => this.openRoute(route),
          Number(process.env.DSH_DESKTOP_UPDATE_HTTP_IDLE_TIMEOUT_MS ?? 60_000))
      }
      this.setState({ phase: 'downloading', version, percent: 0 })
      try {
        const token = this.cancellation
        const download = () => this.updater.downloadUpdate(token)
        await (transport instanceof DesktopUpdateHttpExecutor ? transport.runDownload(token, download, this.transfer) : download())
        if (!this.isActiveGeneration(generation)) return this.current
        if (this.wasCancelled()) return this.afterCancel(version)
        if (!this.downloaded) throw new Error('desktop update: platform preparation did not report readiness')
        this.downloadResult?.(true)
        return this.setState({ phase: 'ready', version })
      } catch (error) {
        if (!this.isActiveGeneration(generation)) return this.current
        if (this.wasCancelled()) return this.afterCancel(version)
        this.release = { kind: 'checked', version }
        const observed = this.publicRelease ? GithubCooldown.forUpdater(this.updater).observe('feed', error) : undefined
        const reported = observed ?? error
        this.downloadResult?.(false, reported instanceof DesktopUpdatePreparationError ? reported.kind : 'download_failed')
        return this.setState(this.failure(reported, 'download'))
      }
    }).finally(() => { this.transfer = undefined; this.downloadOperation = undefined })
    return this.downloadOperation
  }

  private afterCancel(version: string): DesktopUpdateState {
    this.release = { kind: 'stale', version }
    return this.setState({ phase: 'available', version })
  }

  /**
   * Install a prepared target after a separate user confirmation. Repeated requests share an active handoff.
   * @param version - Exact version displayed in the confirmation, never a renderer-selected URL.
   * @param revision - Revision captured when the confirmation began; omitted uses the current target.
   * @returns Installation handoff or a recoverable preparation error.
   */
  async install(version: string, revision = this.generation): Promise<DesktopUpdateState> {
    this.assertLive()
    if (revision !== this.generation) return this.current
    if (this.configurationError !== undefined || this.switching > 0) throw new Error('desktop update: channel selection is not ready')
    if (!this.downloaded || this.downloadOperation !== undefined || version !== this.candidate) throw new Error('desktop update: confirmed target is not ready')
    if (this.release.kind === 'handed-off') return this.current
    this.installOperation ??= Promise.resolve().then(async () => {
      this.setState({ phase: 'installing', version })
      try {
        if (!await this.beforeRestart()) return this.setState({ phase: 'ready', version })
        this.assertLive()
        const installer = this.updater instanceof NsisUpdater ? await verifyWindowsUpdateInstaller(this.updater) : undefined
        if (installer === undefined && isLinuxPackageUpdater(this.updater)) {
          await verifyLinuxUpdateInstaller(this.updater)
        }
        this.assertLive()
        const transferQuit = this.prepareHandoff()
        if (transferQuit === undefined) return this.setState({ phase: 'ready', version })
        if (installer === undefined) {
          transferQuit()
          this.release = { kind: 'handed-off', version }
          this.updater.quitAndInstall(true, true)
        } else {
          await this.windowsHandoff.launch(installer)
          this.release = { kind: 'handed-off', version }
          transferQuit()
          this.windowsHandoff.quit()
        }
        return this.current
      } catch (error) {
        if (this.release.kind !== 'handed-off' && error instanceof DesktopUpdatePreparationError && error.kind === 'installer-integrity') {
          this.release = { kind: 'checked', version }
        }
        if (this.current.phase === 'error' && this.current.failedOperation === 'install') return this.current
        return this.setState(this.failure(error, 'install'))
      }
    }).finally(() => { this.installOperation = undefined })
    return this.installOperation
  }

  /** Remove owned listeners and prevent pending library operations from publishing into closed UI. */
  dispose(): void {
    this.disposed = true
    this.transfer?.cancel()
    this.cancellation?.cancel()
    this.updater.off('download-progress', this.onProgress)
    this.updater.off('update-downloaded', this.onDownloaded)
    // Pending updater promises can still emit EventEmitter errors during shutdown.
    void Promise.allSettled([this.checkOperation, this.downloadOperation, this.installOperation, this.switchTail])
      .then(() => { this.updater.off('error', this.onError) })
  }

  private wasCancelled(): boolean { return this.cancelled }

  private get candidate(): string | undefined { return this.release.kind === 'none' ? undefined : this.release.version }

  private get downloaded(): boolean { return this.release.kind === 'downloaded' || this.release.kind === 'handed-off' }

  private assertLive(): void {
    if (this.disposed) throw new Error('desktop update: coordinator is disposed')
  }

  private isActiveGeneration(generation: number): boolean {
    return !this.disposed && generation === this.generation
  }

  private setState(state: DesktopUpdateState): DesktopUpdateState {
    if (!this.disposed) {
      this.current = state
      this.publish(state)
    }
    return state
  }

  private failure(error: unknown, failedOperation: 'check' | 'download' | 'install'): DesktopUpdateState {
    const preparation = error instanceof DesktopUpdatePreparationError ? error : undefined
    const code = error instanceof Error && 'code' in error ? error.code : undefined
    const errorCode = DESKTOP_UPDATE_ERROR_CODES.find(candidate => candidate === code)
    const preparationFailure = failedOperation === 'install' && this.release.kind === 'handed-off'
      ? 'installer-handoff' : preparation?.kind
    return { phase: 'error', ...this.target(), failedOperation,
      message: error instanceof Error ? error.message : String(error),
      ...errorCode === undefined ? {} : { errorCode },
      ...error instanceof UpdateCooldownError ? { checkRetryAt: error.retryAt } : {},
      ...(failedOperation === 'download' ? downloadFailureDetails(error) : {}),
      ...preparationFailure === undefined ? {} : { preparationFailure },
      ...preparation?.technicalDetails === undefined ? {} : { technicalDetails: preparation.technicalDetails } }
  }

  private target(): { version?: string } {
    return this.candidate === undefined ? {} : { version: this.candidate }
  }

  private async doCheck(): Promise<DesktopUpdateState> {
    const generation = this.generation
    try {
      this.assertLive()
      if (!this.enabled()) throw new Error('desktop update: this application has no packaged update source')
      const configuration = await this.readSource()
      if (!this.isActiveGeneration(generation)) return this.current
      const source = forkUpdateSource(configuration)
      const publicRelease = source.provider === 'github' || new URL(source.url).pathname.replace(/\/$/u, '').endsWith('/releases/latest/download')
      if (publicRelease) this.updater.disableDifferentialDownload = true
      this.updater.setFeedURL(publicRelease ? { provider: 'custom', updateProvider: GithubInstallerProvider } : source)
      const transport = (this.updater as AppUpdater & { httpExecutor?: DesktopUpdateHttpExecutor }).httpExecutor
      const check = () => this.updater.checkForUpdates()
      const result = await (publicRelease && transport instanceof DesktopUpdateHttpExecutor
        ? transport.runMetadata(() => this.openRoute(this.route), check)
        : check())
      if (!this.isActiveGeneration(generation)) return this.current
      if (result === null) throw new Error('desktop update: no check result was returned')
      this.metadata = result.updateInfo
      this.publicRelease = publicRelease
      this.cancellation = result.cancellationToken
      const version = result.updateInfo.version
      if (valid(version) === null) throw new Error('desktop update: feed version is invalid')
      this.release = result.isUpdateAvailable && gt(version, runtimeProductVersion(this.currentVersion()))
        ? { kind: 'checked', version } : { kind: 'none' }
      return this.setState(this.candidate === undefined ? { phase: 'idle' } : { phase: 'available', version })
    } catch (error) {
      if (!this.isActiveGeneration(generation)) return this.current
      if (this.release.kind === 'checked') this.release = { kind: 'stale', version: this.release.version }
      return this.failure(error, 'check')
    }
  }
}
