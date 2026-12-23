import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, request as httpRequest, type Server } from 'node:http'
import { getGlobalDispatcher, ProxyAgent, Response } from 'undici'
import { connect as netConnect, type Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { WebError } from '@deepseek-ai/dsh-web'
import { CaptureStore } from '../src/capture.ts'
import { SecurityProxyEngine, type EgressSubject, type EngineOptions } from '../src/engine.ts'
import { SettingsStore } from '../src/settings.ts'
import type { Upstream } from '../src/upstream.ts'
import { SessionChainProxy } from '../src/chain.ts'
import { startLocalProxy, startLocalTarget, startTcpEcho, type LocalProxy, type LocalTarget, type LocalTcpTarget } from './support/local-proxy.ts'

const subject = (id: string): EgressSubject => ({ session: { id: SessionId(id) } })

interface Harness {
  readonly store: SettingsStore
  readonly engine: SecurityProxyEngine
  readonly capture: CaptureStore
  readonly upstream: LocalProxy
  readonly target: LocalTarget
  readonly echo: LocalTcpTarget
  readonly warnings: string[]
  readonly chain: URL
}

let harness: Harness | undefined
let root: string | undefined

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'dshu-security-engine-'))
})

afterEach(async () => {
  if (harness !== undefined) {
    await harness.engine.dispose()
    await harness.upstream.close()
    await harness.target.close()
    await harness.echo.close()
    harness = undefined
  }
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

/** Build the engine over real loopback servers. */
async function build(
  patch: Partial<EngineOptions> = {},
  create: (options: EngineOptions) => SecurityProxyEngine = options => new SecurityProxyEngine(options),
): Promise<Harness> {
  const upstream = await startLocalProxy()
  const target = await startLocalTarget()
  const echo = await startTcpEcho()
  const capture = new CaptureStore(() => ({ maxFlows: 50, maxBodyBytes: 4_096, retentionMs: 600_000 }))
  const store = await SettingsStore.open(join(root ?? tmpdir(), 'security-proxy.json'))
  const warnings: string[] = []
  const presets = new Map<string, string>([['sess-a', 'security'], ['sess-b', 'standard']])
  const engine = create({
    store,
    capture,
    vault: { present: async () => true, resolve: async () => 'secret', save: async () => undefined },
    presetOf: scope => presets.get(scope.session.id) ?? 'standard',
    sessionIdOf: scope => scope.session.id,
    testTarget: { host: '127.0.0.1', port: echo.port },
    connectTimeoutMs: 4_000,
    requestTimeoutMs: 5_000,
    maxRedirects: 3,
    maxBodyChars: 10_000,
    maxResponseBytes: 1_000_000,
    maxExportBytes: 134_217_728,
    userAgent: 'dshu-test',
    warnDisabled: (id) => { warnings.push(id) },
    ...patch,
  })
  await engine.configure({ enabled: true, protocol: 'http', host: '127.0.0.1', port: upstream.port })
  const env = await engine.environment(subject('sess-a'), 'bash')
  const chain = new URL(env?.HTTP_PROXY ?? 'http://127.0.0.1:0')
  harness = { store, engine, capture, upstream, target, echo, warnings, chain }
  return harness
}

function authorization(proxy: URL): string {
  return 'Basic ' + Buffer.from(`${proxy.username}:${proxy.password}`).toString('base64')
}

/** Issue one absolute-form request through the chain listener. */
function throughChain(proxy: URL, url: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ host: proxy.hostname, port: proxy.port, method: 'GET', path: url,
      headers: { host: new URL(url).host, 'proxy-authorization': authorization(proxy) } }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => { resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }) })
    })
    request.on('error', reject)
    request.end()
  })
}

/** Open one CONNECT tunnel through the chain listener and exchange bytes. */
function tunnelThrough(proxy: URL, authority: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = netConnect(Number(proxy.port), proxy.hostname, () => {
      socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\nProxy-Authorization: ${authorization(proxy)}\r\n\r\n`)
    })
    let buffer = ''
    let upgraded = false
    socket.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8')
      if (!upgraded && buffer.includes('\r\n\r\n')) {
        upgraded = true
        const index = buffer.indexOf('\r\n\r\n') + 4
        buffer = buffer.slice(index)
        socket.write('ping')
        return
      }
      if (upgraded && buffer.includes('ping')) {
        socket.end()
        resolve(buffer)
      }
    })
    socket.on('error', reject)
    socket.setTimeout(4_000, () => { socket.destroy(); reject(new Error('tunnel timed out')) })
  })
}

describe('covered retrieval', () => {
  it.each([0, -1])('applies the export byte budget including UTF-8 and the final newline (%s)', async (margin) => {
    const capture = new CaptureStore(() => ({ maxFlows: 50, maxBodyBytes: 4_096, retentionMs: 600_000 }), () => 1_000)
    capture.append({ at: 1_000, kind: 'http', origin: 'client', sessionId: 'sess-a', tool: 'web_fetch', method: 'GET',
      target: 'http://target.test/', status: 200, durationMs: 1, requestBytes: 0, responseBytes: 1_536,
      requestHeaders: [], responseHeaders: [], requestBody: null, responseBody: '安全'.repeat(256),
      contentType: 'text/plain', outcome: 'complete', note: null })
    const expected = capture.snapshot({}, false)
    const maxExportBytes = Buffer.byteLength(JSON.stringify(expected) + '\n', 'utf8') + margin
    const h = await build({ capture, maxExportBytes })
    expect(h.engine.exportCapture({})).toEqual(margin === 0 ? { kind: 'ready', data: expected } : { kind: 'too-large', maxBytes: maxExportBytes })
    const empty = h.engine.exportCapture({ text: 'not-retained-secret' })
    expect(empty).toMatchObject({ kind: 'ready', data: { filtered: true, flows: [] } })
    expect(JSON.stringify(empty)).not.toContain('not-retained-secret')
  })

  it('retains tool attribution across concurrent commands and persistent terminals', async () => {
    const h = await build({ presetOf: () => 'security' })
    const terminal = await h.engine.environment(subject('sess-a'), 'terminal_open')
    const terminalProxy = new URL(terminal!.HTTP_PROXY!)
    expect(terminalProxy.port).not.toBe(h.chain.port)
    expect(await h.engine.environment(subject('sess-a'), 'terminal_open')).toEqual(terminal)
    const other = await h.engine.environment(subject('sess-b'), 'terminal_open')
    const otherProxy = new URL(other!.HTTP_PROXY!)
    const terminalUrl = `${h.target.url}?from=terminal`
    const shellUrl = `${h.target.url}?from=shell`
    await Promise.all([throughChain(terminalProxy, terminalUrl), throughChain(h.chain, shellUrl)])
    expect(h.engine.list().map(row => [row.tool, row.target])).toEqual(expect.arrayContaining([
      ['terminal_open', terminalUrl], ['bash', shellUrl],
    ]))
    h.engine.forgetSession(SessionId('sess-a'))
    expect((await h.engine.state()).listeners).toBe(1)
    expect((await throughChain(otherProxy, h.target.url)).status).toBe(200)
    await h.engine.dispose()
    for (const route of [terminalProxy, h.chain, otherProxy]) await expect(throughChain(route, h.target.url)).rejects.toThrow()
  })

  it('retrieves through the upstream and records the plaintext exchange', async () => {
    const h = await build()
    const result = await h.engine.fetchTarget(subject('sess-a'), h.target.url, new AbortController().signal)
    expect(result.statusCode).toBe(200)
    expect(result.body).toEqual({ kind: 'text', content: 'target body' })
    expect(h.upstream.requests.map(entry => entry.url)).toEqual([h.target.url])
    const flows = h.engine.list()
    expect(flows).toHaveLength(1)
    expect(flows[0]).toMatchObject({
      kind: 'http',
      origin: 'client',
      sessionId: 'sess-a',
      tool: 'web_fetch',
      status: 200,
      outcome: 'complete',
    })
    const detail = h.engine.detail(flows[0]?.id ?? '')
    expect(detail?.responseBody).toBe('target body')
    expect(detail?.responseHeaders).toContainEqual({ name: 'set-cookie', value: 'session=secret-cookie' })
  })

  it('lets a non-security session keep the direct path', async () => {
    const h = await build()
    expect(h.engine.route(subject('sess-b'), 'web_fetch')).toBeUndefined()
    const failure = await h.engine.fetchTarget(subject('sess-b'), h.target.url, new AbortController().signal).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(WebError)
    expect((failure as WebError).code).toBe('SECURITY_PROXY_NOT_COVERED')
    expect(h.upstream.requests).toHaveLength(0)
    expect(h.engine.list()).toHaveLength(0)
  })

  it('stops routing and warns once per conversation when disabled', async () => {
    const h = await build()
    await h.engine.configure({ enabled: false, warnWhenDisabled: true })
    expect(h.engine.route(subject('sess-a'), 'bash')).toBeUndefined()
    expect(h.engine.route(subject('sess-a'), 'bash')).toBeUndefined()
    expect(h.engine.route(subject('sess-b'), 'bash')).toBeUndefined()
    expect(h.warnings).toEqual(['sess-a'])
    h.engine.forgetSession(SessionId('sess-a'))
    expect(h.engine.route(subject('sess-a'), 'bash')).toBeUndefined()
    expect(h.warnings).toEqual(['sess-a', 'sess-a'])
  })

  it('reports an unreachable upstream instead of pretending the request was proxied', async () => {
    const upstream = await startLocalProxy()
    const target = await startLocalTarget()
    const echo = await startTcpEcho()
    const capture = new CaptureStore(() => ({ maxFlows: 10, maxBodyBytes: 1_024, retentionMs: 60_000 }))
    const store = await SettingsStore.open(join(root ?? tmpdir(), 'unreachable.json'))
    const engine = new SecurityProxyEngine({
      store,
      capture,
      vault: { present: async () => false, resolve: async () => undefined, save: async () => undefined },
      presetOf: () => 'security',
      sessionIdOf: scope => scope.session.id,
      testTarget: { host: '127.0.0.1', port: echo.port },
      connectTimeoutMs: 1_000,
      requestTimeoutMs: 1_000,
      maxRedirects: 2,
      maxBodyChars: 1_000,
      maxResponseBytes: 10_000,
      maxExportBytes: 134_217_728,
      userAgent: 'dshu-test',
    })
    await upstream.close()
    await echo.close()
    try {
      const state = await engine.configure({ enabled: true, host: '127.0.0.1', port: upstream.port })
      expect(state.status).toBe('failed')
      expect(state.failure).not.toBeNull()
      const failure = await engine.fetchTarget(subject('sess-a'), target.url, new AbortController().signal).catch((error: unknown) => error)
      expect(failure).toBeInstanceOf(WebError)
      expect((failure as WebError).code).toBe('SECURITY_PROXY_UNREACHABLE')
      expect((await engine.state()).status).toBe('failed')
      expect(capture.list()).toHaveLength(1)
      expect(capture.list()[0]?.outcome).toBe('error')
    } finally {
      await engine.dispose()
      await target.close()
    }
  })
})

describe('connection check', () => {
  it('advances the check time only when a check completes', async () => {
    let clock = 1_000, hold = false
    class HeldEngine extends SecurityProxyEngine {
      readonly probing = Promise.withResolvers<undefined>()
      protected override async probe(_upstream: Upstream, signal: AbortSignal): Promise<number> {
        if (hold) {
          this.probing.resolve(undefined)
          await new Promise<void>((_resolve, reject) => {
            signal.addEventListener('abort', () => { reject(new Error('Probe interrupted', { cause: signal.reason })) }, { once: true })
          })
        }
        return 1
      }
    }
    let engine!: HeldEngine
    const h = await build({ now: () => clock }, (options) => { engine = new HeldEngine(options); return engine })
    const completed = (await h.engine.state()).checkedAt
    hold = true; clock = 2_000
    const interrupted = h.engine.test()
    await engine.probing.promise
    await h.engine.configure({ enabled: false })
    await expect(interrupted).rejects.toBeDefined()
    expect((await h.engine.state()).checkedAt).toBe(completed)
    hold = false; clock = 3_000
    await h.engine.configure({ enabled: true })
    expect((await h.engine.state())).toMatchObject({ status: 'ready', checkedAt: 3_000 })
  })

  it('leaves a disabled proxy without a failure after a check', async () => {
    const h = await build()
    await h.engine.configure({ enabled: false })
    expect(await h.engine.test()).toMatchObject({ ok: false, failure: 'invalid-config', detail: null })
    expect(await h.engine.state()).toMatchObject({ status: 'off', failure: null, detail: null })
  })

  it('requires a real CONNECT through the upstream', async () => {
    const h = await build()
    expect(h.upstream.tunnels.length).toBeGreaterThan(0)
    expect((await h.engine.state()).status).toBe('ready')
    h.upstream.setTunnelStatus(403)
    const failed = await h.engine.test()
    expect(failed.ok).toBe(false)
    expect((await h.engine.state()).status).toBe('failed')
  })

  it('classifies rejected credentials as an authentication failure', async () => {
    const h = await build({
      vault: { present: async () => true, resolve: async () => 'wrong', save: async () => undefined },
    })
    h.upstream.setCredentials({ user: 'ops', pass: 'secret' })
    await h.engine.configure({ enabled: true, authEnabled: true, username: 'ops', host: '127.0.0.1', port: h.upstream.port })
    const result = await h.engine.test()
    expect(result.ok).toBe(false)
    expect(result.failure).toBe('auth')
  })
})

describe('child-process coverage', () => {
  it('forwards plain HTTP through the per-session listener and attributes it', async () => {
    const h = await build()
    const env = await h.engine.environment(subject('sess-a'), 'bash')
    expect(env).toMatchObject({
      HTTP_PROXY: h.chain.href.slice(0, -1),
      HTTPS_PROXY: h.chain.href.slice(0, -1),
      NO_PROXY: '',
      NODE_USE_ENV_PROXY: '1',
    })
    expect(h.upstream.requests).toHaveLength(0)
    const response = await throughChain(h.chain, h.target.url)
    expect(response).toEqual({ status: 200, body: 'target body' })
    expect(h.upstream.requests.map(entry => entry.url)).toEqual([h.target.url])
    const flows = h.engine.list()
    expect(flows[0]).toMatchObject({ origin: 'proxy', sessionId: 'sess-a', tool: 'bash', status: 200 })
  })

  it('records only tunnel metadata for CONNECT', async () => {
    const h = await build()
    const echoed = await tunnelThrough(h.chain, `127.0.0.1:${String(h.echo.port)}`)
    expect(echoed).toBe('ping')
    await vi.waitFor(() => { expect(h.engine.list().some(entry => entry.kind === 'tunnel')).toBe(true) })
    const flow = h.engine.list().find(entry => entry.kind === 'tunnel')
    expect(flow).toMatchObject({
      kind: 'tunnel',
      origin: 'proxy',
      sessionId: 'sess-a',
      method: 'CONNECT',
      target: `127.0.0.1:${String(h.echo.port)}`,
      status: null,
      note: 'tunnel-metadata-only',
    })
    const detail = h.engine.detail(flow?.id ?? '')
    expect(detail?.requestBody).toBeNull()
    expect(detail?.responseBody).toBeNull()
    expect(h.upstream.tunnels.map(entry => entry.authority)).toContain(`127.0.0.1:${String(h.echo.port)}`)
  })

  it('hands no proxy environment to an uncovered session', async () => {
    const h = await build()
    expect(await h.engine.environment(subject('sess-b'), 'bash')).toBeUndefined()
  })
})

describe('capture controls', () => {
  it('serializes settings and capture changes without overwriting another accepted patch', async () => {
    const h = await build()
    const entered = Promise.withResolvers<boolean>(), resume = Promise.withResolvers<boolean>()
    const write = h.store.write.bind(h.store)
    let first = true
    const mocked = vi.spyOn(h.store, 'write').mockImplementation(async (settings) => {
      if (first) { first = false; entered.resolve(true); await resume.promise }
      await write(settings)
    })
    const settings = h.engine.configure({ warnWhenDisabled: true })
    await entered.promise
    const paused = h.engine.setPaused(true)
    try { resume.resolve(true); await Promise.all([settings, paused]) }
    finally { resume.resolve(true); await Promise.allSettled([settings, paused]); mocked.mockRestore() }
    expect(h.store.value).toMatchObject({ warnWhenDisabled: true, capturePaused: true })
  })

  it('keeps a saved user name without sending credentials while authentication is disabled', async () => {
    const h = await build()
    expect((await h.engine.configure({ username: 'saved-user', authEnabled: false })).status).toBe('ready')
    await h.engine.fetchTarget(subject('sess-a'), h.target.url, new AbortController().signal)
    expect(h.upstream.requests[0]?.authorization).toBeUndefined()
    expect((await h.engine.state()).settings.username).toBe('saved-user')
  })

  it('keeps routing while capture is paused and clears on demand', async () => {
    const h = await build()
    await h.engine.fetchTarget(subject('sess-a'), h.target.url, new AbortController().signal)
    expect(h.engine.list()).toHaveLength(1)
    await h.engine.setPaused(true)
    await h.engine.fetchTarget(subject('sess-a'), h.target.url, new AbortController().signal)
    expect(h.engine.list()).toHaveLength(1)
    expect(h.upstream.requests).toHaveLength(2)
    expect((await h.engine.state()).capture.paused).toBe(true)
    h.engine.clear()
    expect(h.engine.list()).toHaveLength(0)
  })

  it('cuts a large body at the capture cap and flags it', async () => {
    const h = await build()
    const big = 'x'.repeat(20_000)
    const bigTarget = await startLocalTarget(big)
    try {
      const result = await h.engine.fetchTarget(subject('sess-a'), bigTarget.url, new AbortController().signal)
      expect(result.body.content).toHaveLength(10_000)
      expect(result.truncated).toBe(true)
      const flow = h.engine.list()[0]
      const detail = h.engine.detail(flow?.id ?? '')
      expect(detail?.bodyTruncated).toBe(true)
      expect((detail?.responseBody ?? '').length).toBeLessThanOrEqual(4_096)
    } finally {
      await bigTarget.close()
    }
  })

  it('flags a streamed response cut by the controlled read limit before storage', async () => {
    const h = await build({ maxResponseBytes: 64 })
    const target = await startLocalTarget('x'.repeat(100))
    try {
      const result = await h.engine.fetchTarget(subject('sess-a'), target.url, new AbortController().signal)
      expect(result.truncated).toBe(true)
      const [flow] = h.engine.list()
      expect(h.engine.detail(flow?.id ?? '')).toMatchObject({
        responseBody: 'x'.repeat(64), bodyTruncated: true, bodyLimits: { responseCapture: 'read' },
      })
    } finally {
      await target.close()
    }
  })

  it('flags a response clipped for capture while forwarding the full body', async () => {
    const maxCapture = 1_048_576
    const capture = new CaptureStore(() => ({ maxFlows: 50, maxBodyBytes: maxCapture, retentionMs: 600_000 }))
    const h = await build({ capture })
    const body = 'x'.repeat(maxCapture + 1)
    const target = await startLocalTarget(body)
    try {
      const response = await throughChain(h.chain, target.url)
      expect(response.body).toBe(body)
      const [flow] = h.engine.list()
      const detail = h.engine.detail(flow?.id ?? '')
      expect(detail).toMatchObject({ responseBytes: body.length, bodyTruncated: true })
      expect(detail?.responseBody).toHaveLength(maxCapture)
      expect(h.engine.exportCapture({})).toMatchObject({
        kind: 'ready',
        data: { flows: [{ id: flow?.id, bodyTruncated: true, bodyLimits: { responseCapture: 'relay' } }] },
      })
    } finally {
      await target.close()
    }
  })

  it('keeps HTTP metadata when the forwarded response fails after a chunk', async () => {
    const capture = new CaptureStore(() => ({ maxFlows: 50, maxBodyBytes: 4_096, retentionMs: 600_000 }))
    const fail = Promise.withResolvers<boolean>()
    const chunk = new TextEncoder().encode('sample')
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(chunk) },
      async pull(controller) {
        await fail.promise
        controller.error(new Error('Fixture response stopped'))
      },
    })
    const proxy = await SessionChainProxy.start({
      sessionId: 'fixture',
      tool: () => 'fixture',
      signal: () => new AbortController().signal,
      retainExecution: () => () => {},
      requestHttp: async () => ({
        response: new Response(stream, { status: 200, headers: { 'content-type': 'text/plain', 'set-cookie': 'session=fixture' } }),
        close: async () => {},
      }),
      openTunnel: async () => { throw new Error('Fixture only serves HTTP') },
      capture,
      paused: undefined,
      timeoutMs: 4_000,
    })
    try {
      const status = await new Promise<number>((resolve, reject) => {
        const request = httpRequest({ host: '127.0.0.1', port: proxy.port, path: 'http://fixture.test/',
          headers: { 'proxy-authorization': authorization(new URL(proxy.endpoint)) } }, (response) => {
          response.once('data', () => { fail.resolve(true) })
          response.once('error', () => { resolve(response.statusCode ?? 0) })
          response.once('end', () => { reject(new Error('Fixture expected an incomplete response')) })
        })
        request.on('error', reject)
        request.setTimeout(4_000, () => { request.destroy(new Error('Fixture request timed out')) })
        request.end()
      })
      expect(status).toBe(200)
      const [detail] = capture.snapshot({}, false).flows
      expect(detail).toMatchObject({
        status: 200,
        outcome: 'error',
        responseBytes: chunk.byteLength,
        responseBody: null,
        responseHeaders: expect.arrayContaining([{ name: 'set-cookie', value: 'session=fixture' }]) as { name: string; value: string }[],
      })
    } finally {
      fail.resolve(true)
      await proxy.close()
    }
  })
})

describe('cancellation and shutdown', () => {
  it('bounds the entire CONNECT handshake even while the proxy keeps sending incomplete headers', async () => {
    const h = await build({ connectTimeoutMs: 1000 })
    let writes = 0
    const sockets = new Set<Duplex>()
    const partial = createServer()
    partial.on('connect', (_request, socket) => {
      sockets.add(socket)
      socket.on('error', () => { socket.destroy() })
      socket.write('HTTP/1.1 200 ')
      const ticker = setInterval(() => { writes++; socket.write(' ') }, 10)
      socket.once('close', () => { clearInterval(ticker); sockets.delete(socket) })
    })
    const port = await portOf(partial)
    try {
      expect(await h.engine.configure({ port })).toMatchObject({ status: 'failed', failure: 'timeout' })
      expect(writes).toBeGreaterThan(0)
    } finally { for (const socket of sockets) socket.destroy(); await stop(partial) }
  })

  it('keeps an established CONNECT alive beyond the HTTP and handshake budgets', async () => {
    const h = await build({ requestTimeoutMs: 100, connectTimeoutMs: 1000 })
    const socket = await new Promise<Socket>((resolve, reject) => {
      const request = httpRequest({ host: '127.0.0.1', port: h.chain.port, method: 'CONNECT',
        path: `127.0.0.1:${h.echo.port}`, headers: { 'proxy-authorization': authorization(h.chain) } })
      request.once('connect', (response, connected) => {
        if (response.statusCode !== 200) { connected.destroy(); reject(new Error('CONNECT was refused')); return }
        resolve(connected)
      })
      request.once('error', reject)
      request.end()
    })
    let failure: Error | undefined
    socket.on('error', (error) => { failure = error })
    socket.setTimeout(2000, () => { socket.destroy(new Error('Fixture echo did not arrive')) })
    try {
      // Elapsed time is the subject: neither the HTTP limit nor a completed handshake may expire this established tunnel.
      await new Promise(resolve => setTimeout(resolve, 1100))
      expect(failure).toBeUndefined()
      expect(socket.destroyed).toBe(false)
      const echoed = new Promise<string>((resolve, reject) => {
        socket.once('data', (chunk: Buffer) => { resolve(chunk.toString()) })
        socket.once('error', reject)
      })
      socket.write('ping')
      expect(await echoed).toBe('ping')
    } finally {
      await new Promise<void>((resolve) => {
        if (socket.closed) { resolve(); return }
        socket.once('close', () => { resolve() }); socket.destroy()
      })
    }
  })

  it('waits for a forgotten session listener before releasing the shared dispatcher', async () => {
    const h = await build()
    const entered = Promise.withResolvers<boolean>(), resume = Promise.withResolvers<boolean>()
    const order: string[] = []
    // oxlint-disable-next-line typescript/unbound-method -- The spy forwards the original receiver through call.
    const close = SessionChainProxy.prototype.close
    // oxlint-disable-next-line typescript/unbound-method -- The spy forwards the original receiver through apply.
    const destroy = ProxyAgent.prototype.destroy
    const closeSpy = vi.spyOn(SessionChainProxy.prototype, 'close').mockImplementation(async function (this: SessionChainProxy) {
      entered.resolve(true); await resume.promise; await close.call(this); order.push('listener')
    })
    const destroySpy = vi.spyOn(ProxyAgent.prototype, 'destroy').mockImplementation(function (this: ProxyAgent, ...args) {
      order.push('dispatcher'); return destroy.apply(this, args)
    })
    h.engine.forgetSession(SessionId('sess-a'))
    await entered.promise
    const stopping = h.engine.dispose()
    try { resume.resolve(true); await stopping }
    finally { resume.resolve(true); await stopping; closeSpy.mockRestore(); destroySpy.mockRestore() }
    expect(order[0]).toBe('listener')
    expect(order.slice(1)).toContain('dispatcher')
  })

  it('refuses a retiring listener even while a replacement for the same Session is already active', async () => {
    const h = await build(), entered = Promise.withResolvers<boolean>(), release = Promise.withResolvers<boolean>()
    // oxlint-disable-next-line typescript/unbound-method -- The spy forwards with the listener's original receiver.
    const close = SessionChainProxy.prototype.close
    const closing = vi.spyOn(SessionChainProxy.prototype, 'close').mockImplementation(async function (this: SessionChainProxy) {
      if (String(this.port) === h.chain.port) { entered.resolve(true); await release.promise }
      await close.call(this)
    })
    try {
      h.engine.forgetSession(SessionId('sess-a'))
      await entered.promise
      const before = { requests: h.upstream.requests.length, tunnels: h.upstream.tunnels.length }
      expect((await throughChain(h.chain, h.target.url)).status).toBeGreaterThanOrEqual(400)
      expect({ requests: h.upstream.requests.length, tunnels: h.upstream.tunnels.length }).toEqual(before)
      const replacement = await h.engine.environment(subject('sess-a'), 'bash')
      if (replacement?.HTTP_PROXY === undefined) throw new Error('Missing replacement route')
      const route = new URL(replacement.HTTP_PROXY)
      expect(route.port).not.toBe(h.chain.port)
      expect((await throughChain(route, h.target.url)).status).toBe(200)
      const after = { requests: h.upstream.requests.length, tunnels: h.upstream.tunnels.length }
      expect((await throughChain(h.chain, h.target.url)).status).toBeGreaterThanOrEqual(400)
      expect({ requests: h.upstream.requests.length, tunnels: h.upstream.tunnels.length }).toEqual(after)
    } finally {
      release.resolve(true)
      await h.engine.dispose()
      closing.mockRestore()
    }
  })

  it('does not publish a pending listener endpoint after its Session has been withdrawn', async () => {
    const h = await build(), entered = Promise.withResolvers<boolean>(), release = Promise.withResolvers<boolean>()
    const start = SessionChainProxy.start.bind(SessionChainProxy)
    const opening = vi.spyOn(SessionChainProxy, 'start').mockImplementation(async (...args) => {
      const proxy = await start(...args)
      entered.resolve(true)
      await release.promise
      return proxy
    })
    try {
      const pending = h.engine.environment(subject('sess-a'), 'pending-listener')
      const rejected = expect(pending).rejects.toThrow('This proxy route was withdrawn.')
      await entered.promise
      h.engine.forgetSession(SessionId('sess-a'))
      release.resolve(true)
      await rejected
      expect((await h.engine.state()).listeners).toBe(0)
    } finally {
      release.resolve(true)
      await h.engine.dispose()
      opening.mockRestore()
    }
  })

  it('reports caller cancellation instead of a proxy failure', async () => {
    const h = await build({ requestTimeoutMs: 30_000 })
    const slow = createServer((_request, response) => {
      setTimeout(() => { response.writeHead(200, { 'content-type': 'text/plain' }); response.end('late') }, 2_000)
    })
    const port = await portOf(slow)
    try {
      const controller = new AbortController()
      const pending = h.engine.fetchTarget(subject('sess-a'), `http://127.0.0.1:${String(port)}/slow`, controller.signal)
      setTimeout(() => { controller.abort() }, 20)
      const failure = await pending.catch((error: unknown) => error)
      expect(failure).toBeInstanceOf(WebError)
      expect((failure as WebError).code).toBe('WEB_ABORTED')
      expect(h.engine.list()[0]?.outcome).toBe('error')
    } finally {
      await stop(slow)
    }
  })

  it('times out a request whose target never answers', async () => {
    const h = await build({ requestTimeoutMs: 100 })
    const slow = createServer(() => { /* Never responds. */ })
    const port = await portOf(slow)
    try {
      const failure = await h.engine.fetchTarget(subject('sess-a'), `http://127.0.0.1:${String(port)}/slow`, new AbortController().signal)
        .catch((error: unknown) => error)
      expect(failure).toBeInstanceOf(WebError)
      expect((failure as WebError).code).toBe('WEB_FETCH_TIMEOUT')
    } finally {
      await stop(slow)
    }
  })

  it('closes the session listener on disposal so nothing keeps serving', async () => {
    const h = await build()
    const route = h.chain
    await h.engine.dispose()
    await expect(throughChain(route, h.target.url)).rejects.toThrow()
  })
})

/** Close one test server, dropping connections a stalled response left open. */
async function stop(server: Server): Promise<void> {
  server.closeAllConnections()
  await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
}

/** Resolve a server's loopback port after it starts listening. */
function portOf(server: Server): Promise<number> {
  return new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolve(address !== null && typeof address !== 'string' ? address.port : 0)
    })
  })
}

describe('isolation from the process route', () => {
  it('never replaces the global dispatcher or the Host environment', async () => {
    const dispatcher = getGlobalDispatcher()
    const proxyEnv = process.env.HTTP_PROXY
    const h = await build()
    try {
      await h.engine.fetchTarget(subject('sess-a'), h.target.url, new AbortController().signal)
      await h.engine.environment(subject('sess-a'), 'bash')
      expect(getGlobalDispatcher()).toBe(dispatcher)
      expect(process.env.HTTP_PROXY).toBe(proxyEnv)
    } finally {
      await h.engine.dispose()
    }
  })
})
