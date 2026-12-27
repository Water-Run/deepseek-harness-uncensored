import { publishMemorySession } from '@deepseek-ai/dsh-agent-loop-testkit'
/** The tier a new conversation's initial mode follows, and the sources it may inherit from. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { performance } from 'node:perf_hooks'
import type { Context } from '@deepseek-ai/cordis'
import { z } from 'zod'
import { brandString } from '@deepseek-ai/dsh-brand'
import {
  SESSION_FORMAT_VERSION, type SessionEvent, type SessionHeader, type SessionId,
} from '@deepseek-ai/dsh-session'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type { SessionListMetadata } from '@deepseek-ai/dsh-session-query'
import type { NewConversationDefaultPolicy } from '../src/types.ts'
import { agentOn, contribution, declare, harness, liveRegistries } from './harness.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface PrincipalMap { 'new-conversation-viewer-test': { kind: 'new-conversation-viewer-test' } }
}

const contexts: Context[] = []
afterEach(async () => { for (const ctx of contexts.splice(0)) await ctx.fiber.dispose() })

const factsSchema: z.ZodType<SessionListMetadata> = z.object({
  blank: z.boolean(),
  lastPromptAt: z.number().nullable(),
})

/** The folded list facts a live conversation carries, as one prompt advances them. */
const factsUnit = {
  key: 'sessionListMetadata',
  stateSchema: factsSchema,
  init: () => ({ blank: true, lastPromptAt: null }),
  apply: (state: SessionListMetadata, event: SessionEvent): SessionListMetadata => event.type === 'turn/start'
    ? { blank: false, lastPromptAt: event.time }
    : state,
  wire: { viewSchema: factsSchema, view: state => state },
  stateVersion: 1,
} satisfies ProjectionDefinition<'sessionListMetadata', SessionListMetadata>

/** One corpus header; every field a source rule reads is overridable. */
function record(id: string, header: Partial<SessionHeader> = {}): SessionHeader {
  return {
    version: SESSION_FORMAT_VERSION,
    id: brandString<SessionId>(id),
    createdAt: 1,
    isSeeded: false,
    ...header,
  }
}

/** Cold facts one cached source serves; an absent row serves nothing. */
interface ColdFacts {
  readonly blank: boolean
  readonly lastPromptAt: number | null
  readonly agentPreset?: string | null
}

/** Serve the corpus the registry enumerates, and hand back its setter. */
function corpus(ctx: Context): (headers: readonly SessionHeader[]) => void {
  let current: readonly SessionHeader[] = []
  ctx.provide('sessionQuery', {
    listSessions: () => Promise.resolve(current.map(header => ({ header, live: false, persisted: true }))),
  } as never)
  return (headers) => { current = headers }
}

/** Serve cold facts per record, and hand back the setter that replaces them. */
function coldFacts(ctx: Context): (rows: Record<string, ColdFacts>) => void {
  let current: Record<string, ColdFacts> = {}
  ctx.provide('sessionProjectionCache', {
    cachedSnapshot: (header: SessionHeader) => {
      const row = current[header.id]
      return row === undefined
        ? undefined
        : {
          asOfSeq: 0,
          values: {
            sessionListMetadata: { blank: row.blank, lastPromptAt: row.lastPromptAt },
            agentPreset: row.agentPreset,
          },
        }
    },
  } as never)
  return (rows) => { current = rows }
}

function afterWait() {
  const clock = vi.spyOn(performance, 'now')
  const base = performance.now()
  clock.mockReturnValue(base + 10_000)
  return clock
}

/** Record this Host lifetime's Security first-entry acknowledgement. */
function acknowledge(ctx: Context, sessionId: SessionId): void {
  const challenge = ctx.agentPresets.beginSecurityEntry(sessionId, 'zh')
  const clock = afterWait()
  try { ctx.agentPresets.confirmSecurityEntry(challenge.id, sessionId, challenge.declaration) } finally { clock.mockRestore() }
}

async function setup(extra: Record<string, unknown> = {}) {
  const ctx = await harness({ live: true, config: { default: 'standard', ...extra } })
  contexts.push(ctx)
  await declare(ctx, contribution('standard'))
  await declare(ctx, contribution('writing'))
  return ctx
}

describe('the mode a new conversation starts under', () => {
  it('keeps the deployment default while the tier never inherits', async () => {
    const ctx = await setup()
    corpus(ctx)([record('used', { cwd: '/p', agentPreset: 'writing' })])
    coldFacts(ctx)({ used: { blank: false, lastPromptAt: 10, agentPreset: 'writing' } })
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'standard' })
  })

  it('keeps the deployment default without a corpus to inherit from', async () => {
    const ctx = await setup({ newConversationDefault: 'last-conversation' })
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'standard' })
  })

  it('inherits the newest prompted conversation and refuses every derived or empty source', async () => {
    const ctx = await setup({ newConversationDefault: 'last-conversation' })
    corpus(ctx)([
      record('older', { cwd: '/other', createdAt: 5 }),
      record('newest', { cwd: '/other' }),
      record('blank', { cwd: '/p', createdAt: 100 }),
      record('unprompted', { cwd: '/p', createdAt: 100 }),
      record('child', { cwd: '/p', origin: 'subagent', createdAt: 200 }),
      record('side', { cwd: '/p', parentSession: brandString<SessionId>('older'), createdAt: 300 }),
      record('fork', { cwd: '/p', isSeeded: true, createdAt: 400 }),
      record('no-cwd', { createdAt: 500 }),
      record('unknown', { cwd: '/p', createdAt: 600 }),
      record('no-mode', { cwd: '/p', createdAt: 700 }),
      record('empty-mode', { cwd: '/p', createdAt: 800 }),
    ])
    coldFacts(ctx)({
      older: { blank: false, lastPromptAt: 20, agentPreset: 'writing' },
      newest: { blank: false, lastPromptAt: 50, agentPreset: 'writing' },
      blank: { blank: true, lastPromptAt: null, agentPreset: 'writing' },
      unprompted: { blank: false, lastPromptAt: null, agentPreset: 'writing' },
      child: { blank: false, lastPromptAt: 900, agentPreset: 'writing' },
      side: { blank: false, lastPromptAt: 900, agentPreset: 'writing' },
      fork: { blank: false, lastPromptAt: 900, agentPreset: 'writing' },
      'no-cwd': { blank: false, lastPromptAt: 900, agentPreset: 'writing' },
      'no-mode': { blank: false, lastPromptAt: 900, agentPreset: null },
      'empty-mode': { blank: false, lastPromptAt: 900, agentPreset: '' },
    })
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'writing' })
  })

  it('skips a conversation no source can describe', async () => {
    const ctx = await setup({ newConversationDefault: 'last-conversation' })
    corpus(ctx)([record('opaque', { cwd: '/p', agentPreset: 'writing' })])
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'standard' })
  })

  it('reads a live conversation through the projection registry', async () => {
    const ctx = await setup({ newConversationDefault: 'last-conversation' })
    await ctx.sessionProjections.register(factsUnit)
    const session = publishMemorySession(ctx, brandString<SessionId>('live'), {
      meta: { cwd: '/p', agentPreset: 'writing', createdAt: 1 },
    })
    session.append('turn/start', { turn: 1 })
    corpus(ctx)([session.header])
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'writing' })
  })

  it('keeps a preset the caller named', async () => {
    const ctx = await setup({ newConversationDefault: 'last-conversation' })
    corpus(ctx)([record('used', { cwd: '/p' })])
    coldFacts(ctx)({ used: { blank: false, lastPromptAt: 10, agentPreset: 'writing' } })
    expect(await ctx.agentPresets.resolveNewConversation('/p', 'standard')).toEqual({ id: 'standard' })
  })

  it('inherits only inside the project the new conversation joins', async () => {
    const ctx = await setup({ newConversationDefault: 'last-conversation-in-workspace' })
    corpus(ctx)([
      record('elsewhere', { cwd: '/other' }),
      record('here', { cwd: '/p' }),
    ])
    coldFacts(ctx)({
      elsewhere: { blank: false, lastPromptAt: 90, agentPreset: 'writing' },
      here: { blank: false, lastPromptAt: 40, agentPreset: 'writing' },
    })
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'writing' })
  })

  it('admits a workspace member whose stored directory spells the project differently', async () => {
    const ctx = await setup({ newConversationDefault: 'last-conversation-in-workspace' })
    corpus(ctx)([record('member', { cwd: '/p/./spelled-differently' })])
    coldFacts(ctx)({ member: { blank: false, lastPromptAt: 40, agentPreset: 'writing' } })
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'standard' })
    const project = brandString<WorkspaceId>('project')
    ctx.provide('workspaceRegistry', {
      list: () => [{ id: project, sessionIds: [brandString<SessionId>('member')] }],
    } as never)
    expect(await ctx.agentPresets.resolveNewConversation('/p', undefined, project)).toEqual({ id: 'writing' })
  })

  it('keeps a mode inside its own project when two projects and an ungrouped draft share a directory', async () => {
    const ctx = await setup({ newConversationDefault: 'last-conversation-in-workspace' })
    const first = brandString<WorkspaceId>('first')
    const second = brandString<WorkspaceId>('second')
    corpus(ctx)([record('member', { cwd: '/p' })])
    coldFacts(ctx)({ member: { blank: false, lastPromptAt: 40, agentPreset: 'writing' } })
    ctx.provide('workspaceRegistry', {
      list: () => [{ id: first, sessionIds: [brandString<SessionId>('member')] }, { id: second, sessionIds: [] }],
    } as never)
    expect(await ctx.agentPresets.resolveNewConversation('/p', undefined, first)).toEqual({ id: 'writing' })
    expect(await ctx.agentPresets.resolveNewConversation('/p', undefined, second)).toEqual({ id: 'standard' })
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'standard' })
  })

  it('falls back to the deployment default when the inherited mode cannot start a conversation', async () => {
    const ctx = await setup({
      newConversationDefault: 'last-conversation',
      requireSecurityEntryAcknowledgement: true,
      securityEntryPreset: 'security',
    })
    await declare(ctx, contribution('security'))
    await declare(ctx, { id: 'broken', plugins: [{ name: 'missing-preset-plugin-for-test' }] })
    const setCorpus = corpus(ctx)
    const setFacts = coldFacts(ctx)

    setCorpus([record('retired', { cwd: '/p' })])
    setFacts({ retired: { blank: false, lastPromptAt: 10, agentPreset: 'retired' } })
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'standard' })

    setCorpus([record('broken', { cwd: '/p' })])
    setFacts({ broken: { blank: false, lastPromptAt: 10, agentPreset: 'broken' } })
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'standard' })

    setCorpus([record('guarded', { cwd: '/p' })])
    setFacts({ guarded: { blank: false, lastPromptAt: 10, agentPreset: 'security' } })
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'standard' })

    acknowledge(ctx, (await agentOn(ctx, 'acknowledge-first-entry')).id)
    expect(await ctx.agentPresets.resolveNewConversation('/p')).toEqual({ id: 'security' })
  })
})

describe('the new-conversation default preference', () => {
  it('reports the configured tier and commits an owner change through the settings document', async () => {
    const ctx = await setup()
    expect(ctx.agentPresets.newConversationDefaultPolicy()).toEqual({ mode: 'always-default' })
    const live = liveRegistries.get(ctx)!
    const update = vi.fn(async (_ns: string, patch: Record<string, unknown>) => { await live.update(patch) })
    ctx.provide('settings', { configure: () => () => {}, update } as never)
    const seen: NewConversationDefaultPolicy[] = []
    ctx.on('agent-preset/new-conversation-default', (policy) => { seen.push(policy) })

    expect(await ctx.agentPresets.setNewConversationDefault('last-conversation'))
      .toEqual({ mode: 'last-conversation' })
    expect(update).toHaveBeenCalledWith('agent-preset-registry', { newConversationDefault: 'last-conversation' })
    expect(seen).toEqual([{ mode: 'last-conversation' }])
    expect(ctx.agentPresets.newConversationDefaultPolicy()).toEqual({ mode: 'last-conversation' })
  })

  it('answers the committed tier even when an observer fails', async () => {
    const ctx = await setup()
    const warn = vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
    ctx.on('agent-preset/new-conversation-default', () => { throw new Error('observer refused') })
    expect(await ctx.agentPresets.setNewConversationDefault('last-conversation'))
      .toEqual({ mode: 'last-conversation' })
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('applies the tier to this launch when the document cannot be written', async () => {
    const ctx = await setup()
    ctx.provide('settings', {
      configure: () => () => {},
      update: async () => { throw new Error('read-only profile') },
    } as never)
    const warn = vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
    expect(await ctx.agentPresets.setNewConversationDefault('last-conversation-in-workspace'))
      .toEqual({ mode: 'last-conversation-in-workspace' })
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('refuses a tier change from a delegated principal', async () => {
    const ctx = await setup()
    const invocation = {
      request: { namespace: 'agentPresets', method: 'setNewConversationDefault', args: {} }, service: 'agentPresets',
      peer: {
        id: 'new-conversation-viewer', ctx, principal: { kind: 'new-conversation-viewer-test' }, interactions: 'answer',
        signal: new AbortController().signal, dispose: async () => {},
      },
      signal: new AbortController().signal,
      uplink: <In>(): AsyncIterable<In> => ({ [Symbol.asyncIterator]: () => ({ next: async () => ({ done: true, value: undefined }) }) }),
    }
    const guest = ctx.extend({ invocation }).agentPresets
    await expect(guest.setNewConversationDefault('last-conversation')).rejects.toThrow()
    expect(ctx.agentPresets.newConversationDefaultPolicy()).toEqual({ mode: 'always-default' })
  })
})
