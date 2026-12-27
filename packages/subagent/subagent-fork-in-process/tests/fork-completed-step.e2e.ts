/** A real child request can answer from an earlier tool result in the parent's unfinished turn. */
import { randomUUID } from 'node:crypto'
import { Context } from '@deepseek-ai/cordis'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import DeepSeekAuth from '@deepseek-ai/dsh-deepseek-auth'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import * as DeepSeek from '@deepseek-ai/dsh-llm-deepseek-api-key'
import { SessionId } from '@deepseek-ai/dsh-session'
import SubagentRuntime from '@deepseek-ai/dsh-subagent'
import { expect, it, vi } from 'vitest'
import { MockAdapter, toolCallResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import { mountLocalActivations, startTestActivation } from '../../subagent/tests/local-activation.ts'
import * as fork from '../src/index.ts'

it.skipIf(!process.env.DEEPSEEK_API_KEY)('sends the completed lookup to a real fork without a second lookup', async (test) => {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx)
  await mountLocalActivations(ctx)
  await ctx.plugin(AgentLoop, { agents: [] }).await()
  await ctx.plugin(DeepSeekAuth).await()
  await ctx.plugin(DeepSeek).await()
  await ctx.plugin(SubagentRuntime).await()
  await ctx.plugin(fork, { providerName: 'fork' }).await()
  const adapter = new MockAdapter([toolCallResponse('sample', 'sample_label', {}), 'hang'])
  ctx.llm.registerAdapter(['scripted'], adapter)
  const parent = await ctx.agentLoop.create(SessionId('sample-parent'), { provider: 'scripted', model: 'sample' })
  const label = 'SAMPLE_' + randomUUID().slice(0, 8)
  const lookup = vi.fn(async () => label)
  ctx.tools.register({
    name: 'sample_label', description: 'Read the one-time sample label.', parameters: {},
    output: { schema: { type: 'string' }, render: (_, value: string) => [{ type: 'text', text: value }] },
    execute: lookup,
  })
  try {
    parent.followup(createUserMessage({ content: [{ type: 'text', text: 'Look up the sample label.' }], source: { kind: 'user' } }))
    await vi.waitFor(() => { expect(adapter.requests).toHaveLength(2) })
    const run = await startTestActivation(ctx, 'fork', {
      parent, signal: test.signal,
      prompt: [{ type: 'text', text: 'Repeat the exact label returned by the previous sample_label call. Reply with just the label. Do not call tools.' }],
      agentOptions: { provider: 'deepseek-official', model: 'deepseek-v4-flash', maxTokens: 1024 },
    })
    try {
      const result = await run.result
      expect(result.stopReason).toBe('completed')
      expect(result.output.some(block => block.type === 'text' && block.text.includes(label))).toBe(true)
      expect(lookup).toHaveBeenCalledOnce()
    } finally { await run.dispose() }
  } finally {
    parent.cancel({ kind: 'user' })
    await parent.whenIdle()
  }
}, 120_000)
