/** Main-process ownership and fixed isolation policy for Sidebar webview guests. */
import { randomUUID } from 'node:crypto'
import { app, session, type BrowserWindow, type Session, type WebContents } from 'electron'
import type { DesktopBrowserLeaseId, DesktopBrowserOpenRequest, DesktopBrowserProxy, DesktopBrowserReservation } from '@deepseek-ai/dsh-client-ui-sidebar-browser/types'
import { DESKTOP_IPC } from './ipc.ts'
import { installBrowserProxyTrust, parseBrowserProxyCa } from './browser-trust.ts'

interface GuestLease {
  readonly owner: WebContents
  readonly partition: string
  readonly proxy?: URL
  attached: boolean
  guest?: WebContents
  releaseInput?: () => void
}

/** Owns workspace and proxied-conversation storage independently from individual guests. */
export class DesktopBrowserGuests {
  private readonly partitions = new Map<string, Promise<string>>()
  private readonly leases = new Map<DesktopBrowserLeaseId, GuestLease>()

  /**
   * @param hostUrl - Current authenticated DSH Host, which guests cannot request.
   * @param readCertificate - Authenticated Host lookup for the exact issued route.
   */
  constructor(private readonly hostUrl: () => string | undefined,
    private readonly readCertificate: (proxy: DesktopBrowserProxy) => Promise<string | null>) {}

  /**
   * Reserve one guest after its process-local storage and optional proxy are ready.
   * @param owner - authenticated primary application WebContents.
   * @param workspace - workspace identity received over IPC.
   * @param routing - 此会话已获授权的本机 HTTP 代理。
   * @returns opaque lease and the partition approved for it.
   */
  async acquire(owner: WebContents, workspace: unknown, routing?: unknown): Promise<DesktopBrowserReservation> {
    if (typeof workspace !== 'string' || workspace.length === 0 || workspace.length > 4096) {
      throw new Error('desktop browser: a workspace storage identity is required')
    }
    const proxy = this.proxy(routing)
    const endpoint = proxy === undefined ? undefined : new URL(proxy.server)
    const pem = proxy === undefined ? null : await this.readCertificate(proxy)
    const certificate = pem === null ? undefined : parseBrowserProxyCa(pem)
    const key = JSON.stringify([workspace, proxy?.sessionId, proxy?.server, certificate?.fingerprint256])
    let pending = this.partitions.get(key)
    if (pending === undefined) {
      const selected = `dsh-sidebar-browser-${randomUUID()}`
      const browserSession = session.fromPartition(selected)
      this.configureSession(browserSession)
      pending = (endpoint === undefined ? Promise.resolve() : browserSession.setProxy({
        mode: 'fixed_servers', proxyRules: endpoint.origin, proxyBypassRules: '<-loopback>',
      })).then(() => {
        if (certificate !== undefined) installBrowserProxyTrust(browserSession, certificate)
        return selected
      }).catch((error: unknown) => {
        if (this.partitions.get(key) === pending) this.partitions.delete(key)
        throw error
      })
      this.partitions.set(key, pending)
    }
    const partition = await pending
    if (owner.isDestroyed()) throw new Error('desktop browser: application window closed during reservation')
    const lease = randomUUID() as DesktopBrowserLeaseId
    this.leases.set(lease, { owner, partition, attached: false, ...endpoint === undefined ? {} : { proxy: endpoint } })
    return { lease, partition }
  }

  private proxy(value: unknown): DesktopBrowserProxy | undefined {
    if (value === undefined) return undefined
    if (typeof value !== 'object' || value === null || !('sessionId' in value) || !('server' in value)
      || typeof value.sessionId !== 'string' || value.sessionId.length === 0 || value.sessionId.length > 4096
      || typeof value.server !== 'string' || value.server.length > 256) {
      throw new Error('desktop browser: invalid proxy reservation')
    }
    let server: URL
    try { server = new URL(value.server) }
    catch { throw new Error('desktop browser: invalid proxy address') }
    const hasLeaseCredential = server.username === 'dsh' && /^[A-Za-z0-9_-]{43}$/u.test(server.password)
    if (server.protocol !== 'http:' || server.hostname !== '127.0.0.1' || server.port === ''
      || !hasLeaseCredential && (server.username !== '' || server.password !== '')
      || server.pathname !== '/' || server.search !== '' || server.hash !== '') {
      throw new Error('desktop browser: invalid loopback HTTP proxy endpoint')
    }
    return { sessionId: value.sessionId as DesktopBrowserProxy['sessionId'], server: server.href.slice(0, -1) }
  }

  /**
   * Release only a lease issued to this application window; workspace storage survives.
   * @param owner - authenticated IPC sender.
   * @param id - lease received over IPC.
   */
  async release(owner: WebContents, id: unknown): Promise<void> {
    if (typeof id !== 'string') throw new Error('desktop browser: invalid guest lease')
    const key = id as DesktopBrowserLeaseId
    const lease = this.leases.get(key)
    if (lease === undefined) return
    if (lease.owner !== owner) throw new Error('desktop browser: guest belongs to another window')
    lease.releaseInput?.()
    this.leases.delete(key)
    const guest = lease.guest
    if (guest !== undefined && !guest.isDestroyed()) {
      const destroyed = new Promise<void>((resolve) => { guest.once('destroyed', resolve) })
      guest.close({ waitForBeforeUnload: false })
      await destroyed
    }
  }

  /**
   * Install attachment checks before the application document can create a webview.
   * @param window - primary application window.
   * @param attachInput - attaches native input after guest ownership is verified and returns its disposer.
   */
  bind(window: BrowserWindow, attachInput: (guest: WebContents, name: DesktopBrowserLeaseId) => () => void): void {
    const owner = window.webContents
    owner.on('will-attach-webview', (event, preferences, params) => {
      const id = typeof params.src === 'string' && params.src.startsWith('about:blank#')
        ? params.src.slice('about:blank#'.length) : ''
      const lease = this.leases.get(id as DesktopBrowserLeaseId)
      if (lease === undefined || lease.owner !== owner || lease.attached || params.partition !== lease.partition) {
        event.preventDefault()
        return
      }
      lease.attached = true
      // Keep Electron's allowpopups dispatch flag; the guest handler still denies native windows.
      for (const key of Object.keys(preferences)) {
        if (key !== 'disablePopups') Reflect.deleteProperty(preferences, key)
      }
      Object.assign(preferences, {
        partition: lease.partition,
        nodeIntegration: false, nodeIntegrationInWorker: false, nodeIntegrationInSubFrames: false,
        contextIsolation: true, sandbox: true, webSecurity: true, allowRunningInsecureContent: false,
        webviewTag: false, plugins: false, navigateOnDragDrop: false, disableDialogs: true,
        devTools: !app.isPackaged,
      })
      params.httpreferrer = ''
    })
    owner.on('did-attach-webview', (_event, guest) => {
      let attachedLease: DesktopBrowserLeaseId | undefined
      // The first document is an inert about:blank carrying the approved lease.
      // Bind on the main-process event before the renderer can navigate the ready guest.
      guest.once('dom-ready', () => {
        const url = guest.getURL()
        const id = (url.startsWith('about:blank#') ? url.slice('about:blank#'.length) : '') as DesktopBrowserLeaseId
        const lease = this.leases.get(id)
        if (lease === undefined || lease.owner !== owner || lease.guest !== undefined) {
          guest.close({ waitForBeforeUnload: false })
          return
        }
        lease.guest = guest
        attachedLease = id
        lease.releaseInput = attachInput(guest, id)
        guest.once('destroyed', () => { lease.releaseInput?.(); this.leases.delete(id) })
      })
      guest.setWindowOpenHandler(({ url, postBody }) => {
        const lease = attachedLease === undefined ? undefined : this.leases.get(attachedLease)
        if (attachedLease !== undefined && lease?.guest === guest && lease.owner === owner && !owner.isDestroyed()
          && postBody === undefined && this.allowedNavigation(url)) {
          const request: DesktopBrowserOpenRequest = { lease: attachedLease, url: new URL(url).href }
          owner.send(DESKTOP_IPC.browserOpenRequested, request)
        }
        return { action: 'deny' }
      })
      guest.on('will-frame-navigate', (event) => {
        if (event.isMainFrame && !this.allowedNavigation(event.url)) event.preventDefault()
      })
      guest.on('will-redirect', (event, url, _inPlace, mainFrame) => {
        if (mainFrame && !this.allowedNavigation(url)) event.preventDefault()
      })
      guest.on('will-attach-webview', (event) => { event.preventDefault() })
      guest.on('login', (event, _details, authInfo, callback) => {
        event.preventDefault()
        const lease = attachedLease === undefined ? undefined : this.leases.get(attachedLease)
        const proxy = lease?.guest === guest ? lease.proxy : undefined
        if (proxy?.password && authInfo.isProxy && authInfo.scheme.toLowerCase() === 'basic'
          && authInfo.host === proxy.hostname && authInfo.port === Number(proxy.port)) {
          callback(proxy.username, proxy.password)
        } else callback()
      })
    })
    const releaseAll = (): void => {
      for (const [id, lease] of this.leases) {
        if (lease.owner === owner) void this.release(owner, id).catch((error: unknown) => { console.error(error) })
      }
    }
    owner.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => {
      if (mainFrame && !inPlace) releaseAll()
    })
    owner.on('render-process-gone', releaseAll)
    owner.once('destroyed', releaseAll)
  }

  private configureSession(browserSession: Session): void {
    browserSession.setPermissionRequestHandler((_contents, _permission, callback) => { callback(false) })
    browserSession.setPermissionCheckHandler(() => false)
    browserSession.setDevicePermissionHandler(() => false)
    browserSession.setDisplayMediaRequestHandler((_request, callback) => { callback({}) })
    browserSession.on('will-download', (event) => { event.preventDefault() })
    browserSession.webRequest.onBeforeRequest((details, callback) => {
      const url = new URL(details.url)
      const network = ['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)
      callback({ cancel: network
        ? url.username !== '' || url.password !== '' || this.isApplicationHost(url)
        : !['about:', 'data:', 'blob:'].includes(url.protocol) })
    })
  }

  private allowedNavigation(value: string): boolean {
    if (!URL.canParse(value)) return false
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && url.username === '' && url.password === ''
      && !this.isApplicationHost(url)
  }

  private isApplicationHost(url: URL): boolean {
    const value = this.hostUrl()
    if (value === undefined) return false
    const host = new URL(value)
    return url.port === host.port
      && (url.hostname === host.hostname || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  }
}
