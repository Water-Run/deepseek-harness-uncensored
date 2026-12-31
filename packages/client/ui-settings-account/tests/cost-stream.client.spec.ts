import { expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { RemoteError, type RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { SpendChange, SpendCursor, SpendReport, SpendRequest, SpendSeries, SpendSnapshot } from '@deepseek-ai/dsh-spend-limit/types'
import { CostLedgerStore, type CostLedgerState } from '../src/client/cost-ledger.ts'
import { costStreamProvider, type CostStreamDeps, type CostStreamItem } from '../src/client/cost-stream.ts'

const main = SessionId('main')
const side = SessionId('side')
const gone = SessionId('gone')

const row = (seq: number): SpendRequest => ({
  seq, time: seq * 60_000, kind: 'answer', turn: 1, step: 1, provider: 'deepseek-official', model: 'flash',
  input: 100, cacheRead: 300, cacheWrite: 0, output: 50, searches: 0, firstTokenMs: 200, durationMs: 1_000,
  parts: { input: 1_000, cacheRead: 2_000, cacheWrite: 0, output: 3_000, search: 0 }, cost: 6_000,
})
const series = (sessionId: SessionId, requests: SpendRequest[]): SpendSeries =>
  ({ sessionId, billingId: main, origin: sessionId === main ? 'main' : 'side', requests })
const snapshot = (historyRevision: number): SpendSnapshot => ({
  historyRevision, preferences: { enabledPeriods: [], autoResume: false, limits: { '15m': 0, '1h': 0, '5h': 0, '1d': 0, '7d': 0, '30d': 0 } },
  paused: false, windows: [], pending: 0, waiting: 0, pausedSessions: [], nextExpiry: null, updatedAt: 0,
})

/** A Host change stream the test drives frame by frame. */
class Frames implements AsyncIterable<CostStreamItem> {
  private readonly pending: CostStreamItem[] = []
  private waiting: ((frame: IteratorResult<CostStreamItem>) => void) | undefined
  private closed = false
  readonly waitingForFrame = Promise.withResolvers<undefined>()
  readonly dispose = vi.fn(async () => { this.close() })

  /**
   * @param value - Frame the Host would deliver next.
   * @param generation - Connection generation that delivers it.
   */
  push(value: SpendChange, generation = 1): void {
    const item: CostStreamItem = { generation, value, accept: () => {} }
    const waiting = this.waiting
    if (waiting === undefined) {
      this.pending.push(item)
      return
    }
    this.waiting = undefined
    waiting({ value: item, done: false })
  }

  /** End the stream as the Host does when its service stops. */
  close(): void {
    this.closed = true
    const waiting = this.waiting
    if (waiting === undefined) return
    this.waiting = undefined
    waiting({ value: undefined, done: true })
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<CostStreamItem> {
    for (;;) {
      const item = this.pending.shift()
      if (item !== undefined) {
        yield item
        continue
      }
      if (this.closed) return
      this.waitingForFrame.resolve(undefined)
      const next = await new Promise<IteratorResult<CostStreamItem>>((resolve) => { this.waiting = resolve })
      if (next.done === true) return
      yield next.value
    }
  }
}

/**
 * @param deps - Host reads and diagnostics.
 * @param signal - Stream cancellation.
 * @returns The provider's frames.
 */
function open(deps: CostStreamDeps, signal = new AbortController().signal): AsyncIterator<RemoteResult<CostLedgerState>> {
  return costStreamProvider(new CostLedgerStore(), deps).open('dsh-resource://cost-stream/main', { signal })[Symbol.asyncIterator]()
}

/**
 * @param frames - Provider frames.
 * @returns The next frame, failing the test when the stream ended.
 */
async function nextFrame(frames: AsyncIterator<RemoteResult<CostLedgerState>>): Promise<RemoteResult<CostLedgerState>> {
  const frame = await frames.next()
  if (frame.done === true) throw new Error('the cost stream ended')
  return frame.value
}

/**
 * @param frame - One provider frame.
 * @returns The frame's value, failing the test on a failure frame.
 */
function value(frame: RemoteResult<CostLedgerState>): CostLedgerState {
  if (!frame.ok) throw frame.error
  return frame.value
}

const pages: SpendReport[] = [
  { series: [series(main, [row(1)])], next: { sessionId: main, offset: 1 }, unavailable: [gone] },
  { series: [series(side, [row(1)])], next: null, unavailable: [] },
]

it('reads every page, then refreshes only the conversations a frame names', async () => {
  const frames = new Frames()
  const page = vi.fn(async (cursor?: SpendCursor): Promise<RemoteResult<SpendReport>> =>
    ({ ok: true, value: pages[cursor === undefined ? 0 : 1]! }))
  const session = vi.fn(async (id: SessionId): Promise<RemoteResult<SpendSeries | null>> =>
    ({ ok: true, value: id === main ? series(main, [row(1), row(2)]) : null }))
  frames.push({ revision: 1, sessions: [], snapshot: snapshot(1) })
  const stream = open({ page, session, stream: () => frames, warn: () => {} })

  const first = value(await nextFrame(stream))
  expect(first).toMatchObject({ revision: 1, historyRevision: 1, bills: new Map([[main, [gone]]]) })
  expect(first.sessions.size).toBe(2)
  expect(page).toHaveBeenCalledTimes(2)
  expect(session).not.toHaveBeenCalled()

  frames.push({ revision: 2, sessions: [main], snapshot: snapshot(2) })
  const second = value(await nextFrame(stream))
  expect(second.revision).toBe(2)
  expect(second.sessions.get(main)).toHaveLength(2)
  expect(second.sessions.get(side)).toHaveLength(1)
  expect(session).toHaveBeenCalledTimes(1)
  expect(page).toHaveBeenCalledTimes(2)

  frames.push({ revision: 3, sessions: [side], snapshot: snapshot(3) })
  const third = value(await nextFrame(stream))
  expect(third.sessions.has(side)).toBe(false)
  expect(session).toHaveBeenCalledTimes(2)

  frames.close()
  expect((await stream.next()).done).toBe(true)
})

it('reports paging progress for its own bill and stops reading conversations billed elsewhere', async () => {
  const frames = new Frames()
  const ledger = new CostLedgerStore()
  const received: (number | undefined)[] = []
  ledger.subscribe(() => { received.push(ledger.getSnapshot().reading.get(main)) })
  const page = vi.fn<CostStreamDeps['page']>(async cursor => ({ ok: true, value: pages[cursor === undefined ? 0 : 1]! }))
  const other = SessionId('other')
  const session = vi.fn<CostStreamDeps['session']>(async id =>
    ({ ok: true, value: id === other ? { ...series(other, [row(9)]), billingId: other } : series(id, [row(1), row(2)]) }))
  frames.push({ revision: 1, sessions: [], snapshot: snapshot(1) })
  const provider = costStreamProvider(ledger, { page, session, stream: () => frames, warn: () => {} })
  const stream = provider.open('dsh-resource://cost-stream/main?t=1', { signal: new AbortController().signal })[Symbol.asyncIterator]()
  const first = value(await nextFrame(stream))
  expect(received).toEqual([1, undefined])
  expect(page.mock.calls.map(([, bill]) => bill)).toEqual([main, main])

  frames.push({ revision: 2, sessions: [other], snapshot: snapshot(2) })
  const second = value(await nextFrame(stream))
  expect(second.revision).toBe(2)
  expect(second.sessions).toBe(first.sessions)
  frames.push({ revision: 3, sessions: [other, main], snapshot: snapshot(3) })
  expect(value(await nextFrame(stream)).sessions.get(main)).toHaveLength(2)
  expect(session.mock.calls.map(([id]) => id)).toEqual([other, main])
  frames.close()
  expect((await stream.next()).done).toBe(true)
})

it('reads the whole history again when a durable change names no conversation', async () => {
  const frames = new Frames()
  const page = vi.fn(async (cursor?: SpendCursor): Promise<RemoteResult<SpendReport>> =>
    ({ ok: true, value: pages[cursor === undefined ? 0 : 1]! }))
  const session = vi.fn(async (): Promise<RemoteResult<SpendSeries | null>> => ({ ok: true, value: null }))
  frames.push({ revision: 1, sessions: [], snapshot: snapshot(1) })
  const stream = open({ page, session, stream: () => frames, warn: () => {} })
  value(await nextFrame(stream))
  expect(page).toHaveBeenCalledTimes(2)

  frames.push({ revision: 2, sessions: [], snapshot: snapshot(2) })
  const resynced = value(await nextFrame(stream))
  expect(resynced.revision).toBe(2)
  expect(page).toHaveBeenCalledTimes(4)
  expect(session).not.toHaveBeenCalled()
})

it('recovers a missed conversation across a reconnect even if the ledger revision did not change', async () => {
  const frames = new Frames()
  const session = vi.fn<CostStreamDeps['session']>()
  const page = vi.fn<CostStreamDeps['page']>()
    .mockResolvedValueOnce({ ok: true, value: { ...pages[0]!, next: null } })
    .mockResolvedValueOnce({ ok: false, error: new RemoteError('gateway/internal', 'Offline', {}) })
    .mockResolvedValueOnce({ ok: true, value: {
      series: [series(main, [row(1), row(2)]), series(side, [row(1)])], unavailable: [], next: null,
    } })
  frames.push({ revision: 1, sessions: [], snapshot: snapshot(1) })
  const stream = open({ page, session, stream: () => frames, warn: () => {} })
  value(await nextFrame(stream))
  frames.push({ revision: 1, sessions: [main], snapshot: snapshot(1) }, 2)
  expect((await nextFrame(stream)).ok).toBe(false)
  frames.push({ revision: 2, sessions: [], snapshot: snapshot(1) }, 2)
  const refreshed = value(await nextFrame(stream))
  expect(refreshed.sessions.get(main)?.map(row => row.seq)).toEqual([1, 2])
  expect(refreshed.sessions.get(side)).toHaveLength(1)
  expect(page).toHaveBeenCalledTimes(3)
  expect(session).not.toHaveBeenCalled()
  frames.close()
  expect((await stream.next()).done).toBe(true)
})

it('reports a failure frame when the history cannot be read', async () => {
  const frames = new Frames()
  const failure = new RemoteError('gateway/internal', 'Cost history unavailable.', {})
  const page = vi.fn(async (): Promise<RemoteResult<SpendReport>> => ({ ok: false, error: failure }))
  const session = vi.fn(async (): Promise<RemoteResult<SpendSeries | null>> => ({ ok: true, value: null }))
  frames.push({ revision: 1, sessions: [], snapshot: snapshot(1) })
  const stream = open({ page, session, stream: () => frames, warn: () => {} })

  const frame = await nextFrame(stream)
  expect(frame.ok).toBe(false)
  expect(page).toHaveBeenCalledTimes(1)
  expect((await stream.next()).done).toBe(true)
})

it('retries a failed conversation along with later changes before reporting recovery', async () => {
  const frames = new Frames()
  const page = vi.fn(async (cursor?: SpendCursor): Promise<RemoteResult<SpendReport>> =>
    ({ ok: true, value: pages[cursor === undefined ? 0 : 1]! }))
  const session = vi.fn<CostStreamDeps['session']>(async id => ({ ok: true, value: series(id, [row(1), row(2)]) }))
    .mockResolvedValueOnce({ ok: false, error: new RemoteError('gateway/internal', 'Session cost is unavailable.', {}) })
  frames.push({ revision: 1, sessions: [], snapshot: snapshot(1) })
  const stream = open({ page, session, stream: () => frames, warn: () => {} })
  const first = value(await nextFrame(stream))

  frames.push({ revision: 2, sessions: [side], snapshot: snapshot(2) })
  const failed = await nextFrame(stream)
  expect(failed.ok).toBe(false)

  frames.push({ revision: 3, sessions: [main], snapshot: snapshot(3) })
  const recovered = value(await nextFrame(stream))
  expect(recovered.revision).toBe(3)
  expect(recovered.sessions.get(main)).toHaveLength(2)
  expect(first.sessions.get(side)).toHaveLength(1)
  expect(recovered.sessions.get(side)).toHaveLength(2)
  expect(page).toHaveBeenCalledTimes(2)
  expect(session).toHaveBeenCalledTimes(3)
  frames.close()
  expect((await stream.next()).done).toBe(true)
})

it('publishes all changed conversations and their totals in one update after a partial failure', async () => {
  const frames = new Frames()
  const ledger = new CostLedgerStore()
  const page = vi.fn<CostStreamDeps['page']>(async () => ({
    ok: true, value: { series: [series(main, [row(1)])], unavailable: [side], next: null },
  }))
  const session = vi.fn<CostStreamDeps['session']>(async id => ({ ok: true, value: series(id, [row(1), row(2)]) }))
    .mockResolvedValueOnce({ ok: true, value: series(main, [row(1), row(2)]) })
    .mockResolvedValueOnce({ ok: false, error: new RemoteError('gateway/internal', 'Offline', {}) })
  const history: CostLedgerState[] = []
  const stop = ledger.subscribe(() => history.push(ledger.getSnapshot()))
  const provider = costStreamProvider(ledger, { page, session, stream: () => frames, warn: () => {} })
  const stream = provider.open('dsh-resource://cost-stream/main', { signal: new AbortController().signal })[Symbol.asyncIterator]()
  frames.push({ revision: 1, sessions: [], snapshot: snapshot(1) })
  const first = value(await nextFrame(stream))
  frames.push({ revision: 2, sessions: [main, side], snapshot: snapshot(2) })
  expect((await nextFrame(stream)).ok).toBe(false)
  expect(ledger.getSnapshot()).toBe(first)
  frames.push({ revision: 3, sessions: [side, main], snapshot: snapshot(3) })
  const last = value(await nextFrame(stream))
  expect(history).toEqual([first, last])
  expect(last).toMatchObject({ revision: 3, historyRevision: 3, bills: new Map([[main, []]]) })
  expect(ledger.rows()).toHaveLength(4)
  expect(session).toHaveBeenCalledTimes(4)
  expect(page).toHaveBeenCalledTimes(1)
  stop()
  await stream.return?.()
})

it('does not open a watch for an already released address', async () => {
  const stream = vi.fn(() => new Frames())
  const result = open({ stream, page: vi.fn(), session: vi.fn(), warn: vi.fn() }, AbortSignal.abort())
  expect((await result.next()).done).toBe(true)
  expect(stream).not.toHaveBeenCalled()
})

it('reports an empty opening as unavailable and releases the watch', async () => {
  const frames = new Frames()
  frames.close()
  const page = vi.fn<CostStreamDeps['page']>()
  const stream = open({ stream: () => frames, page, session: vi.fn(), warn: vi.fn() })
  expect(await nextFrame(stream)).toMatchObject({ ok: false, error: { code: 'gateway/internal' } })
  expect(page).not.toHaveBeenCalled()
  expect((await stream.next()).done).toBe(true)
  expect(frames.dispose).toHaveBeenCalledOnce()
})

it.each(['initial history', 'reconnect', 'conversation', 'cancelled read'])('drops data after release during %s', async (stage) => {
  const frames = new Frames()
  const controller = new AbortController()
  const warn = vi.fn()
  const page = vi.fn<CostStreamDeps['page']>(async () => {
    if (stage === 'initial history' || stage === 'cancelled read') controller.abort()
    if (stage === 'cancelled read') throw new Error('cancelled')
    return { ok: true, value: { ...pages[0]!, next: null } }
  })
  const session = vi.fn<CostStreamDeps['session']>(async () => {
    controller.abort()
    return { ok: true, value: null }
  })
  frames.push({ revision: 1, sessions: [], snapshot: snapshot(1) })
  const stream = open({ stream: () => frames, page, session, warn }, controller.signal)
  if (stage === 'reconnect' || stage === 'conversation') {
    value(await nextFrame(stream))
    page.mockImplementationOnce(async () => {
      controller.abort()
      return { ok: true, value: pages[0]! }
    })
    frames.push({ revision: 2, sessions: [main], snapshot: snapshot(2) }, stage === 'reconnect' ? 2 : 1)
  }
  expect((await stream.next()).done).toBe(true)
  expect(warn).not.toHaveBeenCalled()
  expect(frames.dispose).toHaveBeenCalledOnce()
  expect(page).toHaveBeenCalledTimes(stage === 'reconnect' ? 2 : 1)
})

it.each([new Error('read interrupted'), new RemoteError('gateway/internal', 'Offline', {})])(
  'reports a thrown history read and preserves a remote failure', async (failure) => {
    const frames = new Frames()
    frames.push({ revision: 1, sessions: [], snapshot: snapshot(1) })
    const warn = vi.fn()
    const page = vi.fn<CostStreamDeps['page']>().mockRejectedValueOnce(failure)
    const stream = open({ stream: () => frames, page, session: vi.fn(), warn })
    const result = await nextFrame(stream)
    expect(result).toMatchObject({ ok: false, error: { code: 'gateway/internal' } })
    if (!result.ok && failure instanceof RemoteError) expect(result.error).toBe(failure)
    expect(warn).toHaveBeenCalledWith('account: the cost stream failed', failure)
    expect((await stream.next()).done).toBe(true)
    expect(frames.dispose).toHaveBeenCalledOnce()
  },
)

it.each(['baseline', 'later frame'])('releases the Host watch while waiting for a %s', async (phase) => {
  const frames = new Frames()
  const controller = new AbortController()
  const page = vi.fn(async (cursor?: SpendCursor): Promise<RemoteResult<SpendReport>> =>
    ({ ok: true, value: pages[cursor === undefined ? 0 : 1]! }))
  const session = vi.fn(async (): Promise<RemoteResult<SpendSeries | null>> => ({ ok: true, value: null }))
  const stream = open({ page, session, stream: () => frames, warn: () => {} }, controller.signal)
  if (phase === 'later frame') {
    frames.push({ revision: 1, sessions: [], snapshot: snapshot(1) })
    value(await nextFrame(stream))
  }
  const pending = stream.next()
  await frames.waitingForFrame.promise
  controller.abort()
  expect(frames.dispose).toHaveBeenCalledTimes(1)
  expect((await pending).done).toBe(true)
  expect(frames.dispose).toHaveBeenCalledTimes(1)
})
