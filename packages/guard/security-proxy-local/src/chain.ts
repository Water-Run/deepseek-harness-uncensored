/**
 * Loopback chain proxy for child processes.
 *
 * A tool call gets an environment pointing at one listener owned by its session.
 * Plain HTTP through that listener is forwarded to the upstream and captured in
 * full; HTTPS is tunnelled with CONNECT and only its metadata is recorded, which
 * is exactly what a non-intercepting proxy can see. The listener never becomes a
 * system proxy and is never bound beyond loopback.
 * @module @deepseek-ai/dsh-security-proxy-local/chain
 */

import { createServer, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { addAbortListener, once } from 'node:events'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { Socket } from 'node:net'
import { WebError } from '@deepseek-ai/dsh-web'
import type { PinnedResponse } from '@deepseek-ai/dsh-web-fetch-http'
import type { ProxyHttpRequest } from './engine.ts'
import type { CaptureStore, CapturedExchangeInput } from './capture.ts'
import { describeFailure, type UpstreamTunnel, UpstreamFailure } from './upstream.ts'

/** Request and response bodies larger than this are refused rather than buffered. */
const MAX_FORWARD_BODY_BYTES = 8 * 1_048_576

/** Header names the chain proxy must not forward to the next hop. */
const HOP_BY_HOP = new Set([
  'proxy-authorization',
  'proxy-connection',
  'connection',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'te',
  'trailer',
])

/** Owner-defined attribution and cancellation for one complete exchange. */
export interface ProxyExecutionScope {
  /**
   * @param operation - Request or tunnel lifetime observing the supplied cancellation signal.
   * @returns Completion after the request and its cleanup settle.
   */
  <T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T>
}

/** Everything one session's listener needs from the owning engine. */
export interface ChainOptions {
  /** Session the listener attributes its flows to. */
  readonly sessionId: string | null
  /** Tool name shown for every flow this listener handles, read per exchange. */
  tool: () => string
  /** Current engine, upstream and policy cancellation. */
  signal: () => AbortSignal
  /** Hold execution dependencies until forwarding and native cleanup settle. */
  retainExecution: () => () => void
  /** Optional owner attribution and cancellation. Absence preserves the listener's existing signals. */
  executionScope?: ProxyExecutionScope
  /** Send one HTTP hop through the owner's selected enforcement adapter. */
  requestHttp: (
    url: URL, request: ProxyHttpRequest, signal: AbortSignal,
  ) => Promise<PinnedResponse>
  /** Validate or refuse an opaque tunnel before any upstream connection. */
  openTunnel: (host: string, port: number, signal: AbortSignal) => Promise<UpstreamTunnel>
  /** Optional inspected CONNECT transport. Absence preserves opaque tunnelling. Prepare must authorize before acknowledgement. */
  inspectTunnel?: (host: string, port: number, signal: AbortSignal) => Promise<InspectedTunnel>
  /** Capture store every exchange is appended to. */
  capture: Pick<CaptureStore, 'append'> | undefined
  /** Whether capture is currently paused; forwarding continues regardless. */
  paused: (() => boolean) | undefined
  /** Whole HTTP exchange budget, including request-body arrival. */
  timeoutMs: number
  /** Clock, injectable for tests. */
  now?: () => number
}

/** Owner-prepared CONNECT inspector; run resolves only after its socket and requests close. */
export interface InspectedTunnel {
  /**
   * Consume the acknowledged socket. Forward complete, validated HTTP URLs through the existing relay.
   * @param socket - Owned downstream socket, already acknowledged with HTTP 200.
   * @param head - Bytes received after CONNECT headers; preserve them before TLS parsing.
   * @param forward - Relay one inspected request, including capture, cancellation and cleanup.
   * @param signal - Tunnel lifetime, cancelled when the caller or owner closes.
   * @returns Completion after all inspected work is quiescent.
   */
  run(socket: Socket, head: Buffer,
    forward: (request: IncomingMessage, response: ServerResponse) => Promise<void>, signal: AbortSignal): Promise<void>
}

/**
 * One session's loopback HTTP proxy.
 *
 * `port` is assigned by the operating system on `127.0.0.1`; nothing else on the
 * machine is reconfigured. Disposal destroys open tunnels and closes the server.
 */
export class SessionChainProxy {
  private readonly sockets = new Set<Socket>()
  private readonly password = randomBytes(32).toString('base64url')
  private readonly authorization = Buffer.from(`Basic ${Buffer.from(`dsh:${this.password}`).toString('base64')}`)
  private closing = false
  private readonly lifetime = new AbortController()
  private readonly pending = new Set<Promise<void>>()
  private disposal: Promise<void> | undefined
  /** Port assigned by the operating system on loopback. */
  port = 0

  /** 包含此监听器凭据的代理地址，只交给已获准的客户端。 */
  get endpoint(): string {
    return `http://dsh:${this.password}@127.0.0.1:${String(this.port)}`
  }

  private constructor(
    private readonly server: Server,
    private readonly options: ChainOptions,
  ) {}

  /**
   * Bind one listener on loopback and start serving.
   * @param options - session attribution, upstream accessors, and capture.
   * @returns the started listener.
   */
  static async start(options: ChainOptions): Promise<SessionChainProxy> {
    const server = createServer()
    const proxy = new SessionChainProxy(server, options)
    server.on('request', (request, response) => {
      if (!proxy.allows(request)) {
        response.writeHead(407, { 'proxy-authenticate': 'Basic realm="DSH"', connection: 'close' }).end()
        return
      }
      void proxy.track(proxy.scoped(signal => proxy.forward(request, response, signal))).catch((error: unknown) => {
        if (!response.headersSent) response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
        response.end(`security proxy forward failed: ${describeFailure(error)}\n`)
      })
    })
    server.on('connect', (request, socket, head) => {
      if (!proxy.allows(request)) {
        socket.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="DSH"\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
        return
      }
      void proxy.track(proxy.scoped(signal => proxy.tunnel(request, socket as Socket, head, signal))).catch(() => { socket.destroy() })
    })
    server.on('connection', (socket) => {
      proxy.sockets.add(socket)
      socket.once('close', () => { proxy.sockets.delete(socket) })
      socket.on('error', () => { socket.destroy() })
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen({ host: '127.0.0.1', port: 0, exclusive: true }, () => {
        server.off('error', reject)
        resolve()
      })
    })
    const address = server.address()
    /* v8 ignore next 3 -- listen() succeeded, so the address is an AddressInfo. */
    if (address === null || typeof address === 'string') {
      await proxy.close()
      throw new Error('security proxy: the loopback listener reported no port')
    }
    proxy.port = address.port
    return proxy
  }

  /** Close the listener and destroy every socket it still owns. */
  close(): Promise<void> {
    this.disposal ??= this.dispose()
    return this.disposal
  }

  private allows(request: IncomingMessage): boolean {
    const header = request.headers['proxy-authorization']
    if (header === undefined) return false
    const bytes = Buffer.from(header)
    return bytes.length === this.authorization.length && timingSafeEqual(bytes, this.authorization)
  }

  private track(operation: Promise<void>): Promise<void> {
    const owned = operation.finally(() => { this.pending.delete(owned) })
    this.pending.add(owned)
    return owned
  }

  private scoped<T>(operation: (signal?: AbortSignal) => Promise<T>): Promise<T> {
    return this.options.executionScope === undefined ? operation() : this.options.executionScope(operation)
  }

  private async dispose(): Promise<void> {
    this.closing = true
    this.lifetime.abort(new Error('Security proxy listener is closing.'))
    for (const socket of this.sockets) socket.destroy()
    this.sockets.clear()
    const closed = new Promise<void>((resolve) => {
      this.server.close(() => { resolve() })
    })
    await Promise.allSettled([...this.pending, closed])
  }

  /** Forward one absolute-form HTTP request through the upstream and capture it. */
  private async forward(request: IncomingMessage, response: ServerResponse, sourceSignal?: AbortSignal): Promise<void> {
    if (this.closing) { response.destroy(); return }
    const started = this.options.now?.() ?? Date.now()
    const startedAt = performance.now()
    const target = request.url ?? ''
    let parsed: URL
    try {
      parsed = new URL(target)
    } catch {
      response.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
      response.end('security proxy: an HTTP proxy request must carry an absolute URL\n')
      return
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      response.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
      response.end(`security proxy: unsupported scheme ${parsed.protocol}\n`)
      return
    }
    const headers = forwardHeaders(request.headers)
    let body: Buffer | undefined
    let upstreamResponse: PinnedResponse['response'] | undefined
    let responseBytes = 0
    let release: (() => void) | undefined
    const disconnected = new AbortController()
    const onClose = () => { if (!response.writableFinished) disconnected.abort(new Error('Proxy caller disconnected.')) }
    response.once('close', onClose)
    try {
      release = this.options.retainExecution()
      const signal = AbortSignal.any([this.lifetime.signal, this.options.signal(), disconnected.signal,
        AbortSignal.timeout(this.options.timeoutMs), ...sourceSignal === undefined ? [] : [sourceSignal]])
      using _abort = addAbortListener(signal, () => { request.destroy(new Error('Proxy request cancelled.', { cause: signal.reason })) })
      signal.throwIfAborted()
      body = await readBody(request)
      signal.throwIfAborted()
      const exchange = await this.options.requestHttp(parsed, {
        method: request.method ?? 'GET',
        headers,
        ...body === undefined ? {} : { body: new Uint8Array(body) },
      }, signal)
      upstreamResponse = exchange.response
      try {
        const responseHeaders = Object.fromEntries(
          [...upstreamResponse.headers].filter(([name]) => !HOP_BY_HOP.has(name.toLowerCase()) && name.toLowerCase() !== 'content-encoding' && name.toLowerCase() !== 'content-length'),
        )
        response.writeHead(upstreamResponse.status, responseHeaders)
        const captured: Uint8Array[] = []
        let capturedBytes = 0
        const maxCapture = 1_048_576
        if (upstreamResponse.body !== null) {
          const reader = upstreamResponse.body.getReader()
          try {
            for (;;) {
              const chunk = await reader.read()
              if (chunk.done) break
              const value: unknown = chunk.value
              if (!(value instanceof Uint8Array)) throw new TypeError('security proxy: response stream must contain bytes')
              responseBytes += value.byteLength
              if (capturedBytes < maxCapture) {
                const remaining = maxCapture - capturedBytes
                captured.push(value.byteLength <= remaining ? value : value.subarray(0, remaining))
                capturedBytes += Math.min(value.byteLength, remaining)
              }
              if (!response.write(value)) await once(response, 'drain', { signal })
            }
          } finally { await reader.cancel().catch(() => undefined); reader.releaseLock() }
        }
        response.end()
        this.record({
          at: started,
          kind: 'http',
          origin: 'proxy',
          sessionId: this.options.sessionId,
          tool: this.options.tool(),
          method: request.method ?? 'GET',
          target: parsed.toString(),
          status: upstreamResponse.status,
          durationMs: Math.round(performance.now() - startedAt),
          requestBytes: body?.byteLength ?? 0,
          responseBytes,
          outcome: 'complete',
          note: null,
          requestHeaders: Object.entries(headers),
          responseHeaders: [...upstreamResponse.headers],
          requestBody: body === undefined ? null : new TextDecoder().decode(body),
          responseBody: new TextDecoder().decode(concat(captured)),
          ...responseBytes > capturedBytes ? { responseCaptureLimit: 'relay' as const } : {},
          contentType: upstreamResponse.headers.get('content-type'),
        })
      } finally { await exchange.close() }
    } catch (error: unknown) {
      const failure = error instanceof UpstreamFailure ? error : new UpstreamFailure('unreachable', describeFailure(error), { cause: error })
      this.record({
        ...errorInput(this.options, started, parsed.toString(), request, startedAt, body, failure, error),
        status: upstreamResponse?.status ?? null,
        responseBytes,
        responseHeaders: upstreamResponse === undefined ? [] : [...upstreamResponse.headers],
        contentType: upstreamResponse?.headers.get('content-type') ?? null,
      })
      if (response.headersSent) response.destroy()
      else {
        response.writeHead(policyStatus(error), { 'content-type': 'text/plain; charset=utf-8' })
        response.end(`security proxy: ${failure.message}\n`)
      }
    } finally { response.off('close', onClose); release?.() }
  }

  /** Tunnel one CONNECT request and record only what the tunnel itself reveals. */
  private async tunnel(request: IncomingMessage, socket: Socket, head: Buffer, sourceSignal?: AbortSignal): Promise<void> {
    if (this.closing) { socket.destroy(); return }
    const started = this.options.now?.() ?? Date.now()
    const startedAt = performance.now()
    const authority = request.url ?? ''
    const [host, port] = splitAuthority(authority)
    if (host === undefined || port === undefined) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n')
      return
    }
    let release: (() => void) | undefined
    let upstreamTunnel: UpstreamTunnel | undefined
    let bridged = false
    const disconnected = new AbortController()
    const onClose = () => { if (!bridged) disconnected.abort(new Error('Proxy tunnel caller disconnected.')) }
    socket.once('close', onClose)
    try {
      release = this.options.retainExecution()
      const signal = AbortSignal.any([this.lifetime.signal, this.options.signal(), disconnected.signal,
        ...sourceSignal === undefined ? [] : [sourceSignal]])
      using _abort = addAbortListener(signal, () => { socket.destroy(); upstreamTunnel?.socket.destroy() })
      signal.throwIfAborted()
      if (this.options.inspectTunnel !== undefined) {
        const inspector = await this.options.inspectTunnel(host, port, signal)
        signal.throwIfAborted()
        bridged = true
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
        await inspector.run(socket, head, (incoming, response) => this.forward(incoming, response, sourceSignal), signal)
        return
      }
      upstreamTunnel = await this.options.openTunnel(host, port, signal)
      signal.throwIfAborted()
      const remote = upstreamTunnel.socket
      bridged = true
      const finished = Promise.withResolvers<boolean>()
      let sent = head.byteLength
      let received = 0
      socket.on('data', (chunk: Buffer) => { sent += chunk.byteLength })
      remote.on('data', (chunk: Buffer) => { received += chunk.byteLength })
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.byteLength > 0) remote.write(head)
      socket.pipe(remote)
      remote.pipe(socket)
      let recorded = false
      let failed = false
      const finish = (): void => {
        if (recorded) return
        recorded = true
        socket.destroy()
        remote.destroy()
        this.record({
          at: started,
          kind: 'tunnel',
          origin: 'proxy',
          sessionId: this.options.sessionId,
          tool: this.options.tool(),
          method: 'CONNECT',
          target: authority,
          status: null,
          durationMs: Math.round(performance.now() - startedAt),
          requestBytes: sent,
          responseBytes: received,
          outcome: signal.aborted || failed ? 'error' : 'complete',
          note: signal.aborted ? 'cancelled' : failed ? 'tunnel-failed' : 'tunnel-metadata-only',
          requestHeaders: [['host', authority]],
          responseHeaders: [],
          requestBody: null,
          responseBody: null,
          contentType: null,
        })
        finished.resolve(true)
      }
      socket.once('close', finish)
      remote.once('close', finish)
      const failure = () => { failed = true; finish() }
      socket.once('error', failure)
      remote.once('error', failure)
      if (socket.destroyed || remote.destroyed) finish()
      await finished.promise
    } catch (error: unknown) {
      const failure = error instanceof UpstreamFailure ? error : new UpstreamFailure('unreachable', describeFailure(error), { cause: error })
      this.record(errorInput(this.options, started, authority, request, startedAt, undefined, failure, error))
      if (bridged) { socket.destroy(); return }
      const reply = policyStatus(error) === 403 ? '403 Forbidden' : '502 Bad Gateway'
      await new Promise<void>((resolve) => { socket.end(`HTTP/1.1 ${reply}\r\n\r\n`, () => { resolve() }) })
    } finally {
      socket.off('close', onClose)
      try { await Promise.all([closeSocket(socket), ...upstreamTunnel === undefined ? [] : [closeSocket(upstreamTunnel.socket)]]) }
      finally { release?.() }
    }
  }

  /** Append one exchange unless the owner paused capture. */
  private record(input: CapturedExchangeInput): void {
    if (this.options.capture === undefined || this.options.paused?.() === true) return
    this.options.capture.append(input)
  }
}

/** Wait for native socket closure before releasing its execution dependencies. */
async function closeSocket(socket: Socket): Promise<void> {
  if (socket.closed) return
  await new Promise<void>((resolve) => { socket.once('close', () => { resolve() }); socket.destroy() })
}

function policyStatus(error: unknown): number {
  return error instanceof WebError && (error.code.startsWith('TARGET_') || error.code === 'WEB_TARGET_PROTECTED') ? 403 : 502
}

/** Synthesize the failed exchange row for one refused request. */
function errorInput(
  options: ChainOptions,
  at: number,
  target: string,
  request: IncomingMessage,
  startedAt: number,
  body: Buffer | undefined,
  failure: UpstreamFailure,
  original?: unknown,
): CapturedExchangeInput {
  return {
    at,
    kind: request.method === 'CONNECT' ? 'tunnel' : 'http',
    origin: 'proxy',
    sessionId: options.sessionId,
    tool: options.tool(),
    method: request.method ?? 'GET',
    target,
    status: null,
    durationMs: Math.round(performance.now() - startedAt),
    requestBytes: body?.byteLength ?? 0,
    responseBytes: 0,
    outcome: 'error',
    note: original instanceof WebError ? original.code : failure.failure,
    requestHeaders: Object.entries(forwardHeaders(request.headers)),
    responseHeaders: [],
    requestBody: body === undefined ? null : new TextDecoder().decode(body),
    responseBody: null,
    contentType: null,
  }
}

/** Convert incoming headers to a plain forwardable record. */
function forwardHeaders(headers: IncomingHttpHeaders): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined) continue
    if (HOP_BY_HOP.has(name.toLowerCase())) continue
    result[name] = Array.isArray(value) ? value.join(', ') : value
  }
  return result
}

/** Collect a request body up to {@link MAX_FORWARD_BODY_BYTES}. */
async function readBody(request: IncomingMessage): Promise<Buffer | undefined> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of request) {
    const buffer = chunk as Buffer
    total += buffer.byteLength
    if (total > MAX_FORWARD_BODY_BYTES) throw new Error(`request body exceeds ${String(MAX_FORWARD_BODY_BYTES)} bytes`)
    chunks.push(buffer)
  }
  return chunks.length === 0 ? undefined : Buffer.concat(chunks)
}

/** Concatenate captured chunks without copying twice. */
function concat(chunks: readonly Uint8Array[]): Uint8Array {
  if (chunks.length === 0) return new Uint8Array(0)
  if (chunks.length === 1) return chunks[0] as Uint8Array
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  const result = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.byteLength
  }
  return result
}

/** Split a CONNECT authority into host and port, accepting bracketed IPv6. */
function splitAuthority(authority: string): [string | undefined, number | undefined] {
  const match = /^\[([^\]]+)\]:(\d+)$/.exec(authority) ?? /^([^:]+):(\d+)$/.exec(authority)
  if (match === null) return [undefined, undefined]
  const host = match[1]
  const port = Number(match[2])
  if (host === undefined || !Number.isInteger(port) || port < 1 || port > 65_535) return [undefined, undefined]
  return [host, port]
}
