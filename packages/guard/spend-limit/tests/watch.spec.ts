import { expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SessionProjections from '@deepseek-ai/dsh-session-projection'
import SessionQueryEngine from '@deepseek-ai/dsh-session-query'
import LlmRuntime, { LlmAdapter, reportUsageProgress, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { publishMemorySession } from '@deepseek-ai/dsh-agent-loop-testkit'
import { SessionId, SessionSeq } from '@deepseek-ai/dsh-session'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import * as spending from '../src/index.ts'
import { DEFAULT_PREFERENCES } from '../src/ledger.ts'
import { DEFAULT_RATES } from '../src/pricing.ts'
import type { SpendChange } from '../src/types.ts'

class BillingSessionQuery extends SessionQueryEngine {
  override searchSessions(): never { throw new Error('Search is not used for billing') }
  override searchEvents(): never { throw new Error('Search is not used for billing') }
}

const header = (seq: number): SessionEvent<'request/header'> => ({
  seq: SessionSeq(seq), time: seq * 1000, type: 'request/header',
  data: { reason: 'initial', header: { config: { provider: 'deepseek-official', model: 'deepseek-flash' } } },
})
const attempt = (seq: number, step = 1): SessionEvent<'assistant/attempt'> => ({
  seq: SessionSeq(seq), time: seq * 1000, type: 'assistant/attempt',
  data: { turn: 1, step, stream: [{ type: 'chunk', time: 0, chunk: { type: 'usage', usage: { inputTokens: 100, outputTokens: 20 } } }] },
})

/** Read one frame, failing the test when the stream ended. */
async function nextFrame(stream: AsyncIterator<SpendChange>): Promise<SpendChange> {
  const frame = await stream.next()
  if (frame.done === true) throw new Error('the change stream ended')
  return frame.value
}

async function setup(): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjections)
  await ctx.plugin(BillingSessionQuery)
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(spending, { path: ':memory:', pollMs: 1000, rates: DEFAULT_RATES })
  return ctx
}

it('reads one conversation for an incremental refresh and reports a missing one', async () => {
  const ctx = await setup()
  try {
    const session = publishMemorySession(ctx)
    session.append('request/header', header(0).data)
    session.append('assistant/attempt', attempt(1).data)
    const series = await ctx.spendLimit.sessionCost(session.id)
    expect(series).toMatchObject({ sessionId: session.id, billingId: session.id, origin: 'main' })
    expect(series?.requests).toMatchObject([{ kind: 'answer', cost: 360 }])
    expect(await ctx.spendLimit.sessionCost(SessionId('missing-conversation'))).toBeNull()
  } finally { await ctx.fiber.dispose() }
})

it('streams the current state, then one frame per coalesced change', async () => {
  const ctx = await setup()
  try {
    const session = publishMemorySession(ctx)
    session.append('request/header', header(0).data)
    const stream = ctx.spendLimit.watch(new AbortController().signal)[Symbol.asyncIterator]()
    expect(await nextFrame(stream)).toMatchObject({ revision: 1, sessions: [] })
    await ctx.spendLimit.configure({ ...DEFAULT_PREFERENCES, enabledPeriods: ['1d'] })
    const configured = await nextFrame(stream)
    expect(configured.revision).toBeGreaterThan(1)
    expect(configured.sessions).toEqual([])
    session.append('assistant/attempt', attempt(1).data)
    const marked = await nextFrame(stream)
    expect(marked.sessions).toEqual([session.id])
    await ctx.spendLimit.forgetSession(session.id)
    const forgotten = await nextFrame(stream)
    expect(forgotten.sessions).toEqual([session.id])
    expect(forgotten.revision).toBeGreaterThan(marked.revision)
    await stream.return?.(undefined)
  } finally { await ctx.fiber.dispose() }
})

it('streams in-flight live usage while spend limits are disabled', async () => {
  const ctx = await setup()
  vi.useFakeTimers()
  const release = Promise.withResolvers<undefined>()
  class LiveAdapter extends LlmAdapter {
    override async *stream(request: GenerateOptions): AsyncGenerator<StreamChunk> {
      yield { type: 'text-delta', index: 0, text: 'hello' }
      vi.advanceTimersByTime(200)
      reportUsageProgress(request, { inputTokens: 100, outputTokens: 40 })
      await release.promise
      yield { type: 'usage', usage: { inputTokens: 100, outputTokens: 40 } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  ctx.llm.registerAdapter(['deepseek-official'], new LiveAdapter())
  try {
    const session = publishMemorySession(ctx)
    const watch = ctx.spendLimit.watch(new AbortController().signal)[Symbol.asyncIterator]()
    const opening = await nextFrame(watch)
    expect(opening.snapshot.preferences.enabledPeriods).toEqual([])
    expect(opening.snapshot.live).toBeUndefined()

    const active = ctx.llm.stream({
      provider: 'deepseek-official', model: 'deepseek-flash', sessionId: session.id,
      messages: [], maxTokens: 256,
    })[Symbol.asyncIterator]()
    expect((await active.next()).value).toEqual({ type: 'text-delta', index: 0, text: 'hello' })
    const started = await nextFrame(watch)
    expect(started.snapshot.live).toBeUndefined()

    const secondChunk = active.next()
    await vi.advanceTimersByTimeAsync(1000)
    const inFlight = await nextFrame(watch)
    expect(inFlight.snapshot.live).toEqual([expect.objectContaining({ sessionId: session.id })])

    release.resolve(undefined)
    while (!(await secondChunk).done && !(await active.next()).done) {
      // Drain remaining chunks so the observed reader detaches cleanly.
    }
    const settled = await nextFrame(watch)
    expect(settled.snapshot.live).toBeUndefined()
    await watch.return?.(undefined)
  } finally {
    release.resolve(undefined)
    vi.useRealTimers()
    await ctx.fiber.dispose()
  }
})
