/**
 * Session Controller rename delegation through the composed SessionTitleService. The
 * agent factory is a structural stub whose createAgent forwards seed/meta into
 * the real SessionStore, and whose resume never runs (every source here is
 * already attached). Cold-session resolution is the shared `agentFor` path —
 * remote-proxy-cold.spec.ts owns the resume evidence for every unary that rides
 * it, rename included.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { createLiveSession } from '@deepseek-ai/dsh-agent-loop-testkit'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SessionProjectionCache from '@deepseek-ai/dsh-session-projection-cache'
import Storage from '@deepseek-ai/dsh-storage'
import {
  apply as storageJsonApply, Config as storageJsonConfig, inject as storageJsonInject, name as storageJsonName,
} from '@deepseek-ai/dsh-storage-json'
import {
  apply as storageDomainApply, Config as storageDomainConfig, inject as storageDomainInject, name as storageDomainName,
} from '@deepseek-ai/dsh-storage-domain'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import type { Agent, AgentHandle, CreateAgentOptions } from '@deepseek-ai/dsh-agent'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import SessionTitleService from '@deepseek-ai/dsh-session-title'
import type { Session, SessionId } from '@deepseek-ai/dsh-session'
import { createSessionTestRemote, testSessionPersistence } from './test-remote.ts'

const sid = (id: string): SessionId => id as SessionId

function request<P>(payload: P): P {
  return payload
}

async function composed(withTitles = true): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(SessionStore)
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(AgentRegistry)
  if (withTitles) {
    await ctx.plugin(SessionTitleService, { fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 40 })
  }
  // Store-backed structural factory: create builds the session with the
  // forwarded seed/meta (the store validates the balanced prefix) and
  // registers an idle agent stub over it.
  ctx.agents.setFactory({
    createAgent: async (ownerCtx: Context, options: CreateAgentOptions): Promise<AgentHandle> => {
      const session = await createLiveSession(ctx, {
        id: options.sessionId,
        ...options.seed === undefined ? {} : { seed: [...options.seed] },
        ...options.meta === undefined ? {} : { meta: options.meta },
      })
      const agent = { id: session.id, session, status: 'idle', ctx: ownerCtx } as Agent
      await ctx.agents.register(agent)
      return Promise.resolve({ agent, dispose: () => Promise.resolve() })
    },
    resume: () => Promise.reject(new Error('resume must not run: every source is attached')),
    createFromData: () => Promise.reject(new Error('unexpected createFromData')),
  })
  return ctx
}

/** Register one live agent whose log holds `turns` completed turns. */
async function liveAgent(ctx: Context, id: string, turns: number): Promise<Session> {
  const session = await createLiveSession(ctx, { id: sid(id), meta: { cwd: '/proj' } })
  for (let turn = 1; turn <= turns; turn++) {
    session.append('turn/start', { turn })
    session.append('user/message', createUserMessage({
      content: [{ type: 'text', text: `prompt ${String(turn)}` }],
      source: { kind: 'user' },
    }), { surfaceOp: 'append' })
    session.append('turn/end', { turn, reason: { kind: 'completed' } })
  }
  await ctx.agents.register({ id: session.id, session, status: 'idle', ctx } as Agent)
  return session
}

const remote = async (ctx: Context) => await createSessionTestRemote(ctx, { defaultModelSelection: () => ({ provider: 'p', model: 'm' }), cwd: '/tmp' })

const tempRoots: string[] = []
const activeContexts: Context[] = []

afterEach(async () => {
  await Promise.all(activeContexts.splice(0).map(ctx => ctx.fiber.dispose()))
  await Promise.all(tempRoots.splice(0).map(root => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })))
})

async function mountProjectionCache(ctx: Context, root: string): Promise<void> {
  await ctx.plugin(Storage)
  await ctx.plugin({ name: storageJsonName, inject: storageJsonInject, apply: storageJsonApply, Config: storageJsonConfig }, { root })
  await ctx.plugin({ name: storageDomainName, inject: storageDomainInject, apply: storageDomainApply, Config: storageDomainConfig }, { backend: 'json' })
  await ctx.plugin(SessionProjectionCache, { writeEveryEvents: 200, writeIntervalMs: 60_000 })
}

describe('sessions.rename', () => {
  it('accepts through the composed title service: normalized user-source event, echoed seq', async () => {
    const ctx = await composed()
    const source = await liveAgent(ctx, 'session-rename', 1)

    const renamed = await (await remote(ctx)).rename(request({ sessionId: source.id, title: '  new   name  ' }))
    expect(renamed.ok).toBe(true)
    if (!renamed.ok) return
    expect(renamed.value.title).toBe('new name')
    const event = source.snapshotEvents().findLast(item => item.type === 'session/title')
    expect(event?.seq).toBe(renamed.value.seq)
    expect(event?.data).toMatchObject({ title: 'new name', source: { kind: 'user' } })
  })

  it('maps only an empty-normalizing title to title-invalid, with a presentable message', async () => {
    const ctx = await composed()
    const source = await liveAgent(ctx, 'session-rename-bad', 1)

    // U+200B passes a client-side trim gate but normalizes to empty host-side.
    const response = await (await remote(ctx)).rename(request({ sessionId: source.id, title: ' ​ ' }))
    expect(response.ok).toBe(false)
    if (!response.ok) {
      expect(response.error).toMatchObject({
        code: 'session/title-invalid',
        details: { sessionId: source.id },
      })
      // The message renders verbatim in the rename dialog's alert.
      expect(response.error.message).toBe('session title must contain visible characters')
    }
  })

  it('maps a non-validation rename failure (stale session object) to internal, not title-invalid', async () => {
    const ctx = await composed()
    // The registered agent holds a session object from another store: the
    // title service's liveness check throws a plain Error, which must not
    // read as the user's fault.
    const foreign = await composed(false)
    const stale = await liveAgent(foreign, 'session-rename-stale', 1)
    await ctx.agents.register({ id: stale.id, session: stale, status: 'idle', ctx } as Agent)

    const response = await (await remote(ctx)).rename(request({ sessionId: stale.id, title: 'name' }))
    expect(response.ok).toBe(false)
    if (!response.ok) expect(response.error.code).toBe('gateway/internal')
  })

  it('answers internal when the composition mounts no session-title service', async () => {
    const ctx = await composed(false)
    const source = await liveAgent(ctx, 'session-no-titles', 1)

    const response = await (await remote(ctx)).rename(request({ sessionId: source.id, title: 'name' }))
    expect(response.ok).toBe(false)
    if (!response.ok) {
      expect(response.error.code).toBe('gateway/internal')
      expect(response.error.message).toMatch(/mounts no session-title service/)
    }
  })

  it('flushes a renamed blank session and checkpoints its title for cold listing before returning', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-rename-cache-'))
    tempRoots.push(root)
    const ctx = await composed()
    activeContexts.push(ctx)
    await mountProjectionCache(ctx, root)
    const blank = await liveAgent(ctx, 'session-blank-rename', 0)
    const flush = vi.spyOn(ctx.sessions, 'flush')

    const renamed = await (await remote(ctx)).rename(request({ sessionId: blank.id, title: 'RC predecessor sample' }))
    expect(renamed.ok).toBe(true)
    expect(flush).toHaveBeenCalledWith(blank)

    // Simulate an immediate restart into a fresh Host that only opens the
    // persisted projection cache and lists the cold blank session.
    const coldCtx = new Context()
    activeContexts.push(coldCtx)
    await coldCtx.plugin(SessionStore)
    await coldCtx.plugin(PersistedSessionDataService)
    await coldCtx.plugin(SessionProjectionRegistry)
    await coldCtx.plugin(AgentRegistry)
    await coldCtx.plugin(SessionTitleService, { fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 40 })
    await mountProjectionCache(coldCtx, root)
    coldCtx.provide('sessionPersistence', testSessionPersistence(coldCtx, {
      list: () => Promise.resolve([blank.header]),
    }) as never)

    const coldRemote = await remote(coldCtx)
    const listed = await coldRemote.list(request({}))
    expect(listed.ok).toBe(true)
    if (!listed.ok) return
    expect(listed.value.items).toHaveLength(1)
    const [item] = listed.value.items
    expect(item?.sessionId).toBe(blank.id)
    expect(item?.projections?.kind).toBe('cached')
    if (item?.projections?.kind !== 'cached') return
    expect(item.projections.values.title).toBe('RC predecessor sample')
  })

  it('keeps rename successful and logs a warning when projection checkpointing fails', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dsh-rename-cache-fail-'))
    tempRoots.push(root)
    const ctx = await composed()
    activeContexts.push(ctx)
    await mountProjectionCache(ctx, root)
    const blank = await liveAgent(ctx, 'session-blank-rename-fail', 0)
    const warn = vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {})
    vi.spyOn(ctx.sessionProjectionCache, 'write').mockRejectedValue(new Error('disk full'))

    const renamed = await (await remote(ctx)).rename(request({ sessionId: blank.id, title: 'Survives cache error' }))
    expect(renamed.ok).toBe(true)
    if (!renamed.ok) return
    expect(renamed.value.title).toBe('Survives cache error')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('projection checkpoint after renaming'))
  })
})
