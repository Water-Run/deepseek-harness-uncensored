import { publishMemorySession, forkMemorySession } from '@deepseek-ai/dsh-agent-loop-testkit'
import { expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SessionStore from '@deepseek-ai/dsh-session-store'
import { SessionLogOffset, SessionSeq } from '@deepseek-ai/dsh-session'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { RetryId } from '@deepseek-ai/dsh-llm-retry'
import { sessionSpendUsage, spendFacts, spendRows } from '../src/session-usage.ts'
import SessionQueryEngine, { sideIdentity } from '@deepseek-ai/dsh-session-query'
import SessionProjections from '@deepseek-ai/dsh-session-projection'
import * as spending from '../src/index.ts'
import { DEFAULT_RATES } from '../src/pricing.ts'
import LlmRuntime, { createUserMessage, LlmAdapter, MessageId, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { MemoryExtractionId } from '@deepseek-ai/dsh-memory/types'

const header = (seq: number, model = 'deepseek-flash'): SessionEvent<'request/header'> => ({
  seq: SessionSeq(seq), time: seq * 1000, type: 'request/header',
  data: { reason: 'initial', header: { config: { provider: 'deepseek-official', model } } },
})
const attempt = (seq: number, step = 1, input = 100): SessionEvent<'assistant/attempt'> => ({
  seq: SessionSeq(seq), time: seq * 1000, type: 'assistant/attempt',
  data: { turn: 1, step, stream: [{ type: 'chunk', time: 0, chunk: { type: 'usage', usage: { inputTokens: input, outputTokens: 20 } } }] },
})

it('prices a prediction on its recorded route while another assistant settlement is pending', () => {
  const requestId = brandString<NonNullable<SessionEvent<'input/prediction'>['data']['requestId']>>('prediction-1')
  const common = { surface: 'side', revision: 1, draft: 'Page', instruction: 'Complete', context: 'Proof', suggestion: '', requestId } as const
  const request: SessionEvent<'input/prediction'> = { type: 'input/prediction', time: 2000, seq: SessionSeq(2),
    data: { ...common, phase: 'request', request: { provider: 'deepseek-official', model: 'deepseek-flash', maxTokens: 128,
      message: { id: MessageId('prediction-message'), role: 'user', content: [{ type: 'text', text: 'Complete Page' }],
        source: { kind: 'user' } } } } }
  const result: SessionEvent<'input/prediction'> = { type: 'input/prediction', time: 3000, seq: SessionSeq(3),
    data: { ...common, phase: 'result', outcome: 'completed', suggestion: ' margins.', usage: { inputTokens: 12, outputTokens: 4 } } }
  const otherId = brandString<typeof requestId>('prediction-2')
  const other = { ...request, seq: SessionSeq(3), data: { ...common, requestId: otherId, phase: 'request' as const } }
  const failed = { ...result, seq: SessionSeq(4), data: { ...common, requestId: otherId, phase: 'result' as const, outcome: 'cancelled' as const } }
  expect(sessionSpendUsage([request, other, failed, { ...result, seq: SessionSeq(5) }], DEFAULT_RATES, SessionLogOffset(0)))
    .toMatchObject({ total: .000056, requests: 2, unpricedRequests: 1 })
  const events = [header(0, 'unpriced-model'), attempt(1), request, result, attempt(4)]
  expect(sessionSpendUsage(events, DEFAULT_RATES, SessionLogOffset(0))).toEqual({
    total: .000056, requests: 2, unpricedRequests: 1,
    points: [{ time: 3000, total: .000056 }, { time: 4000, total: .000056 }],
  })
  expect(sessionSpendUsage(events, DEFAULT_RATES, SessionLogOffset(3))).toMatchObject({ total: 0, requests: 1, unpricedRequests: 1 })
  expect(sessionSpendUsage([request], DEFAULT_RATES, SessionLogOffset(0))).toMatchObject({ requests: 1, unpricedRequests: 1 })
  const { surface, phase, revision, draft, instruction, context, suggestion } = request.data
  const old = { surface, phase, revision, draft, instruction, context, suggestion }
  expect(sessionSpendUsage([{ ...request, data: old }, result], DEFAULT_RATES, SessionLogOffset(0)))
    .toMatchObject({ total: 0, requests: 1, unpricedRequests: 1 })
})

it('replaces a repeated usage settlement and counts a real retry separately', () => {
  const events: SessionEvent[] = [header(0), attempt(1), attempt(2),
    { seq: SessionSeq(3), time: 3000, type: 'llm/retry-started', data: { turn: 1, step: 1, retry: 1, retryId: RetryId('retry') } },
    attempt(4),
  ]
  const result = sessionSpendUsage(events, DEFAULT_RATES, SessionLogOffset(0))
  expect(result).toMatchObject({ total: 0.00072, requests: 2, unpricedRequests: 0 })
  expect(result.points).toEqual([{ time: 2000, total: 0.00036 }, { time: 4000, total: 0.00072 }])
})

it('excludes inherited work and reports unknown routes without inventing fees', () => {
  const events: SessionEvent[] = [header(0), attempt(1),
    { seq: SessionSeq(2), time: 2000, type: 'session/end-seed', data: { inherited: true } },
    header(3, 'unpriced-model'), attempt(4, 2), header(5), attempt(6, 3),
  ]
  expect(sessionSpendUsage(events, DEFAULT_RATES, SessionLogOffset(2))).toMatchObject({ total: 0.00036, requests: 2, unpricedRequests: 1 })
})

it('publishes the recorded billing revision in session summaries', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjections)
    await ctx.plugin(LlmRuntime)
    const session = publishMemorySession(ctx)
    const earlier = session.append('assistant/attempt', attempt(0).data)
    const plugin = await ctx.plugin(spending, { path: ':memory:', pollMs: 1000, rates: DEFAULT_RATES })
    const projection = ctx.sessionProjections
    const read = () => projection.snapshot(session).values.sessionSpendRevision
    expect(read()).toBe(earlier.seq)
    const requestId = brandString<MemoryExtractionId>('extract-for-fees')
    const request = session.append('memory/extraction', {
      requestId, phase: 'request', turn: 1, throughSeq: 0, scope: { global: false, mode: 'writing' },
      provider: 'deepseek-official', model: 'deepseek-flash', maxTokens: 100,
      message: createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Remember the format.' }] }),
    })
    expect(read()).toBe(request.seq)
    const receipt = session.append('memory/extraction', {
      requestId, phase: 'result', turn: 1, throughSeq: 0, outcome: 'completed', saved: [],
      usage: { inputTokens: 20, outputTokens: 10 },
    })
    session.append('request/header', header(0).data)
    expect(read()).toBe(receipt.seq)
    expect(projection.viewCheckpoint(projection.checkpoint(session)).sessionSpendRevision).toBe(receipt.seq)
    expect(projection.snapshot(session, projection.summaryKeys()).values).toHaveProperty('sessionSpendRevision', receipt.seq)
    await plugin.dispose()
    expect(read()).toBeUndefined()
  } finally { await ctx.fiber.dispose() }
})

it('charges only the grandchild after two real forks and keeps the inherited route', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(SessionStore)
    const root = publishMemorySession(ctx)
    root.append('request/header', header(0).data)
    root.append('assistant/attempt', attempt(1).data)
    const parent = forkMemorySession(ctx, root)
    parent.append('assistant/attempt', attempt(0, 2).data)
    const child = forkMemorySession(ctx, parent)
    child.append('assistant/attempt', attempt(0, 3).data)
    const usage = sessionSpendUsage(child.snapshotEvents(), DEFAULT_RATES, child.inheritedEventCount)
    expect(usage).toMatchObject({ total: 0.00036, requests: 1, unpricedRequests: 0 })
    expect(usage.points).toHaveLength(1)
  } finally { await ctx.fiber.dispose() }
})

class BillingSessionQuery extends SessionQueryEngine {
  override searchSessions(): never { throw new Error('Search is not used for billing') }
  override searchEvents(): never { throw new Error('Search is not used for billing') }
}

it('bills side generations and quick questions to their parent and preserves the separate cost of a normal fork', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjections)
    await ctx.plugin(BillingSessionQuery)
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(spending, { path: ':memory:', pollMs: 1000, rates: DEFAULT_RATES })
    const root = publishMemorySession(ctx)
    root.append('request/header', header(0).data)
    root.append('assistant/attempt', attempt(1).data)

    const seed = root.snapshotEvents()
    const side = publishMemorySession(ctx, sideIdentity(root.id), {
      seed, inheritedEventCount: SessionLogOffset(seed.length), meta: { isSeeded: true, parentSession: root.id },
    })
    side.append('assistant/attempt', attempt(1).data)
    const cleared = publishMemorySession(ctx, sideIdentity(root.id, 1), { meta: { parentSession: root.id } })
    cleared.append('request/header', header(0).data)
    cleared.append('assistant/attempt', attempt(1).data)
    const forkedSide = publishMemorySession(ctx, brandString<typeof root.id>('forked-side-session'), {
      meta: { origin: 'side', parentSession: root.id },
    })
    forkedSide.append('request/header', header(0).data)
    forkedSide.append('assistant/attempt', attempt(1).data)
    const quick = publishMemorySession(ctx, brandString<typeof root.id>('session-btw-0f8fad5b-d9cb-469f-a165-70867728950e'), {
      meta: { parentSession: root.id },
    })
    quick.append('request/header', header(0).data)
    quick.append('assistant/attempt', attempt(1).data)
    // Neither a reserved prefix without the generated identity nor a missing parent makes a quick question.
    const lookalike = publishMemorySession(ctx, brandString<typeof root.id>('session-btw-notes'), { meta: { parentSession: root.id } })
    const orphan = publishMemorySession(ctx, brandString<typeof root.id>('session-btw-7c9e6679-7425-40de-944b-e07fc1f90ae7'))
    for (const separate of [lookalike, orphan]) {
      separate.append('request/header', header(0).data)
      separate.append('assistant/attempt', attempt(1).data)
    }
    const fork = forkMemorySession(ctx, root)
    fork.append('assistant/attempt', attempt(1).data)

    const page = await ctx.spendLimit.costPage()
    expect(page.next).toBeNull()
    expect(page.unavailable).toEqual([])
    expect(new Map(page.series.filter(s => s.billingId === root.id).map(s => [s.sessionId, s.origin]))).toEqual(new Map([
      [root.id, 'main'], [side.id, 'side'], [cleared.id, 'side'], [forkedSide.id, 'side'], [quick.id, 'btw'],
    ]))
    for (const { id } of [lookalike, orphan, fork]) {
      expect(page.series.find(s => s.sessionId === id)).toMatchObject({ billingId: id, origin: 'main' })
    }
    expect(page.series.find(s => s.billingId === fork.id)?.requests).toMatchObject([{ cost: 360, step: 1, turn: 1 }])
    const observed = vi.spyOn(ctx.sessionQuery, 'observeSession')
    const bill = await ctx.spendLimit.costPage(undefined, root.id)
    expect(bill.next).toBeNull()
    expect(bill.series.map(s => s.sessionId).sort()).toEqual([root.id, side.id, cleared.id, forkedSide.id, quick.id].sort())
    // Conversations on other bills are skipped before their logs are read.
    expect(observed.mock.calls.map(([id]) => id).sort()).toEqual([root.id, side.id, cleared.id, forkedSide.id, quick.id].sort())
    observed.mockRestore()
    const total = await ctx.spendLimit.sessionUsage(root.id)
    expect(total).toMatchObject({ total: .0018, requests: 5, unpricedRequests: 0 })
    expect(total.points.map(point => point.total)).toEqual([.00036, .00072, .00108, .00144, .0018])
    expect(await ctx.spendLimit.sessionUsage(fork.id)).toMatchObject({ total: .00036, requests: 1 })
    for (let i = 2; i <= 501; i++) root.append('assistant/attempt', attempt(i, i).data)
    const first = await ctx.spendLimit.costPage()
    expect(first.series.flatMap(item => item.requests)).toHaveLength(500)
    const last = await ctx.spendLimit.costPage(first.next ?? undefined)
    expect(last.series.flatMap(item => item.requests)).toHaveLength(8)
    expect(last.next).toBeNull()
    const billFirst = await ctx.spendLimit.costPage(undefined, root.id)
    const billLast = await ctx.spendLimit.costPage(billFirst.next ?? undefined, root.id)
    expect([billFirst, billLast].flatMap(page => page.series).flatMap(item => item.requests)).toHaveLength(505)
    expect(billLast.next).toBeNull()
    await expect(ctx.spendLimit.costPage({ sessionId: root.id, offset: -1 })).rejects.toThrow('offset')
  } finally { await ctx.fiber.dispose() }
})

it('bounds curve payloads while preserving the exact total and end points', () => {
  const events = [header(0), ...Array.from({ length: 1000 }, (_, index) => attempt(index + 1, index + 1))]
  const result = sessionSpendUsage(events, DEFAULT_RATES, SessionLogOffset(0))
  expect(result.total).toBe(0.36)
  expect(result.points).toHaveLength(240)
  expect(result.points.at(-1)).toEqual({ time: 1_000_000, total: 0.36 })
})

it('accounts extraction once using its recorded route without changing the main model route', () => {
  const requestId = brandString<MemoryExtractionId>('extraction-1')
  const events: SessionEvent[] = [header(0), attempt(1), {
    type: 'memory/extraction', seq: SessionSeq(2), time: 2000,
    data: { requestId, phase: 'request', turn: 1, throughSeq: 1, scope: { global: false, mode: 'standard' },
      provider: 'deepseek-official', model: 'deepseek-flash', maxTokens: 200,
      message: createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Extract memory' }] }) },
  }, {
    type: 'memory/extraction', seq: SessionSeq(3), time: 3000,
    data: { requestId, phase: 'result', turn: 1, throughSeq: 1, outcome: 'completed', saved: [],
      usage: { inputTokens: 100, outputTokens: 20 } },
  }, attempt(4, 2)]
  const result = sessionSpendUsage(events, DEFAULT_RATES, SessionLogOffset(0))
  expect(result).toMatchObject({ total: 0.00108, requests: 3, unpricedRequests: 0 })
  expect(result.points).toHaveLength(3)
  expect(sessionSpendUsage(events.slice(0, 3), DEFAULT_RATES, SessionLogOffset(0)))
    .toMatchObject({ total: 0.00036, requests: 2, unpricedRequests: 1 })
})

it('recomputes auxiliary receipts and compression costs at current prices without inventing old counters', () => {
  const route = { model: 'deepseek-flash', provider: 'deepseek-official' }
  const usage = { inputTokens: 10, outputTokens: 3, cacheReadTokens: 1, cacheWriteTokens: 2 }
  let state = spendFacts.init({}, SessionLogOffset(0))
  state = spendFacts.apply(state, { type: 'session/title-llm-request', seq: SessionSeq(0), time: 10, data: { route } })
  state = spendFacts.apply(state, { type: 'compaction/summary', seq: SessionSeq(1), time: 20, data: { ...route, usage } })
  state = spendFacts.apply(state, { type: 'web/deepseek-search-llm-request', seq: SessionSeq(2), time: 30, data: { body: { model: route.model } } })
  expect(spendRows(state, DEFAULT_RATES).map(row => row.cost)).toEqual([null, 49, null])
  const receipts = new Map([[0, { usage, searches: 0, durationMs: 12 }], [2, { usage, searches: 1, durationMs: 15 }]])
  expect(spendRows(state, DEFAULT_RATES, receipts)).toMatchObject([
    { kind: 'title', cost: 49, durationMs: 12 },
    { kind: 'summary', parts: { input: 20, cacheRead: 1, output: 24, cacheWrite: 4, search: 0 } },
    { kind: 'search', cost: 5049, durationMs: 15 },
  ])
  expect(spendRows(state, DEFAULT_RATES.map(rate => ({ ...rate, input: 4 })), receipts)[0]?.cost).toBe(69)
  expect(spendRows(state, [], receipts).every(row => row.cost === null)).toBe(true)
})

it('attaches the provider receipt to the title request without generating another stream', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjections)
    await ctx.plugin(BillingSessionQuery)
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(spending, { path: ':memory:', pollMs: 1000, rates: DEFAULT_RATES })
    const session = publishMemorySession(ctx)
    let calls = 0
    class Adapter extends LlmAdapter {
      override async * stream(): AsyncIterable<StreamChunk> {
        calls++
        yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 4 } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    }
    const route = { provider: 'deepseek-official', model: 'deepseek-flash' }
    ctx.llm.registerAdapter([route.provider], new Adapter())
    session.append('session/title-llm-request', {
      titleProvider: brandString<SessionEvent<'session/title-llm-request'>['data']['titleProvider']>('title'),
      messageSeqs: [], messages: [], maxTokens: 64, system: 'Title', route,
    })
    expect(await ctx.spendLimit.sessionUsage(session.id)).toMatchObject({ requests: 1, unpricedRequests: 1 })
    const response = ctx.llm.stream({ ...route, messages: [], system: 'Title', maxTokens: 64, sessionId: session.id, purpose: 'session-title' })
    for await (const _chunk of response) { /* Read the complete provider receipt. */ }
    expect(await ctx.spendLimit.sessionUsage(session.id)).toMatchObject({ total: .000052, requests: 1, unpricedRequests: 0 })
    expect(calls).toBe(1)
  } finally { await ctx.fiber.dispose() }
})
