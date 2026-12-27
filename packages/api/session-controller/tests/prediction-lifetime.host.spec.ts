/** Side-composer predictions retain the observed main transcript until the model request settles. */
import { Context } from '@deepseek-ai/cordis'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { ReasoningEffortId, createUserMessage } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { expect, it, vi } from 'vitest'
import { MockAdapter, textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import SessionController from '../src/index.ts'
import { createSessionTestController } from './test-remote.ts'

it('releases the main observation after a side prediction finishes, including its stream cleanup', async () => {
  const ctx = new Context()
  const release: PromiseWithResolvers<void> = Promise.withResolvers()
  const entered: PromiseWithResolvers<void> = Promise.withResolvers()
  const disposed = vi.fn()
  let settled: Promise<unknown> | undefined
  try {
    await mountAgentLoopTestDependencies(ctx)
    const harness = await mountAgentLoopTestHarness(ctx)
    ctx.llm.registerAdapter(['mock'], new MockAdapter([textResponse('Main answer')]))
    ctx.provide('workspaceRegistry', { list: () => [], archivedSessionIds: [] } as never)
    const controller = await createSessionTestController(ctx, {
      defaultModelSelection: () => ({ provider: 'mock', model: 'mock' }), cwd: '/prediction-fixture',
    })
    const parent = await harness.create(SessionId('prediction-parent'), { provider: 'mock', model: 'mock' })
    parent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'Main request' }] }))
    await parent.whenIdle()
    const side = await controller.aside({ sessionId: parent.id, kind: 'side' })
    const observe = ctx.sessionQuery.observeSession.bind(ctx.sessionQuery)
    vi.spyOn(ctx.sessionQuery, 'observeSession').mockImplementation(async (id, options) => {
      const observation = await observe(id, options)
      if (id !== parent.id) return observation
      return {
        data: observation.data, source: observation.source, header: observation.header, events: observation.events,
        cursor: observation.cursor, inheritedEventCount: observation.inheritedEventCount,
        ...observation.projections === undefined ? {} : { projections: observation.projections },
        retain: () => observation.retain(),
        [Symbol.dispose]: () => { disposed(); observation[Symbol.dispose]() },
      }
    })
    let cleaned = false
    vi.spyOn(ctx.llm, 'stream').mockImplementation(async function* () {
      try {
        entered.resolve()
        await release.promise
        expect(disposed).not.toHaveBeenCalled()
        yield { type: 'text-delta', index: 0, text: ' next' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      } finally { cleaned = true }
    })
    const prediction = controller.predict({ sessionId: side.sessionId, draft: 'Explain', revision: 1, locale: 'en' }, new AbortController().signal)
    settled = prediction.then(value => ({ value }), (error: unknown) => ({ error }))
    await Promise.race([entered.promise, settled.then((outcome) => { throw new Error('Prediction ended before model entry: ' + JSON.stringify(outcome)) })])
    expect(disposed).not.toHaveBeenCalled()
    release.resolve()
    await expect(prediction).resolves.toEqual({ revision: 1, suggestion: ' next' })
    expect(cleaned).toBe(true)
    expect(disposed).toHaveBeenCalledOnce()
  } finally {
    release.resolve()
    await settled
    vi.restoreAllMocks()
    await ctx.fiber.dispose()
  }
})

it('keeps loader-resolved live settings and enforces its UTF-8 draft budget before looking up a Session', async () => {
  const ctx = new Context()
  try {
    const controller = new SessionController(ctx, SessionController.Config({ predictionDraftBytes: 3 }))
    const signal = new AbortController().signal
    const sessionId = SessionId('prediction-draft')
    for (const [draft, revision] of [['A', -1], ['B', 1.5], ['?', 2], ['。', 3], ['中文', 4]] as const) {
      await expect(controller.predict({ sessionId, revision, draft }, signal)).resolves.toEqual({ revision, suggestion: '' })
    }
  } finally { await ctx.fiber.dispose() }
})

it('predicts only for a live, allowed conversation and requests no reasoning when the model supports it', async () => {
  const ctx = new Context()
  try {
    await mountAgentLoopTestDependencies(ctx)
    const harness = await mountAgentLoopTestHarness(ctx)
    const adapter = new MockAdapter([textResponse('Explain the change')], {
      efforts: [{ id: ReasoningEffortId('off'), name: 'Off' }, { id: ReasoningEffortId('high'), name: 'High' }],
      defaultEffort: ReasoningEffortId('high'),
    })
    ctx.llm.registerAdapter(['mock'], adapter)
    const archivedSessionIds: SessionId[] = []
    ctx.provide('workspaceRegistry', { list: () => [], archivedSessionIds } as never)
    const controller = await createSessionTestController(ctx, {
      defaultModelSelection: () => ({ provider: 'mock', model: 'mock' }), cwd: '/prediction-fixture',
    })
    const sessionId = SessionId('prediction-main')
    const predict = (draft: string, id = sessionId) => controller.predict(
      { sessionId: id, revision: 1, draft }, new AbortController().signal,
    )
    const empty = { revision: 1, suggestion: '' }
    await expect(predict('Explain')).resolves.toEqual(empty)
    const main = await harness.create(sessionId, { provider: 'mock', model: 'mock' })
    await expect(predict('  ')).resolves.toEqual(empty)
    archivedSessionIds.push(sessionId)
    await expect(predict('Explain')).resolves.toEqual(empty)
    archivedSessionIds.pop()
    vi.spyOn(main.model, 'current').mockReturnValueOnce(undefined)
    await expect(predict('Explain')).resolves.toEqual(empty)
    const side = await controller.aside({ sessionId, kind: 'side' })
    const allows = vi.spyOn(ctx.remoteAccess, 'allows').mockReturnValueOnce(false)
    const observe = vi.spyOn(ctx.sessionQuery, 'observeSession')
    await expect(predict('Explain', side.sessionId)).resolves.toEqual(empty)
    expect(allows).toHaveBeenCalledWith({ kind: 'session', id: sessionId })
    expect(observe).not.toHaveBeenCalled()
    expect(adapter.requests).toHaveLength(0)
    await expect(predict('Explain')).resolves.toEqual({ revision: 1, suggestion: ' the change' })
    expect(adapter.requests).toHaveLength(1)
    expect(adapter.requests[0]).toMatchObject({ reasoningEffort: 'off', sessionId })
  } finally {
    vi.restoreAllMocks()
    await ctx.fiber.dispose()
  }
})
