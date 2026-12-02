/** Native aside behavior through real AgentLoop sessions and persisted event records. */
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { SessionId } from '@deepseek-ai/dsh-session'
import { SessionLogOffset } from '@deepseek-ai/dsh-session'
import { buildForkSeed } from '@deepseek-ai/dsh-session/fork'
import { sideIdentity } from '../src/aside-context.ts'
import { latestCompletedPrefixBoundary } from '../src/commands.ts'
import { ReasoningEffortId, createUserMessage } from '@deepseek-ai/dsh-llm'
import { MockAdapter, textResponse, toolCallResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import { installAsideContext } from '../src/aside-context.ts'
import { quickQuestionContext } from '../src/aside-question-context.ts'
import { ApiSessionAgentController } from '../src/agent.ts'
import { SessionAsideController } from '../src/asides.ts'
import { createSessionTestRemote } from './test-remote.ts'

const prompt = (text: string) => createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } })

async function fixture(ctx: Context, withPermissions = true, model: 'plain' | 'reasoning' = 'reasoning') {
  await mountAgentLoopTestDependencies(ctx)
  const harness = await mountAgentLoopTestHarness(ctx)
  const script: ConstructorParameters<typeof MockAdapter>[0] = Array.from({ length: 8 }, () => textResponse('fixture reply'))
  const adapter = new MockAdapter(script, model === 'plain' ? undefined : {
    efforts: ['off', 'low', 'high', 'max'].map(id => ({ id: ReasoningEffortId(id), name: id })),
    defaultEffort: ReasoningEffortId('high'),
  })
  ctx.llm.registerAdapter(['mock'], adapter)
  ctx.provide('workspaceRegistry', { list: () => [], archivedSessionIds: [] } as never)
  const pinnedPresets: Array<{ sessionId: string; preset: string }> = []
  if (withPermissions) ctx.provide('permissionPresets', {
    set: (session: { header: { id: string } }, preset: string) => { pinnedPresets.push({ sessionId: session.header.id, preset }) },
  } as never)
  await createSessionTestRemote(ctx, { defaultModelSelection: () => ({ provider: 'mock', model: 'mock' }), cwd: '/tmp' })
  let btwEffort = 'low'
  let clearOnClose = false
  const agents = new ApiSessionAgentController(ctx, { sideContextBytes: 65536, btwContextBytes: 8192 })
  const controller = new SessionAsideController(
    ctx,
    agents,
    () => btwEffort,
    512,
    () => clearOnClose,
  )
  ctx.effect(() => () => controller.close())
  const parent = await harness.create(SessionId('parent'), { provider: 'mock', model: 'mock' })
  return { parent, adapter, controller, agents, script, pinnedPresets,
    setBtwEffort: (effort: string) => { btwEffort = effort }, setClearOnClose: (value: boolean) => { clearOnClose = value } }
}

describe('native side conversations', () => {
  it.each(['side', 'btw'] as const)('does not publish a %s when its parent checkpoint fails', async (kind) => {
    const ctx = new Context()
    try {
      const { parent, controller, adapter } = await fixture(ctx)
      const failure = new Error('parent checkpoint unavailable')
      const flush = vi.spyOn(ctx.sessions, 'flush').mockRejectedValueOnce(failure)
      const before = ctx.agents.list().map(agent => agent.id)
      await expect(controller.open({ sessionId: parent.id, kind })).rejects.toBe(failure)
      expect(flush).toHaveBeenCalledWith(parent.session)
      expect(ctx.agents.list().map(agent => agent.id)).toEqual(before)
      expect(adapter.requests).toHaveLength(0)
    } finally { await ctx.fiber.dispose() }
  })

  it('preserves side history on close by default, then starts a truly fresh context on manual clear', async () => {
    const ctx = new Context()
    try {
      const { parent, controller, adapter, script } = await fixture(ctx)
      parent.followup(prompt('MAIN_BACKGROUND_742'))
      await parent.whenIdle()
      const opened = await controller.open({ sessionId: parent.id, kind: 'side' })
      const original = ctx.agents.get(opened.sessionId)!
      original.model.select({ provider: 'mock', model: 'mock', reasoningEffort: ReasoningEffortId('max') })
      original.session.append('sandbox/mode', { mode: 'read-only' })
      original.session.append('approval/policy', { policy: 'ask' })
      script[0] = textResponse('OLD_SIDE_SECRET_281')
      original.followup(prompt('OLD_SIDE_QUESTION_931'))
      await original.whenIdle()
      const beforeClose = original.session.snapshotEvents()
      expect((await controller.reset({ sessionId: original.id, cause: 'close' })).sessionId).toBe(original.id)
      expect(original.session.snapshotEvents()).toEqual(beforeClose)
      const mainBefore = parent.session.snapshotEvents()
      const fresh = await controller.reset({ sessionId: original.id, cause: 'manual' })
      expect(fresh.sessionId).not.toBe(original.id)
      expect(ctx.agents.get(original.id)).toBeUndefined()
      const child = ctx.agents.get(fresh.sessionId)!
      expect(child.session.inheritedEventCount).toBe(0)
      expect(child.session.snapshotEvents().findLast(event => event.type === 'sandbox/mode')?.data).toEqual({ mode: 'read-only' })
      expect(child.session.snapshotEvents().findLast(event => event.type === 'approval/policy')?.data).toEqual({ policy: 'ask' })
      child.followup(prompt('FRESH_SIDE_QUESTION_621'))
      await child.whenIdle()
      const request = JSON.stringify(adapter.requests.at(-1))
      expect(request).toContain('MAIN_BACKGROUND_742')
      expect(request).toContain('FRESH_SIDE_QUESTION_621')
      expect(request).not.toContain('OLD_SIDE_SECRET_281')
      expect(request).not.toContain('OLD_SIDE_QUESTION_931')
      await expect(JSON.stringify(adapter.requests.at(-1)?.messages.map(message => ({ role: message.role, content: message.content })), null, 2) + '\n')
        .toMatchFileSnapshot('./expected/side-cleared-request.json')
      expect(String(adapter.requests.at(-1)?.reasoningEffort)).toBe('max')
      expect(parent.session.snapshotEvents()).toEqual(mainBefore)
      expect((await controller.open({ sessionId: parent.id, kind: 'side' })).sessionId).toBe(child.id)
    } finally { await ctx.fiber.dispose() }
  })

  it('clears only native side conversations and honors the live auto-clear setting', async () => {
    const ctx = new Context()
    try {
      const { parent, controller, setClearOnClose } = await fixture(ctx)
      await expect(controller.reset({ sessionId: parent.id, cause: 'manual' })).rejects.toMatchObject({ code: 'gateway/bad-request' })
      const btw = await controller.open({ sessionId: parent.id, kind: 'btw' })
      await expect(controller.reset({ sessionId: btw.sessionId, cause: 'manual' })).rejects.toMatchObject({ code: 'gateway/bad-request' })
      const side = await controller.open({ sessionId: parent.id, kind: 'side' })
      setClearOnClose(true)
      const next = await controller.reset({ sessionId: side.sessionId, cause: 'close' })
      expect(next.sessionId).not.toBe(side.sessionId)
      setClearOnClose(false)
      expect(await controller.reset({ sessionId: next.sessionId, cause: 'close' })).toEqual({ sessionId: next.sessionId })
      expect(ctx.agents.get(btw.sessionId)).toBeDefined()
    } finally { await ctx.fiber.dispose() }
  })

  it('cancels an in-flight side answer and its queued input before publishing the new context', async () => {
    const ctx = new Context()
    try {
      const { parent, controller, adapter, script } = await fixture(ctx)
      const side = await controller.open({ sessionId: parent.id, kind: 'side' })
      const old = ctx.agents.get(side.sessionId)!
      script[0] = 'hang'
      old.followup(prompt('CANCELLED_SIDE_511'))
      await vi.waitFor(() => { expect(adapter.requests).toHaveLength(1) })
      old.followup(prompt('QUEUED_SIDE_382'))
      const fresh = await controller.reset({ sessionId: side.sessionId, cause: 'manual' })
      expect(adapter.requests[0]?.signal?.aborted).toBe(true)
      expect(old.inbox.nextTurn).toHaveLength(0)
      expect(ctx.agents.get(side.sessionId)).toBeUndefined()
      const child = ctx.agents.get(fresh.sessionId)!
      child.followup(prompt('NEW_SIDE_851'))
      await child.whenIdle()
      expect(JSON.stringify(adapter.requests.at(-1))).not.toMatch(/CANCELLED_SIDE_511|QUEUED_SIDE_382/u)
    } finally { await ctx.fiber.dispose() }
  })

  it('lets the main reader see only the current side generation after clearing', async () => {
    const ctx = new Context()
    try {
      const { parent, controller, script } = await fixture(ctx)
      await installAsideContext(parent.ctx, parent, { sideContextBytes: 65536, btwContextBytes: 8192 })
      const opened = await controller.open({ sessionId: parent.id, kind: 'side' })
      const side = ctx.agents.get(opened.sessionId)!
      side.followup(prompt('OLD_READER_DETAIL_862'))
      await side.whenIdle()
      await controller.reset({ sessionId: side.id, cause: 'manual' })
      script[0] = toolCallResponse('after-clear-reader', 'read_side_context', {})
      parent.followup(prompt('read the current side'))
      await parent.whenIdle()
      const result = parent.session.snapshotEvents().findLast(event => event.type === 'tool/result')
      expect(JSON.stringify(result)).toContain('no completed messages yet')
      expect(JSON.stringify(result)).not.toContain('OLD_READER_DETAIL_862')
    } finally { await ctx.fiber.dispose() }
  })

  it('reports an old inherited prefix without deleting the side conversation’s own history', async () => {
    const ctx = new Context()
    try {
      const { parent, controller, agents } = await fixture(ctx)
      parent.followup(prompt('legacy main message'))
      await parent.whenIdle()
      const events = parent.session.snapshotEvents()
      const boundary = latestCompletedPrefixBoundary(events)
      if (boundary === undefined) throw new Error('Missing fixture turn')
      const composition = await agents.composeAgent(undefined)
      const side = await agents.createOwned({ sessionId: sideIdentity(parent.id),
        seed: buildForkSeed(events, boundary), inheritedEventCount: SessionLogOffset(boundary + 1),
        meta: { parentSession: parent.id, isSeeded: true }, agentOptions: { provider: 'mock', model: 'mock' }, setup: composition.setup })
      side.followup(prompt('legacy side message'))
      await side.whenIdle()
      const before = side.session.snapshotEvents()
      const opened = await controller.open({ sessionId: parent.id, kind: 'side' })
      expect(opened.inheritedEventCount).toBe(boundary + 1)
      expect(side.session.snapshotEvents()).toEqual(before)
      expect(JSON.stringify(before.slice(opened.inheritedEventCount))).toContain('legacy side message')
    } finally { await ctx.fiber.dispose() }
  })
  it('preserves the main conversation permission knobs without copying its transcript', async () => {
    const ctx = new Context()
    try {
      const { parent, controller } = await fixture(ctx)
      parent.session.append('sandbox/mode', { mode: 'read-only' })
      parent.session.append('approval/policy', { policy: 'ask' })
      const { sessionId } = await controller.open({ sessionId: parent.id, kind: 'side' })
      const child = ctx.agents.get(sessionId)!
      expect(child.session.inheritedEventCount).toBe(0)
      expect(child.session.snapshotEvents().findLast(event => event.type === 'sandbox/mode')?.data).toEqual({ mode: 'read-only' })
      expect(child.session.snapshotEvents().findLast(event => event.type === 'approval/policy')?.data).toEqual({ policy: 'ask' })
    } finally { await ctx.fiber.dispose() }
  })

  it('refuses a quick question when read-only permission enforcement is unavailable', async () => {
    const ctx = new Context()
    try {
      const { parent, controller, adapter } = await fixture(ctx, false)
      await expect(controller.open({ sessionId: parent.id, kind: 'btw' })).rejects.toThrow('requires read-only permission enforcement')
      expect(adapter.requests).toHaveLength(0)
    } finally { await ctx.fiber.dispose() }
  })
  it('lets the main Agent explicitly read its independent side and records the read result', async () => {
    const ctx = new Context()
    try {
      const { parent, adapter, controller, script } = await fixture(ctx)
      await installAsideContext(parent.ctx, parent, { sideContextBytes: 65536, btwContextBytes: 8192 })
      parent.followup(prompt('main task'))
      await parent.whenIdle()
      const opened = await controller.open({ sessionId: parent.id, kind: 'side' })
      const child = ctx.agents.get(opened.sessionId)!
      expect(child.session.inheritedEventCount).toBe(0)
      expect(child.session.snapshotEvents().some(event => event.type === 'user/message')).toBe(false)
      script[0] = textResponse('side-only detail 472')
      child.followup(prompt('independent question'))
      await child.whenIdle()
      expect(JSON.stringify(parent.session.snapshotEvents())).not.toContain('side-only detail 472')
      script[0] = toolCallResponse('read-side', 'read_side_context', {})
      parent.followup(prompt('Read the side conversation'))
      await parent.whenIdle()
      expect(JSON.stringify(adapter.requests.at(-1))).toContain('side-only detail 472')
      expect(JSON.stringify(parent.session.snapshotEvents().filter(event => event.type === 'tool/result'))).toContain('side-only detail 472')
    } finally { await ctx.fiber.dispose() }
  })
  it('refreshes completed main progress before every side request while retaining side history', async () => {
    const ctx = new Context()
    try {
      const { parent, adapter, controller } = await fixture(ctx)
      parent.followup(prompt('initial main background'))
      await parent.whenIdle()
      const opened = await controller.open({ sessionId: parent.id, kind: 'side' })
      const child = ctx.agents.get(opened.sessionId)!
      child.followup(prompt('first side question'))
      await child.whenIdle()
      parent.followup(prompt('main update after side opened'))
      await parent.whenIdle()
      parent.inbox.append('next-turn', prompt('unfinished main instruction'))
      const mainBeforeSide = parent.session.snapshotEvents()
      expect(await controller.open({ sessionId: parent.id, kind: 'side' })).toEqual(opened)
      child.followup(prompt('what changed on the main task?'))
      await child.whenIdle()
      const current = JSON.stringify(adapter.requests.at(-1))
      expect(current).toContain('initial main background')
      expect(current).toContain('first side question')
      expect(current).toContain('main update after side opened')
      expect(current).toContain('completed background context')
      expect(current).not.toContain('unfinished main instruction')
      expect(JSON.stringify(child.session.snapshotEvents())).toContain('main update after side opened')
      expect(parent.session.snapshotEvents()).toEqual(mainBeforeSide)
    } finally { await ctx.fiber.dispose() }
  })

  it('starts independently, reads completed context, excludes queued work and resumes its own history', async () => {
    const ctx = new Context()
    try {
      const { parent, adapter, controller } = await fixture(ctx)
      parent.followup(prompt('parent background'))
      await parent.whenIdle()
      parent.inbox.append('next-turn', prompt('parent queued work'))
      const original = parent.session.snapshotEvents()
      const [one, concurrent] = await Promise.all([controller.open({ sessionId: parent.id, kind: 'side' }), controller.open({ sessionId: parent.id, kind: 'side' })])
      expect(concurrent).toEqual(one)
      const child = ctx.agents.get(one.sessionId)!
      expect(adapter.requests).toHaveLength(1)
      expect(child.inbox.nextStep).toHaveLength(0)
      child.followup(prompt('side question one'))
      await child.whenIdle()
      const first = JSON.stringify(adapter.requests.at(-1))
      expect(first).toContain('parent background')
      expect(first).toContain('This is an independent side conversation')
      expect(first).not.toContain('parent queued work')
      // A new owner simulates reopening after the UI controller was replaced.
      const owner = new ApiSessionAgentController(ctx, { sideContextBytes: 65536, btwContextBytes: 8192 })
      const resume = vi.spyOn(owner, 'resolveAgent')
      const reopened = new SessionAsideController(
        ctx,
        owner,
        () => 'low',
        512,
        () => false,
      )
      try {
        expect(await reopened.open({ sessionId: parent.id, kind: 'side' })).toEqual(one)
        expect(resume).not.toHaveBeenCalled()
        expect(child.inbox.nextStep).toHaveLength(0)
        child.followup(prompt('side question two'))
        await child.whenIdle()
        expect(JSON.stringify(adapter.requests.at(-1)?.messages)).toContain('side question one')
        expect(child.session.snapshotEvents().filter(event => event.type === 'user/message' && event.data.source.kind === 'user')).toHaveLength(2)
        expect(JSON.stringify(child.session.deriveMessages()).match(/This is an independent side conversation/gu)).toHaveLength(1)
        expect(parent.session.snapshotEvents()).toEqual(original)
      } finally { await reopened.close() }
    } finally { await ctx.fiber.dispose() }
  })

  it('opens before a completed turn and keeps its system context after inbox cancellation', async () => {
    const ctx = new Context()
    try {
      const { parent, adapter, controller } = await fixture(ctx)
      const created = await controller.open({ sessionId: parent.id, kind: 'side' })
      const child = ctx.agents.get(created.sessionId)!
      child.inbox.clear()
      expect(child.inbox.nextStep).toHaveLength(0)
      expect(await controller.open({ sessionId: parent.id, kind: 'side' })).toEqual(created)
      expect(child.inbox.nextStep).toHaveLength(0)
      expect(adapter.requests).toHaveLength(0)
      child.followup(prompt('question after cancellation'))
      await child.whenIdle()
      expect(JSON.stringify(adapter.requests.at(-1))).toContain('This is an independent side conversation')
      // The context note arrives as a runtime-context message; the child owns one real user turn.
      expect(child.session.deriveMessages()
        .filter(message => message.role === 'user' && 'source' in message && message.source?.kind === 'user'))
        .toHaveLength(1)
    } finally { await ctx.fiber.dispose() }
  })

  it('answers a quick question on a model without reasoning settings', async () => {
    const ctx = new Context()
    try {
      const { parent, adapter, controller } = await fixture(ctx, true, 'plain')
      parent.followup(prompt('Write the opening scene'))
      await parent.whenIdle()
      const { sessionId } = await controller.open({ sessionId: parent.id, kind: 'btw' })
      const question = ctx.agents.get(sessionId)!
      question.followup(prompt('Which part is ready?'))
      await question.whenIdle()
      expect(question.session.snapshotEvents().findLast(event => event.type === 'turn/end')?.data.reason).toEqual({ kind: 'completed' })
      expect(adapter.requests).toHaveLength(2)
      expect(adapter.requests.at(-1)?.reasoningEffort).toBeUndefined()
      expect(adapter.requests.at(-1)?.maxTokens).toBe(512)
    } finally { await ctx.fiber.dispose() }
  })

  it('creates a fresh btw every time with only the bounded parent progress snapshot', async () => {
    const ctx = new Context()
    try {
      const { parent, adapter, controller } = await fixture(ctx)
      parent.followup(prompt('parent secret marker'))
      await parent.whenIdle()
      parent.session.append('todo/write', { todos: Array.from({ length: 40 }, (_, index) => ({
        content: `Chapter ${index} ${'📘'.repeat(230)}`, status: 'pending',
      })) })
      using observed = await ctx.sessionQuery.observeSession(parent.id)
      const progress = quickQuestionContext(parent.id, observed.events, 8192)
      expect(Buffer.byteLength(progress)).toBeLessThanOrEqual(8192)
      const first = await controller.open({ sessionId: parent.id, kind: 'btw' })
      const child = ctx.agents.get(first.sessionId)!
      child.followup(prompt('first btw marker'))
      await child.whenIdle()
      // The parent's work arrives as a labeled, bounded snapshot — not as
      // conversation turns the quick question could continue.
      const firstRequest = JSON.stringify(adapter.requests.at(-1))
      expect(firstRequest).toContain(JSON.stringify(progress).slice(1, -1))
      expect(firstRequest).toContain('progress snapshot')
      expect(firstRequest).toContain('parent secret marker')
      expect(firstRequest).toContain('at most three short sentences')
      expect(firstRequest).toContain('no follow-up questions')
      // The snapshot arrives as a runtime-context message; the child owns one real user turn.
      expect(child.session.deriveMessages()
        .filter(message => message.role === 'user' && 'source' in message && message.source?.kind === 'user'))
        .toHaveLength(1)
      parent.session.append('todo/write', { todos: [] })
      const second = await controller.open({ sessionId: parent.id, kind: 'btw' })
      expect(second.sessionId).not.toBe(first.sessionId)
      const fresh = ctx.agents.get(second.sessionId)!
      fresh.followup(prompt('second btw marker'))
      await fresh.whenIdle()
      const messages = JSON.stringify(adapter.requests.at(-1)?.messages)
      expect(messages).not.toContain('first btw marker')
      expect(messages).not.toContain('Current todos')
      expect(messages).toContain('second btw marker')
      await controller.close()
      await expect(controller.open({ sessionId: parent.id, kind: 'btw' })).rejects.toMatchObject({ code: 'gateway/internal' })
    } finally { await ctx.fiber.dispose() }
  })

  it('pins a quick question to the read-only preset and leaves a side question alone', async () => {
    const ctx = new Context()
    try {
      const { parent, controller, pinnedPresets } = await fixture(ctx)
      const btw = await controller.open({ sessionId: parent.id, kind: 'btw' })
      expect(pinnedPresets).toEqual([{ sessionId: String(btw.sessionId), preset: 'read-only' }])
      const side = await controller.open({ sessionId: parent.id, kind: 'side' })
      expect(pinnedPresets).toHaveLength(1)
      expect(pinnedPresets.some(entry => entry.sessionId === String(side.sessionId))).toBe(false)
    } finally { await ctx.fiber.dispose() }
  })

  it('answers a progress question from the in-flight parent turn', async () => {
    const ctx = new Context()
    try {
      const { parent, adapter, controller } = await fixture(ctx)
      parent.followup(prompt('把索引重建完'))
      await parent.whenIdle()
      const opened = await controller.open({ sessionId: parent.id, kind: 'btw' })
      const child = ctx.agents.get(opened.sessionId)!
      child.followup(prompt('进度如何'))
      await child.whenIdle()
      const request = JSON.stringify(adapter.requests.at(-1))
      expect(request).toContain('progress snapshot')
      expect(request).toContain('Status: idle')
      expect(request).toContain('Latest user request: 把索引重建完')
      expect(request).toContain('fixture reply')
    } finally { await ctx.fiber.dispose() }
  })

  it('uses the configured quick-question level while a side question follows the main conversation', async () => {
    const ctx = new Context()
    try {
      const { parent, adapter, controller, setBtwEffort } = await fixture(ctx)
      parent.followup(prompt('main work'))
      await parent.whenIdle()
      const mainEffort = String(adapter.requests.at(-1)?.reasoningEffort)
      const btw = await controller.open({ sessionId: parent.id, kind: 'btw' })
      ctx.agents.get(btw.sessionId)!.followup(prompt('进度如何'))
      await ctx.agents.get(btw.sessionId)!.whenIdle()
      expect(String(adapter.requests.at(-1)?.reasoningEffort)).toBe('low')
      expect(adapter.requests.at(-1)?.maxTokens).toBe(512)
      const side = await controller.open({ sessionId: parent.id, kind: 'side' })
      ctx.agents.get(side.sessionId)!.followup(prompt('side question'))
      await ctx.agents.get(side.sessionId)!.whenIdle()
      // The side question keeps the main conversation's own effective level
      // (the model default here), never the quick question's override.
      expect(String(adapter.requests.at(-1)?.reasoningEffort)).toBe(mainEffort)
      expect(adapter.requests.at(-1)?.maxTokens).toBeUndefined()
      setBtwEffort('max')
      const second = await controller.open({ sessionId: parent.id, kind: 'btw' })
      ctx.agents.get(second.sessionId)!.followup(prompt('再来一次'))
      await ctx.agents.get(second.sessionId)!.whenIdle()
      expect(String(adapter.requests.at(-1)?.reasoningEffort)).toBe('max')
    } finally { await ctx.fiber.dispose() }
  })
})
