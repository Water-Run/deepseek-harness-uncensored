import { brandString } from '@deepseek-ai/dsh-brand'
import { publishMemorySession } from '@deepseek-ai/dsh-agent-loop-testkit'
/**
 * The summary blank bit means "conversation not started" (no turn has run),
 * not "log empty": standalone plugin events — command lifecycle records,
 * plan/mode, permission knob events, session titles — never flip it, so running /plan or /goal on a
 * fresh session keeps it list-hidden and reusable, while the first accepted
 * prompt's turn/start clears it. The host/session-added frame shares the
 * same predicate function (covered by the workspace spec's frame assertion).
 * A resumed Session computes its own list metadata (blankness and last-prompt
 * recency) when it is published, independent of which other projections were
 * read before publication.
 */

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import type { Agent } from '@deepseek-ai/dsh-agent'
import {
  MemorySessionDataService, createLiveSession, createUnpublishedSession, mountAgentLoopTestDependencies, mountAgentLoopTestHarness,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { SessionSeq } from '@deepseek-ai/dsh-session'
import SessionStore from '@deepseek-ai/dsh-session-store'
import type { Session, SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import * as JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import { CommandId } from '@deepseek-ai/dsh-commands/brand'
// Side-effect type imports: the configuration-event SessionEventMap merges.
import type {} from '@deepseek-ai/dsh-permission-presets'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type { SessionSummary } from '../src/types.ts'
import { createSessionTestRemote, type TestSessionRemote } from './test-remote.ts'
import { sideIdentity } from '../src/aside-identity.ts'
import { ApiSessionAgentController } from '../src/agent.ts'

const ownedContexts = new Set<Context>()
const ownedRoots = new Set<string>()
afterEach(async () => {
  await Promise.all([...ownedContexts].map(ctx => ctx.fiber.dispose()))
  ownedContexts.clear()
  await Promise.all([...ownedRoots].map(root => rm(root, { recursive: true, force: true })))
  ownedRoots.clear()
})

async function harness(): Promise<{ ctx: Context; remote: TestSessionRemote; attach: (session: Session) => Promise<void> }> {
  const ctx = new Context()
  await ctx.plugin(SessionStore)
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(AgentRegistry)
  return {
    ctx,
    remote: await createSessionTestRemote(ctx, { defaultModelSelection: () => ({ provider: 'p', model: 'm' }), cwd: '/tmp' }),
    attach: async (session) => {
      await ctx.agents.register({ id: session.id, session, status: 'idle', ctx } as Agent)
    },
  }
}

/** Append the standalone (non-conversation) event family a fresh session can accumulate. */
function appendStandalone(session: Session): void {
  session.append('command/run', {
    commandId: CommandId('blank-cmd-1'), name: 'plan', args: '', source: { kind: 'user' },
  })
  session.append('plan/mode', { active: true })
  session.append('command/done', { commandId: CommandId('blank-cmd-1'), kind: 'success', text: 'Plan mode on.' })
  session.append('session/title', {
    title: 'standalone title', messageSeqs: [], source: { kind: 'fallback' },
  })
  // Permission configuration events from a /permission switch on a fresh session.
  session.append('permission/preset', { preset: 'danger-full-access' })
  session.append('sandbox/mode', { mode: 'danger-full-access' })
}

async function listBlank(remote: TestSessionRemote, id: string): Promise<boolean | undefined> {
  const result = await remote.list({})
  if (!result.ok) throw new Error('list failed')
  return result.value.items.find(item => item.sessionId === id)?.blank
}

describe('summary blank = conversation not started', () => {
  it('tracks the latest own prompt and interrupted or completed result of a side generation', async () => {
    const { ctx, remote, attach } = await harness()
    try {
      const parent = publishMemorySession(ctx)
      const session = publishMemorySession(ctx, sideIdentity(parent.id, 2), { meta: { parentSession: parent.id } })
      await attach(session)
      const side = async () => {
        const result = await remote.list({})
        if (!result.ok) throw result.error
        return result.value.items.find(item => item.sessionId === session.id)?.projections?.values.sessionListMetadata?.side
      }
      expect(await side()).toMatchObject({ generation: 2, asked: false })
      session.append('turn/start', { turn: 1 })
      const question = createUserMessage({ content: [{ type: 'text', text: 'Question' }], source: { kind: 'user' } })
      session.append('user/message', question, { surfaceOp: 'append' })
      const stop = session.append('turn/end', { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } })
      expect(await side()).toMatchObject({ asked: true, result: { seq: stop.seq, interrupted: true } })
      session.append('turn/start', { turn: 2 })
      const done = session.append('turn/end', { turn: 2, reason: { kind: 'completed' } })
      expect(await side()).toMatchObject({ asked: true, result: { seq: done.seq, interrupted: false } })
    } finally { await ctx.fiber.dispose() }
  })
  it('reports a failed turn from durable events and clears it when another turn starts', async () => {
    const { ctx, remote, attach } = await harness()
    try {
      const session = publishMemorySession(ctx)
      await attach(session)
      const failed = async () => {
        const result = await remote.list({})
        if (!result.ok) throw result.error
        return result.value.items.find(item => item.sessionId === session.id)?.projections?.values.sessionListMetadata?.lastTurnFailed
      }
      session.append('turn/start', { turn: 1 })
      session.append('turn/end', { turn: 1, reason: { kind: 'error', error: { code: 'UNKNOWN', message: 'fixture failure' } } })
      expect(await failed()).toBe(true)
      session.append('turn/start', { turn: 2 })
      expect(await failed()).toBe(false)
      session.append('turn/end', { turn: 2, reason: { kind: 'completed' } })
      expect(await failed()).toBe(false)
    } finally { await ctx.fiber.dispose() }
  })
  it('standalone events (command lifecycle, plan/mode, title) keep the session blank', async () => {
    const { ctx, remote, attach } = await harness()
    const session = await createLiveSession(ctx, { id: brandString<SessionId>('blank-standalone-events') })
    await attach(session)
    expect(await listBlank(remote, session.id)).toBe(true)
    appendStandalone(session)
    expect(await listBlank(remote, session.id)).toBe(true)
  })

  it('the first turn clears blank', async () => {
    const { ctx, remote, attach } = await harness()
    const session = await createLiveSession(ctx, { id: brandString<SessionId>('blank-first-turn') })
    await attach(session)
    appendStandalone(session)
    session.append('turn/start', { turn: 0 })
    expect(await listBlank(remote, session.id)).toBe(false)
  })
})

/**
 * Mount the real AgentLoop over JSONL persistence without the projection
 * cache, whose creation checkpoint would otherwise compute every unit before
 * the Session Controller observes the published Session.
 */
async function resumeHarness(): Promise<{ ctx: Context; memoryCtx: Context; remote: TestSessionRemote; cwd: string }> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-list-blank-'))
  ownedRoots.add(root)
  const ctx = new Context()
  ownedContexts.add(ctx)
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(JsonlSessionPersistence, { root })
  const remote = await createSessionTestRemote(ctx, { defaultModelSelection: () => ({ provider: 'p', model: 'm' }), cwd: root })
  await mountAgentLoopTestHarness(ctx)
  const memoryCtx = new Context()
  ownedContexts.add(memoryCtx)
  await memoryCtx.plugin(MemorySessionDataService)
  return { ctx, memoryCtx, remote, cwd: root }
}

/** Store one Session through persistence so a later resume seeds it from disk. */
async function storeSession(ctx: Context, memoryCtx: Context, id: SessionId, cwd: string, events: readonly SessionEvent[],
  parentSession?: SessionId,
): Promise<void> {
  const prepared = await createUnpublishedSession(memoryCtx, { id, meta: { cwd, ...parentSession ? { parentSession } : {} } })
  const handle = await ctx.sessionPersistence.create(prepared.header)
  await handle.append(events)
  await handle.close()
}

/** Configuration events a Session records at creation, before any prompt. */
const configurationEvents = [
  { type: 'permission/preset', seq: SessionSeq(0), time: 1, data: { preset: 'danger-full-access' } },
  { type: 'sandbox/mode', seq: SessionSeq(1), time: 2, data: { mode: 'danger-full-access' } },
  { type: 'approval/policy', seq: SessionSeq(2), time: 3, data: { policy: 'never' } },
] as SessionEvent[]

/** Resume one stored Session and collect the summaries published for it. */
async function resumeAndObserve(ctx: Context, remote: TestSessionRemote, id: SessionId): Promise<{
  added: SessionSummary[]
  listed: SessionSummary | undefined
}> {
  const added: SessionSummary[] = []
  ctx.on('api-session/added', (summary) => {
    if (summary.sessionId === id) added.push(summary)
  })
  await ctx.agents.resume({ resumeSessionId: id })
  const listed = await remote.list({})
  if (!listed.ok) throw new Error('list failed')
  return { added, listed: listed.value.items.find(item => item.sessionId === id) }
}

describe('cold recovery of a blank side generation', () => {
  it.each(['interrupted', 'missing-approval', 'completed-by-other-writer'] as const)('%s', async (state) => {
    const { ctx, memoryCtx, cwd } = await resumeHarness()
    const parent = 'main-parent' as SessionId
    const current = sideIdentity(parent, 1)
    const permissions: SessionEvent[] = [
      { type: 'sandbox/mode', seq: SessionSeq(0), time: 1, data: { mode: 'read-only' } },
    ]
    if (state !== 'missing-approval') permissions.push({
      type: 'approval/policy', seq: SessionSeq(1), time: 2, data: { policy: 'never' },
    })
    await storeSession(ctx, memoryCtx, sideIdentity(parent), cwd, permissions, parent)
    await storeSession(ctx, memoryCtx, current, cwd, [
      { type: 'approval/policy', seq: SessionSeq(0), time: 3, data: { policy: 'ask' } },
    ], parent)
    using before = await ctx.sessionQuery.observeSession(current)
    if (state === 'completed-by-other-writer') {
      const writer = await ctx.sessionPersistence.open(current, 'write')
      try {
        await writer.append([
          { type: 'sandbox/mode', seq: SessionSeq(1), time: 4, data: { mode: 'workspace-write' } },
          { type: 'model/selection', seq: SessionSeq(2), time: 5, data: { provider: 'p', model: 'm' } },
        ])
        await writer.flush()
      } finally { await writer.close() }
    }
    const controller = new ApiSessionAgentController(ctx, { sideContextBytes: 65536, btwContextBytes: 8192 })
    const result = await controller.resolveObservedAgent(before)
    if (state === 'missing-approval') {
      expect(result).toMatchObject({ error: { code: 'gateway/internal' } })
      expect(ctx.agents.get(current)).toBeUndefined()
      return
    }
    if ('error' in result) throw result.error
    using after = await ctx.sessionQuery.observeSession(current)
    expect(after.events.findLast(event => event.type === 'sandbox/mode')?.data.mode)
      .toBe(state === 'interrupted' ? 'read-only' : 'workspace-write')
    expect(after.events.findLast(event => event.type === 'approval/policy')?.data.policy)
      .toBe(state === 'interrupted' ? 'never' : 'ask')
  })
})

describe('resumed Session summaries', () => {
  it('publish a turnless resumed Session as blank', async () => {
    const { ctx, memoryCtx, remote, cwd } = await resumeHarness()
    const id = 'session-resumed-blank' as SessionId
    await storeSession(ctx, memoryCtx, id, cwd, configurationEvents)

    const { added, listed } = await resumeAndObserve(ctx, remote, id)

    expect(added.length).toBeGreaterThan(0)
    expect(added.map(summary => summary.blank)).toEqual(added.map(() => true))
    expect(listed?.blank).toBe(true)
  })

  it('publish a resumed conversation as non-blank', async () => {
    const { ctx, memoryCtx, remote, cwd } = await resumeHarness()
    const id = 'session-resumed-conversation' as SessionId
    await storeSession(ctx, memoryCtx, id, cwd, [
      ...configurationEvents,
      { type: 'turn/start', seq: SessionSeq(3), time: 4, data: { turn: 1 } },
      {
        type: 'user/message', seq: SessionSeq(4), time: 4,
        data: createUserMessage({ content: [{ type: 'text', text: 'hello' }], source: { kind: 'user' } }),
        surfaceOp: 'append',
      },
      { type: 'turn/end', seq: SessionSeq(5), time: 5, data: { turn: 1, reason: { kind: 'completed' } } },
    ] as SessionEvent[])

    const { added, listed } = await resumeAndObserve(ctx, remote, id)

    expect(added.length).toBeGreaterThan(0)
    expect(added.map(summary => summary.blank)).toEqual(added.map(() => false))
    expect(listed?.blank).toBe(false)
  })

  it('publish a resumed conversation with its last prompt time from the first frame', async () => {
    const { ctx, memoryCtx, remote, cwd } = await resumeHarness()
    const id = 'session-resumed-recency' as SessionId
    const promptAt = Date.now() + 60_000
    await storeSession(ctx, memoryCtx, id, cwd, [
      ...configurationEvents,
      { type: 'turn/start', seq: SessionSeq(3), time: promptAt, data: { turn: 1 } },
      {
        type: 'user/message', seq: SessionSeq(4), time: promptAt,
        data: createUserMessage({ content: [{ type: 'text', text: 'hello' }], source: { kind: 'user' } }),
        surfaceOp: 'append',
      },
      { type: 'turn/end', seq: SessionSeq(5), time: promptAt + 1, data: { turn: 1, reason: { kind: 'completed' } } },
    ] as SessionEvent[])

    const { added, listed } = await resumeAndObserve(ctx, remote, id)

    expect(added.length).toBeGreaterThan(0)
    expect(added.map(summary => [summary.updatedAt, summary.blank])).toEqual(added.map(() => [promptAt, false]))
    expect(Object.keys(added[0]?.projections?.values ?? {})).toContain('sessionListMetadata')
    expect(Object.keys(added[0]?.projections?.values ?? {})).toEqual(expect.arrayContaining([...ctx.sessionProjections.summaryKeys()]))
    expect(listed?.updatedAt).toBe(promptAt)
    expect(listed?.blank).toBe(false)
  })
})
