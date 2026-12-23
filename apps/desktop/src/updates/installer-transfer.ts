/** One authenticated installer transfer. The updater owns the temporary path and publishes it after verification. */
import { createHash } from 'node:crypto'
import { open, type FileHandle } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { CancellationError, type DownloadOptions } from 'builder-util-runtime'

/** Only the updater session uses the chosen route. */
export type DownloadRoute = 'system' | 'direct' | { readonly proxy: string }

/** Read a route from the isolated updater document. No credentials or PAC URLs are accepted.
 * @param value - System, direct, or an explicit loopback proxy URL.
 * @returns An Electron proxy rule or one of the built-in modes.
 */
export function downloadRoute(value: unknown): DownloadRoute {
  if (value === 'system' || value === 'direct') return value
  if (typeof value === 'string') {
    const match = /^((?:http|socks5):\/\/)(127\.0\.0\.1|localhost|\[::1\]):([1-9]\d{0,4})$/u.exec(value)
    const port = match === null ? Number.NaN : Number(match[3])
    if (match !== null && port >= 1 && port <= 65_535) {
      const url = new URL(value)
      return { proxy: url.protocol + '//' + url.hostname + ':' + (url.port || '80') }
    }
  }
  throw new Error('desktop update: invalid local proxy')
}

interface Installer {
  readonly url: string
  readonly size: number
  readonly sha512: string
}

/** Open the next connection with the selected route after the previous request settles. */
type Connect = (route: DownloadRoute) => Promise<(url: string, options: RequestInit) => Promise<Response>>

class Interrupted extends Error {}

function transient(error: unknown): boolean {
  return error instanceof Interrupted || (error instanceof Error
    && (/net::ERR_(?:CONNECTION|INTERNET|NETWORK|TIMED_OUT|NAME_NOT_RESOLVED|PROXY|TUNNEL)/iu.test(error.message)
      || /ECONNRESET|ETIMEDOUT|terminated|fetch failed/iu.test(error.message)))
}

/** Keeps the open destination and byte offset while paused. Cancellation releases both before returning to the updater. */
export class InstallerTransfer {
  private readonly lifetime = new AbortController()
  private attempt: AbortController | undefined
  private paused: PromiseWithResolvers<void> | undefined
  private route: DownloadRoute
  private epoch = 0

  /**
   * @param files - Approved target URLs with sizes and digests from the checked release.
   * @param initial - Route selected for this transfer.
   * @param connect - Isolated network session for one attempt.
   * @param idleMs - Maximum wait for headers or the next chunk.
   */
  constructor(private readonly files: readonly Installer[], initial: DownloadRoute,
    private readonly connect: Connect, private readonly idleMs: number) { this.route = initial }

  /** Stop receiving bytes without abandoning the destination. */
  pause(): void {
    if (this.paused || this.lifetime.signal.aborted) return
    this.paused = Promise.withResolvers<void>()
    this.epoch++
    this.attempt?.abort()
  }

  /** @param route - Route for the next range request, including refreshed system proxy settings. */
  resume(route: DownloadRoute): void {
    this.route = route
    this.paused?.resolve()
    this.paused = undefined
  }

  /** Stop an active or paused transfer. The updater removes its temporary files after settlement. */
  cancel(): void {
    this.lifetime.abort(new CancellationError())
    this.paused?.resolve()
  }

  /**
   * Stream the selected installer to the updater's private temporary file.
   * A failed body read before completion resumes at the last written byte within the retry budget.
   * @param url - Original release URL before redirects.
   * @param destination - Unoccupied updater staging path.
   * @param options - Library cancellation, expected digest and progress events.
   * @returns The closed, size- and digest-verified file.
   */
  async download(url: URL, destination: string, options: DownloadOptions): Promise<string> {
    const file = this.files.find(item => item.url === url.href && item.sha512 === options.sha512)
    if (!file || !Number.isSafeInteger(file.size) || file.size <= 0) throw new Error('desktop update: unrecognized installer')
    const cancel = (): void => { this.cancel() }
    options.cancellationToken.once('cancel', cancel)
    try {
      if (options.cancellationToken.cancelled) cancel()
      this.lifetime.signal.throwIfAborted()
      const output = await open(destination, 'wx+', 0o600)
      try {
        await this.receive(file, output, options)
        const hash = createHash('sha512')
        const buffer = Buffer.alloc(256 * 1024)
        let position = 0
        while (position < file.size) {
          this.lifetime.signal.throwIfAborted()
          const { bytesRead } = await output.read(buffer, 0, buffer.length, position)
          if (!bytesRead) throw new Error('desktop update: incomplete installer')
          hash.update(buffer.subarray(0, bytesRead))
          position += bytesRead
        }
        if (position !== file.size || hash.digest('base64') !== file.sha512) {
          throw Object.assign(new Error('desktop update: installer digest mismatch'), { code: 'ERR_CHECKSUM_MISMATCH' })
        }
      } finally { await output.close() }
      this.lifetime.signal.throwIfAborted()
      return destination
    } finally { options.cancellationToken.removeListener('cancel', cancel) }
  }

  private async receive(file: Installer, output: FileHandle, options: DownloadOptions): Promise<void> {
    let offset = 0
    let retries = 0
    for (;;) {
      if (this.paused) await this.paused.promise
      this.lifetime.signal.throwIfAborted()
      if (this.paused) continue
      if (offset === file.size) return
      const epoch = this.epoch
      const attempt = this.attempt = new AbortController()
      const signal = AbortSignal.any([attempt.signal, this.lifetime.signal])
      let timer: ReturnType<typeof setTimeout> | undefined
      const arm = (): void => {
        clearTimeout(timer)
        timer = setTimeout(() => { attempt.abort(new Interrupted('desktop update: ETIMEDOUT')) }, this.idleMs)
      }
      try {
        arm()
        const request = await this.connect(this.route)
        signal.throwIfAborted()
        const response = await request(file.url, {
          signal, credentials: 'omit', cache: 'no-store',
          headers: offset ? { Range: `bytes=${offset}-` } : {},
        })
        signal.throwIfAborted()
        if (response.status === 403 || response.status === 429) {
          const responseHeaders = Object.fromEntries(response.headers.entries())
          await response.body?.cancel().catch((_error: unknown) => { /* Discard unread rate-limit response body. */ })
          throw Object.assign(new Error(`desktop update: HTTP ${response.status}`), {
            statusCode: response.status,
            headers: responseHeaders,
          })
        }
        if ([408, 500, 502, 503, 504].includes(response.status)) {
          throw new Interrupted(`desktop update: HTTP ${response.status}`)
        }
        if (response.status === 206) {
          const range = `bytes ${offset}-${file.size - 1}/${file.size}`
          if (response.headers.get('content-range') !== range) throw new Error('desktop update: unexpected byte range')
        } else if (response.status === 200) {
          if (offset) await output.truncate(0)
          offset = 0
        } else throw new Error(`desktop update: HTTP ${response.status}`)
        if (!response.body) throw new Interrupted('desktop update: missing response body')
        const reader = response.body.getReader()
        let last = performance.now(), sent = offset
        try {
          for (;;) {
            arm()
            const { value, done } = await reader.read().catch((cause: unknown) => {
              signal.throwIfAborted()
              if (offset === file.size) throw cause
              throw new Interrupted('desktop update: interrupted response body', { cause })
            })
            clearTimeout(timer)
            signal.throwIfAborted()
            if (done) break
            if (offset + value.length > file.size) throw new Error('desktop update: oversized installer')
            for (let written = 0; written < value.length;) {
              const { bytesWritten } = await output.write(value, written, value.length - written, offset)
              if (bytesWritten === 0) throw new Error('desktop update: failed to write installer')
              offset += bytesWritten
              written += bytesWritten
            }
            const now = performance.now(), elapsed = now - last
            if (elapsed >= 500 || offset === file.size) {
              const delta = offset - sent
              options.onProgress?.({ total: file.size, delta, transferred: offset, percent: offset * 100 / file.size,
                bytesPerSecond: Math.round(1000 * delta / Math.max(1, elapsed)) })
              last = now
              sent = offset
            }
          }
        } finally { reader.releaseLock() }
        if (offset !== file.size) throw new Interrupted('desktop update: incomplete response')
        return
      } catch (error) {
        this.lifetime.signal.throwIfAborted()
        if (epoch !== this.epoch) { retries = 0; continue }
        const failure: unknown = signal.aborted ? signal.reason : error
        if (!transient(failure) || retries >= 2) throw failure
        clearTimeout(timer)
        attempt.abort()
        await delay(1000 * 2 ** retries++, undefined, { signal: this.lifetime.signal })
      } finally {
        clearTimeout(timer)
        attempt.abort()
        this.attempt = undefined
      }
    }
  }
}
