/** Budget recovery through real AgentLoop, JSONL and the API's normal Agent ownership. */
import { Context } from '@deepseek-ai/cordis'
import { afterEach, expect, it, vi, type MockInstance } from 'vitest'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Storage from '@deepseek-ai/dsh-storage'
import * as JsonStorage from '@deepseek-ai/dsh-storage-json'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import * as Jsonl from '@deepseek-ai/dsh-session-persistence-jsonl'
import SqliteQuery from '@deepseek-ai/dsh-session-query-sqlite'
import WorkspaceRegistry from '@deepseek-ai/dsh-workspace'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import * as spending from '@deepseek-ai/dsh-spend-limit'
import type { SpendPauseId, SpendSnapshot } from '@deepseek-ai/dsh-spend-limit/types'
import { SpendLedger, DEFAULT_PREFERENCES, MICRO_CNY } from '@deepseek-ai/dsh-spend-limit/src/ledger.ts'
import { SpendGate } from '@deepseek-ai/dsh-spend-limit/src/gate.ts'
import { SpendRecovery } from '@deepseek-ai/dsh-spend-limit/src/continuation.ts'
import { MockAdapter, textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import { createSessionTestController } from './test-remote.ts'

const contexts: Context[] = [], roots: string[] = []
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

async function setup(existingRoot?: string, prepareApi?: (ctx: Context) => Promise<void>) {
  const root = existingRoot ?? await mkdtemp(join(tmpdir(), 'dshu-budget-api-'))
  if (existingRoot === undefined) roots.push(root)
  const cwd = join(root, 'workspace'), path = join(root, 'budget.sqlite')
  await mkdir(cwd, { recursive: true })
  const ctx = new Context(); contexts.push(ctx)
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await ctx.plugin(Jsonl, { root: join(root, 'sessions'), compression: 'none' }).await()
  await ctx.plugin(Storage).await()
  await ctx.plugin(JsonStorage, { root: join(root, 'storage') }).await()
  await ctx.plugin(StorageDomain, { backend: 'json' }).await()
  await ctx.plugin(WorkspaceRegistry).await()
  await ctx.plugin(SqliteQuery, { path: join(root, 'search.sqlite'), openAt: 'startup' }).await()
  await mountAgentLoopTestHarness(ctx)
  const adapter = new MockAdapter([textResponse('continued original task')])
  ctx.llm.registerAdapter(['mock'], adapter)
  const spendingFiber = ctx.plugin(spending, { path, pollMs: 50, rates: [{ providers: ['mock'], models: ['mock'], input: 1,
    cachedInput: 1, cacheWrite: 1, output: 1, contextTokens: 1000000, maxOutputTokens: 100, searchRequest: 0 }] })
  await spendingFiber.await()
  await prepareApi?.(ctx)
  const api = await createSessionTestController(ctx, { cwd, defaultModelSelection: () => ({ provider: 'mock', model: 'mock' }) })
  return { root, cwd, path, ctx, api, adapter, spendingFiber }
}

async function exhaust(fixture: Awaited<ReturnType<typeof setup>>, existingId?: SessionId) {
  await fixture.ctx.spendLimit.configure({ ...DEFAULT_PREFERENCES, enabledPeriods: ['15m', '1h', '5h', '1d', '7d', '30d'],
    limits: { ...DEFAULT_PREFERENCES.limits, '15m': 3 } })
  const ledger = await SpendLedger.open(fixture.path)
  try {
    const reservation = ledger.reserve(3 * MICRO_CNY)
    if (reservation.kind !== 'reserved') throw new Error(reservation.kind)
    ledger.settle(reservation.id, 3 * MICRO_CNY)
  } finally { ledger.close() }
  const sessionId = existingId ?? (await fixture.api.create({ cwd: fixture.cwd })).sessionId
  const agent = fixture.ctx.agents.get(sessionId)!
  agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'finish-original-task' }] }))
  await vi.waitFor(async () => {
    expect((await fixture.ctx.spendLimit.get()).pausedSessions).toEqual([{ sessionId, state: 'waiting', resumeAt: null }])
  })
  expect(fixture.adapter.requests).toHaveLength(0)
  return agent
}

it('restores a paused task through API ownership after restart and continues only after capacity returns', async () => {
  const first = await setup()
  const agent = await exhaust(first)
  const sessionId = agent.id
  await first.ctx.fiber.dispose()
  const second = await setup(first.root)
  expect((await second.ctx.spendLimit.get()).pausedSessions).toEqual([{ sessionId, state: 'blocked', resumeAt: null }])
  await second.ctx.spendLimit.resume()
  expect(second.adapter.requests).toHaveLength(0)
  await second.ctx.spendLimit.reset()
  await vi.waitFor(async () => {
    expect({ requests: second.adapter.requests.length, paused: (await second.ctx.spendLimit.get()).pausedSessions,
      live: second.ctx.agents.get(sessionId)?.status }).toEqual({ requests: 1, paused: [], live: 'idle' })
  })
  const restored = second.ctx.agents.get(sessionId)!
  await restored.whenIdle()
  expect(restored.session.header.cwd).toBe(first.cwd)
  expect(JSON.stringify(second.adapter.requests[0]?.messages)).toContain('finish-original-task')
  expect(restored.session.snapshotEvents().filter(event => event.type === 'user/message' && event.data.source.kind === 'spend-limit')).toHaveLength(1)
  expect((await second.ctx.spendLimit.get()).pausedSessions).toEqual([])
  await second.ctx.spendLimit.resume()
  expect(second.adapter.requests).toHaveLength(1)
  expect((await second.api.delete({ sessionId })).deletedSessionIds).toEqual([sessionId])
})

it('does not resume a task the user stopped while it was waiting', async () => {
  const fixture = await setup()
  const agent = await exhaust(fixture)
  fixture.api.cancel({ sessionId: agent.id })
  await agent.whenIdle()
  expect((await fixture.ctx.spendLimit.get()).pausedSessions).toEqual([])
  await fixture.ctx.spendLimit.reset()
  expect(fixture.adapter.requests).toHaveLength(0)
})

it('deletes a waiting conversation and clears its spending pause before capacity is reset', async () => {
  const fixture = await setup()
  const agent = await exhaust(fixture)
  expect((await fixture.api.delete({ sessionId: agent.id })).deletedSessionIds).toEqual([agent.id])
  expect((await fixture.ctx.spendLimit.get()).pausedSessions).toEqual([])
  expect(await fixture.ctx.sessionPersistence.stat(agent.id)).toBeUndefined()
  expect(fixture.ctx.agents.get(agent.id)).toBeUndefined()
  await fixture.ctx.spendLimit.reset()
  expect(fixture.adapter.requests).toHaveLength(0)
})

it.each([false, true])('clears a paused side context without recovering its old question (restart=%s)', async (restart) => {
  const first = await setup()
  const parent = await first.api.create({ cwd: first.cwd })
  const side = await first.api.aside({ sessionId: parent.sessionId, kind: 'side' })
  await exhaust(first, side.sessionId)
  let fixture = first
  if (restart) {
    await first.ctx.fiber.dispose()
    fixture = await setup(first.root)
  }
  expect((await fixture.api.resetAside({ sessionId: side.sessionId, cause: 'close' })).sessionId).toBe(side.sessionId)
  expect((await fixture.ctx.spendLimit.get()).pausedSessions).toHaveLength(1)
  const fresh = await fixture.api.resetAside({ sessionId: side.sessionId, cause: 'manual' })
  expect(fresh.sessionId).not.toBe(side.sessionId)
  expect((await fixture.ctx.spendLimit.get()).pausedSessions).toEqual([])
  await fixture.ctx.spendLimit.reset()
  expect(fixture.adapter.requests).toHaveLength(0)
  expect((await fixture.api.aside({ sessionId: parent.sessionId, kind: 'side' })).sessionId).toBe(fresh.sessionId)
})

it('keeps a newer side pause when clearing an older side is retried', async () => {
  const first = await setup()
  const parent = await first.api.create({ cwd: first.cwd })
  const side = await first.api.aside({ sessionId: parent.sessionId, kind: 'side' })
  await exhaust(first, side.sessionId)
  await first.ctx.fiber.dispose()
  const fixture = await setup(first.root)
  const fresh = await fixture.api.resetAside({ sessionId: side.sessionId, cause: 'manual' })
  const agent = fixture.ctx.agents.get(fresh.sessionId)!
  agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'new independent side question' }] }))
  await vi.waitFor(async () => { expect((await fixture.ctx.spendLimit.get()).pausedSessions).toEqual([{ sessionId: fresh.sessionId, state: 'waiting', resumeAt: null }]) })
  expect((await fixture.api.resetAside({ sessionId: side.sessionId, cause: 'manual' })).sessionId).toBe(fresh.sessionId)
  expect((await fixture.ctx.spendLimit.get()).pausedSessions).toEqual([{ sessionId: fresh.sessionId, state: 'waiting', resumeAt: null }])
  expect(fixture.adapter.requests).toHaveLength(0)
})

it('retries retired side pause cleanup after a failed spending read', async () => {
  const first = await setup()
  const parent = await first.api.create({ cwd: first.cwd })
  const side = await first.api.aside({ sessionId: parent.sessionId, kind: 'side' })
  await exhaust(first, side.sessionId)
  await first.ctx.fiber.dispose()
  const fixture = await setup(first.root)
  await fixture.api.resetAside({ sessionId: side.sessionId, cause: 'close' })
  vi.spyOn(fixture.ctx.spendLimit, 'get').mockRejectedValueOnce(new Error('spending read unavailable'))
  const fresh = await fixture.api.resetAside({ sessionId: side.sessionId, cause: 'manual' })
  expect((await fixture.ctx.spendLimit.get()).pausedSessions).toEqual([{ sessionId: side.sessionId, state: 'blocked', resumeAt: null }])
  expect((await fixture.api.resetAside({ sessionId: side.sessionId, cause: 'manual' })).sessionId).toBe(fresh.sessionId)
  expect((await fixture.ctx.spendLimit.get()).pausedSessions).toEqual([])
  await fixture.ctx.spendLimit.reset()
  expect(fixture.adapter.requests).toHaveLength(0)
})

it.each([false, true])('clears a retired side pause when the spending provider returns (deletion support=%s)', async (supportsDeletion) => {
  const first = await setup()
  const parent = await first.api.create({ cwd: first.cwd })
  const side = await first.api.aside({ sessionId: parent.sessionId, kind: 'side' })
  await exhaust(first, side.sessionId)
  await first.ctx.fiber.dispose()
  const fixture = await setup(first.root, async (ctx) => {
    vi.spyOn(ctx.sessionPersistence, 'supportsDeletion', 'get').mockReturnValue(supportsDeletion)
  })
  await fixture.spendingFiber.dispose()
  const fresh = await fixture.api.resetAside({ sessionId: side.sessionId, cause: 'manual' })
  expect(fresh.sessionId).not.toBe(side.sessionId)
  await fixture.ctx.plugin(spending, { path: fixture.path, pollMs: 50 }).await()
  await vi.waitFor(async () => { expect((await fixture.ctx.spendLimit.get()).pausedSessions).toEqual([]) })
  await fixture.ctx.spendLimit.reset()
  expect(fixture.adapter.requests).toHaveLength(0)
})

it('clears a deleted conversation spending pause after interrupted derived cleanup and restart', async () => {
  const first = await setup()
  const agent = await exhaust(first)
  const sessionId = agent.id
  const other = await first.api.create({ cwd: first.cwd })
  first.ctx.agents.get(other.sessionId)!.followup(createUserMessage({
    source: { kind: 'user' }, content: [{ type: 'text', text: 'independent paused task' }],
  }))
  await vi.waitFor(async () => { expect((await first.ctx.spendLimit.get()).pausedSessions).toHaveLength(2) })
  await first.ctx.fiber.dispose()
  const second = await setup(first.root)
  const failed = vi.spyOn(second.ctx.sessionQuery, 'forgetSessions').mockRejectedValueOnce(new Error('cleanup interrupted'))
  try {
    await expect(second.api.delete({ sessionId })).rejects.toMatchObject({ code: 'session/delete-incomplete' })
  } finally { failed.mockRestore() }
  expect(await second.ctx.sessionPersistence.stat(sessionId)).toBeUndefined()
  expect((await second.ctx.spendLimit.get()).pausedSessions).toContainEqual({ sessionId, state: 'blocked', resumeAt: null })
  await second.ctx.fiber.dispose()
  const restored = await setup(first.root)
  await restored.api.list({}, new AbortController().signal)
  await vi.waitFor(async () => {
    expect((await restored.ctx.spendLimit.get()).pausedSessions).toEqual([{ sessionId: other.sessionId, state: 'blocked', resumeAt: null }])
  })
  await restored.api.delete({ sessionId: other.sessionId })
  await restored.ctx.spendLimit.reset()
  expect(restored.adapter.requests).toHaveLength(0)
  expect(await restored.ctx.sessionPersistence.stat(sessionId)).toBeUndefined()
  expect(restored.ctx.agents.get(sessionId)).toBeUndefined()
})

it('skips retired-pause reconciliation when the persistence provider has no deletion catalog', async () => {
  const query = vi.fn(async () => [])
  const fixture = await setup(undefined, async (ctx) => {
    vi.spyOn(ctx.sessionPersistence, 'supportsDeletion', 'get').mockReturnValue(false)
    vi.spyOn(ctx.sessionPersistence, 'deletedSessionIds').mockImplementation(query)
  })
  const { sessionId } = await fixture.api.create({ cwd: fixture.cwd })
  await expect(fixture.api.delete({ sessionId })).rejects.toMatchObject({ code: 'session/delete-unsupported' })
  expect(query).not.toHaveBeenCalled()
})

it('clears a pause deleted while the spending provider was unavailable when that provider returns', async () => {
  const first = await setup()
  const agent = await exhaust(first)
  const sessionId = agent.id
  await first.ctx.fiber.dispose()
  const fixture = await setup(first.root)
  await fixture.spendingFiber.dispose()
  await fixture.api.delete({ sessionId })
  await fixture.ctx.plugin(spending, { path: fixture.path, pollMs: 50 }).await()
  await vi.waitFor(async () => { expect((await fixture.ctx.spendLimit.get()).pausedSessions).toEqual([]) })
  await fixture.ctx.spendLimit.reset()
  expect(fixture.adapter.requests).toHaveLength(0)
  expect(fixture.ctx.agents.get(sessionId)).toBeUndefined()
})

it('keeps the Session API available after the deleted-pause catalog query fails', async () => {
  const failure = new Error('retired spending catalog unavailable')
  const failedRead = vi.fn(async () => { throw failure })
  const fixture = await setup(undefined, async (ctx) => {
    vi.spyOn(ctx.sessionPersistence, 'deletedSessionIds').mockResolvedValueOnce([]).mockImplementationOnce(failedRead)
  })
  await vi.waitFor(() => { expect(failedRead).toHaveBeenCalledOnce() })
  const { sessionId } = await fixture.api.create({ cwd: fixture.cwd })
  expect(fixture.ctx.agents.get(sessionId)).toBeDefined()
  expect((await fixture.ctx.spendLimit.get()).pausedSessions).toEqual([])
})

it('drains deleted-pause reconciliation before the spending provider closes', async () => {
  const entered = Promise.withResolvers<undefined>()
  const release = Promise.withResolvers<SpendSnapshot>()
  let snapshot!: SpendSnapshot
  const fixture = await setup(undefined, async (ctx) => {
    snapshot = await ctx.spendLimit.get()
    vi.spyOn(ctx.spendLimit, 'get').mockImplementationOnce(() => { entered.resolve(undefined); return release.promise })
  })
  await entered.promise
  vi.useFakeTimers({ shouldClearNativeTimers: true })
  let closed = false
  const closing = fixture.spendingFiber.dispose().then(() => { closed = true })
  try {
    await vi.advanceTimersByTimeAsync(0)
    expect(closed).toBe(false)
    release.resolve(snapshot)
    await closing
    expect(closed).toBe(true)
  } finally {
    release.resolve(snapshot)
    try { await closing }
    finally { vi.useRealTimers() }
  }
})

it.each([false, true])('does not deliver a withdrawn recovery after delayed restoration (replacement=%s)', async (replacement) => {
  const fixture = await setup()
  const { sessionId } = await fixture.api.create({ cwd: fixture.cwd })
  const agent = fixture.ctx.agents.get(sessionId)!
  const ledger = await SpendLedger.open(':memory:')
  const gate = new SpendGate(ledger, [], 50, () => true)
  const report = vi.fn()
  const recovery = new SpendRecovery(report)
  const release = Promise.withResolvers<undefined>()
  const flush = vi.fn(async () => { await fixture.ctx.sessionPersistence.flush() })
  const handler = vi.fn(async () => { await release.promise; return { agent, flush } })
  const id = ledger.waitForSession(sessionId, MICRO_CNY)
  ledger.blockSession(id)
  recovery.register(handler, () => true)
  const running = recovery.flush(gate)
  try {
    await vi.waitFor(() => { expect(handler).toHaveBeenCalledOnce() })
    ledger.clearSession(sessionId)
    const next = replacement ? ledger.waitForSession(sessionId, MICRO_CNY) : undefined
    if (next !== undefined) ledger.blockSession(next)
    release.resolve(undefined)
    await running
    await agent.whenIdle()
    expect(fixture.adapter.requests).toHaveLength(0)
    expect(flush).not.toHaveBeenCalled()
    expect(report).not.toHaveBeenCalled()
    expect(agent.session.snapshotEvents().filter(event => event.type === 'user/message' && event.data.source.kind === 'spend-limit')).toEqual([])
    expect(ledger.claimBlockedSessions()).toEqual(next === undefined ? [] : [{ id: next, sessionId }])
  } finally {
    release.resolve(undefined)
    try { await running }
    finally { await recovery.close(); await gate.close() }
  }
})

it('acknowledges recovery only after persistence succeeds and does not repeat an accepted notice', async () => {
  const fixture = await setup()
  const { sessionId } = await fixture.api.create({ cwd: fixture.cwd })
  const agent = fixture.ctx.agents.get(sessionId)!
  const ledger = await SpendLedger.open(':memory:')
  const gate = new SpendGate(ledger, [], 50, () => true)
  const report = vi.fn()
  const recovery = new SpendRecovery(report)
  const failed = vi.fn().mockRejectedValueOnce(new Error('flush failed')).mockResolvedValue(undefined)
  try {
    const id = ledger.waitForSession(sessionId, MICRO_CNY)
    ledger.blockSession(id)
    recovery.register(async () => ({ agent, flush: failed }), () => true)
    await recovery.flush(gate)
    await agent.whenIdle()
    expect(ledger.snapshot().pausedSessions).toHaveLength(1)
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ message: 'flush failed' }))
    expect(fixture.adapter.requests).toHaveLength(1)
    await recovery.flush(gate)
    expect(ledger.snapshot().pausedSessions).toEqual([])
    expect(fixture.adapter.requests).toHaveLength(1)
    expect(agent.session.snapshotEvents().filter(event => event.type === 'user/message' && event.data.source.kind === 'spend-limit')).toHaveLength(1)
  } finally { await recovery.close(); await gate.close() }
})

it('distinguishes unavailable, missing and failed spending recovery without delivering a model request', async () => {
  let registration!: MockInstance<Context['spendLimit']['registerContinuation']>
  const { ctx, api, cwd, adapter } = await setup(undefined, async (owner) => {
    registration = vi.spyOn(owner.spendLimit, 'registerContinuation')
  })
  const [resume] = registration.mock.calls[0]!
  const id = 'paused' as SpendPauseId
  const signal = new AbortController().signal
  const { sessionId } = await api.create({ cwd })
  const archive = vi.spyOn(ctx.workspaceRegistry, 'archivedSessionIds', 'get')
  archive.mockReturnValueOnce([sessionId])
  await expect(resume({ id, sessionId }, signal)).resolves.toBe('unavailable')
  // The Session may be archived while its owner is resolving a cold Agent.
  archive.mockReturnValueOnce([]).mockReturnValueOnce([sessionId])
  await expect(resume({ id, sessionId }, signal)).resolves.toBe('unavailable')
  archive.mockRestore()
  const missing = { id, sessionId: SessionId('missing-recovery') }
  await expect(resume(missing, signal)).resolves.toBe('missing')
  vi.spyOn(ctx.sessionQuery, 'observeSession').mockRejectedValueOnce(new Error('storage read failed'))
  await expect(resume(missing, signal)).rejects.toMatchObject({ code: 'gateway/internal' })
  expect(adapter.requests).toHaveLength(0)
})

it('retains an unresolved side pause and reports a failed post-deletion cleanup', async () => {
  const sessionId = SessionId('session-side-unavailable')
  let forget!: MockInstance<Context['spendLimit']['forgetSession']>
  let list!: MockInstance<Context['sessionQuery']['listSessions']>
  const { ctx, spendingFiber } = await setup(undefined, async (owner) => {
    const snapshot = await owner.spendLimit.get()
    vi.spyOn(owner.spendLimit, 'get').mockResolvedValueOnce({
      ...snapshot, pausedSessions: [{ sessionId, state: 'blocked', resumeAt: null }],
    })
    forget = vi.spyOn(owner.spendLimit, 'forgetSession')
    list = vi.spyOn(owner.sessionQuery, 'listSessions')
  })
  await vi.waitFor(() => { expect(list).toHaveBeenCalled() })
  expect(forget).not.toHaveBeenCalled()
  const failure = new Error('spending ledger unavailable')
  forget.mockRejectedValueOnce(failure)
  const report = vi.spyOn(ctx.logger, 'error').mockImplementation(() => {})
  try {
    ctx.emit('api-session/deleted', sessionId)
    await vi.waitFor(() => { expect(report).toHaveBeenCalledWith(failure) })
    expect(forget).toHaveBeenCalledExactlyOnceWith(sessionId)
  } finally {
    report.mockRestore()
    await spendingFiber.dispose()
  }
})
