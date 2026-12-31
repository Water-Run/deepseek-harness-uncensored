// @vitest-environment jsdom
/** Owner-only cost history resources and conversation Costs view registration in the real client composition. */
import { afterEach, beforeEach, expect, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { ok, openStream } from '@deepseek-ai/dsh-remote-mock'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { createClientTest, webApp } from '@deepseek-ai/dsh-client-test-runtime/src/assembly/index.ts'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendReport, SpendSnapshot, SpendWindowPoint } from '@deepseek-ai/dsh-spend-limit/types'
import type { CostInjected } from '../src/client/Costs.tsx'
import { registerCosts } from '../src/client/register-costs.ts'
import { SpendingController } from '../src/client/spending-controller.ts'
import type { registerBalance } from '../src/client/balance.ts'

const it = createClientTest({ roster: webApp })
const withoutCostAccess = createClientTest({ roster: webApp }, { access: action => action !== 'spending/costPage' })

type ResourceSourceLike = {
  getSnapshot(): { status: string; value?: unknown; failure?: unknown }
  subscribe(listener: () => void): () => void
}

function readResource(
  resources: { source(address: string): ResourceSourceLike },
  address: string,
): { snapshot: () => { status: string; value?: unknown; failure?: unknown }; stop: () => void } {
  const source = resources.source(address)
  const stop = source.subscribe(() => {})
  return { snapshot: () => source.getSnapshot(), stop }
}

beforeEach(() => {
  vi.stubEnv('DSH_CLIENT_VERSION', '0.0.0-test')
})
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

withoutCostAccess('registers no conversation Costs tab when spending/costPage access is absent', async ({ start }) => {
  const c = await start()
  expect(c.ctx.slots.entries('conversation.view').some(entry => entry.options.id === 'costs')).toBe(false)
}, 60_000)

it('registers conversation.view costs only (no account costs overlay) and wires cost-history, window-history, stream, and actions', async ({ mock, start, remote }) => {
  mock.load({
    unary: { 'settings/mutate': ok({ revision: 1 }) },
    stream: { 'spending/watch': openStream() },
  })
  const c = await start()
  expect(c.ctx.slots.entries('shell.overlay').some(entry => entry.options.id === 'account-costs')).toBe(false)
  const entry = c.ctx.slots.entries('conversation.view').find(item => item.options.id === 'costs')!
  expect(entry).toBeDefined()
  const label = entry.options.label
  expect(typeof label === 'function' ? label() : label).toBeTruthy()

  const s1 = SessionId('s1')
  const s2 = SessionId('s2')
  const req = {
    seq: 1, time: 1_000, turn: 1, step: 1, kind: 'answer' as const,
    provider: 'deepseek-official', model: 'deepseek-flash',
    input: 10, output: 5, cacheRead: 0, cacheWrite: 0,
    firstTokenMs: 10, durationMs: 50, searches: 0, cost: 100,
    parts: { input: 50, output: 50, cacheRead: 0, cacheWrite: 0, search: 0 },
  }

  // cost-history paginated read
  remote.spending.costPage
    .mockResolvedValueOnce(ok<SpendReport>({
      series: [{ sessionId: s1, billingId: s1, requests: [req] }],
      unavailable: [s2],
      next: { sessionId: s2, offset: 0 },
    }))
    .mockResolvedValueOnce(ok<SpendReport>({ series: [], unavailable: [], next: null }))
  const h1 = readResource(c.ctx.resources, 'dsh-resource://cost-history/s1?case=paged')
  await vi.waitFor(() => { expect(h1.snapshot().status).toBe('live') })
  expect(h1.snapshot().value).toEqual({ series: [{ sessionId: s1, billingId: s1, requests: [req] }], unavailable: [s2] })
  expect(remote.spending.costPage.mock.calls.slice(-2)).toEqual([[undefined, s1], [{ sessionId: s2, offset: 0 }, s1]])
  h1.stop()

  // cost-history failure result, RemoteError throw, generic throw, and mid-read abort
  const failErr = new RemoteError('spending/owner-required', 'denied', { action: 'spending/costPage' })
  remote.spending.costPage.mockResolvedValueOnce({ ok: false, error: failErr })
  const h2 = readResource(c.ctx.resources, 'dsh-resource://cost-history/s1?case=fail')
  await vi.waitFor(() => { expect(h2.snapshot().status).toBe('failed') })
  h2.stop()

  // window-history success through the live assembly
  const pts: SpendWindowPoint[] = [{ time: 1_000, total: 500 }]
  remote.spending.windowHistory.mockResolvedValueOnce(ok(pts))
  const w1 = readResource(c.ctx.resources, 'dsh-resource://window-history/1d?from=100')
  await vi.waitFor(() => { expect(w1.snapshot().status).toBe('live') })
  w1.stop()

  // Exercise direct rejection / abort catch paths of cost-history & window-history in an isolated Context
  const local = new Context()
  let costReject: (() => Promise<never>) | undefined
  let whReject: (() => Promise<never>) | undefined
  type LocalProvider = { protocol: string; open(address: string, ctx: { signal: AbortSignal }): AsyncGenerator }
  const localProviders = new Map<string, LocalProvider>()
  local.reflect.provide('locale', c.ctx.locale)
  local.reflect.provide('remoteAccess', c.ctx.remoteAccess)
  local.reflect.provide('configForms', c.ctx.configForms)
  const localSlots = Object.create(c.ctx.slots) as typeof c.ctx.slots
  localSlots.inject = () => () => {}
  local.reflect.provide('slots', localSlots)
  local.reflect.provide('resources', {
    ...c.ctx.resources,
    register: (provider: LocalProvider) => {
      localProviders.set(provider.protocol, provider)
      return () => { localProviders.delete(provider.protocol) }
    },
  })
  type CapturedStreamOpts = { ended: () => Error; carrierFailed?: (error: unknown) => void }
  let capturedStreamOpts: CapturedStreamOpts | undefined
  local.reflect.provide('remote', {
    ...c.ctx.remote,
    $stream: (opts: CapturedStreamOpts) => {
      capturedStreamOpts = opts
      return {
        async *[Symbol.asyncIterator]() {},
        dispose: async () => {},
      }
    },
    spending: {
      ...c.ctx.remote.spending,
      costPage: () => costReject!(),
      windowHistory: () => whReject!(),
    },
  })
  const emptySnapshot: SpendSnapshot = {
    preferences: { enabledPeriods: [], autoResume: false, limits: { '15m': 0, '1h': 0, '5h': 0, '1d': 0, '7d': 0, '30d': 0 } },
    windows: [], paused: false, pending: 0, waiting: 0, pausedSessions: [], nextExpiry: null, updatedAt: 0, live: [],
  }
  const localController = new SpendingController(async () => emptySnapshot)
  const localBalance: ReturnType<typeof registerBalance> = {
    history: createSnapshotStore(undefined),
    inspectHistory: () => () => {},
  }
  registerCosts(local, localController, localBalance)
  try {
    const ch = localProviders.get('cost-history')!
    const wh = localProviders.get('window-history')!
    const drain = async (gen: AsyncGenerator) => {
      const frames: unknown[] = []
      for await (const frame of gen) frames.push(frame)
      return frames
    }
    costReject = () => Promise.reject(failErr)
    expect(await drain(ch.open('dsh-resource://cost-history/s1', { signal: new AbortController().signal })))
      .toEqual([{ ok: false, error: failErr }])
    costReject = () => Promise.reject(new Error('boom'))
    expect(await drain(ch.open('dsh-resource://cost-history/s1', { signal: new AbortController().signal }))).toHaveLength(1)
    const chAc = new AbortController()
    costReject = () => { chAc.abort(); return Promise.reject(new Error('late')) }
    expect(await drain(ch.open('dsh-resource://cost-history/s1', { signal: chAc.signal }))).toEqual([])
    const chOkAc = new AbortController()
    costReject = () => { chOkAc.abort(); return Promise.resolve(ok<SpendReport>({ series: [], unavailable: [], next: null }) as never) }
    expect(await drain(ch.open('dsh-resource://cost-history/s1', { signal: chOkAc.signal }))).toEqual([])

    whReject = () => Promise.reject(failErr)
    expect(await drain(wh.open('dsh-resource://window-history/1d?from=100', { signal: new AbortController().signal })))
      .toEqual([{ ok: false, error: failErr }])
    whReject = () => Promise.reject(new Error('boom'))
    expect(await drain(wh.open('dsh-resource://window-history/1d?from=100', { signal: new AbortController().signal }))).toHaveLength(1)
    const whAc = new AbortController()
    whReject = () => { whAc.abort(); return Promise.reject(new Error('late')) }
    expect(await drain(wh.open('dsh-resource://window-history/1d?from=100', { signal: whAc.signal }))).toEqual([])
    const whOkAc = new AbortController()
    whReject = () => { whOkAc.abort(); return Promise.resolve(ok(pts) as never) }
    expect(await drain(wh.open('dsh-resource://window-history/1d?from=100', { signal: whOkAc.signal }))).toEqual([])

    const cs = localProviders.get('cost-stream')!
    const csAc = new AbortController()
    const csIter = cs.open('dsh-resource://cost-stream/s1', { signal: csAc.signal })
    await csIter.next()
    expect(capturedStreamOpts?.ended()).toBeInstanceOf(Error)
    const localWarn = vi.spyOn(local.logger, 'warn').mockImplementation(() => {})
    capturedStreamOpts?.carrierFailed?.(new Error('lost'))
    expect(localWarn).toHaveBeenCalledOnce()
    localWarn.mockRestore()
    csAc.abort()
  } finally {
    await localController.dispose()
    await local.fiber.dispose()
  }

  // cost-stream opens and handles carrier warnings
  remote.spending.costPage.mockResolvedValueOnce(ok<SpendReport>({ series: [], unavailable: [], next: null }))
  remote.spending.sessionCost.mockResolvedValueOnce(ok(null))
  const warnSpy = vi.spyOn(c.ctx.logger, 'warn').mockImplementation(() => {})
  const st = readResource(c.ctx.resources, 'dsh-resource://cost-stream/s1')
  await c.mock.streams.opened('spending/watch', 1)
  const emptySnap = {
    enabled: false, autoResume: false, paused: false, pausedReason: null,
    waiting: 0, resumingAt: null, windows: [], live: [],
  }
  c.mock.streams.push('spending/watch', { revision: 1, sessions: [], snapshot: emptySnap })
  await vi.waitFor(() => { expect(st.snapshot().status).toBe('live') })
  c.mock.streams.push('spending/watch', { revision: 2, sessions: [s1], snapshot: emptySnap })
  await vi.waitFor(() => { expect(remote.spending.sessionCost).toHaveBeenCalledWith(s1) })
  c.mock.streams.fail('spending/watch', new Error('carrier'))
  await vi.waitFor(() => { expect(warnSpy).toHaveBeenCalled() })
  c.mock.streams.end('spending/watch')
  st.stop()
  warnSpy.mockRestore()

  // injected actions: layoutWrites, ledger, showSession, saveCsv
  const rawInjected: object = entry.inject!()
  const injected = rawInjected as CostInjected
  injected.feedLedger(s1, [{ sessionId: s1, billingId: s1, requests: [req] }], [])
  expect(injected.ledgerRows()).toHaveLength(1)
  expect(injected.ledgerIndex({ from: 0, to: 5_000 }).totals().requests).toBe(1)
  await injected.layoutWrites.preset('overview')
  await injected.layoutWrites.widgets([])
  await injected.layoutWrites.range({ tier: 'all', start: 0, end: 100 })
  injected.layoutWrites.discard()

  const workspace = c.ctx.get('uiWorkspace')
  if (workspace) {
    const openSpy = vi.spyOn(workspace, 'openSession').mockImplementation(() => {})
    injected.showSession(s1)
    expect(openSpy).toHaveBeenCalledWith(s1)
  }

  const actions = c.ctx.get('fileActions')
  if (actions) {
    const saveSpy = vi.spyOn(actions, 'save').mockImplementation(async (source) => {
      const blob = await source.read!(new AbortController().signal)
      expect(blob).toBeInstanceOf(Blob)
      return { status: 'requested' }
    })
    await injected.saveCsv([...injected.ledgerRows()])
    expect(saveSpy).toHaveBeenCalledOnce()
  }

  // Absent optional services branches
  const getSpy = vi.spyOn(c.ctx, 'get').mockReturnValue(undefined)
  injected.showSession(s1)
  await expect(injected.saveCsv([])).rejects.toThrow('File download unavailable')
  getSpy.mockRestore()
}, 60_000)
