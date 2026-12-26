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
  return costStreamProvider(new CostLedgerStore(), deps).open('dsh-resource://cost-stream/all', { signal })[Symbol.asyncIterator]()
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
  expect(first).toMatchObject({ revision: 1, historyRevision: 1, complete: true, unavailable: [gone] })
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

it('keeps the last view when one conversation cannot be read', async () => {
  const frames = new Frames()
  const page = vi.fn(async (cursor?: SpendCursor): Promise<RemoteResult<SpendReport>> =>
    ({ ok: true, value: pages[cursor === undefined ? 0 : 1]! }))
  const session = vi.fn(async (id: SessionId): Promise<RemoteResult<SpendSeries | null>> => id === side
    ? ({ ok: false, error: new RemoteError('gateway/internal', 'Session cost is unavailable.', {}) })
    : ({ ok: true, value: series(main, [row(1), row(2)]) }))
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
  expect(recovered.sessions.get(side)).toEqual(first.sessions.get(side))
})

it('stops when the address is released', async () => {
  const frames = new Frames()
  const controller = new AbortController()
  const page = vi.fn(async (cursor?: SpendCursor): Promise<RemoteResult<SpendReport>> =>
    ({ ok: true, value: pages[cursor === undefined ? 0 : 1]! }))
  const session = vi.fn(async (): Promise<RemoteResult<SpendSeries | null>> => ({ ok: true, value: null }))
  frames.push({ revision: 1, sessions: [], snapshot: snapshot(1) })
  const stream = open({ page, session, stream: () => frames, warn: () => {} }, controller.signal)
  value(await nextFrame(stream))

  controller.abort()
  frames.close()
  expect((await stream.next()).done).toBe(true)
})
