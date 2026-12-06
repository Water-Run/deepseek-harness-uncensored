import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionId } from '@deepseek-ai/dsh-session'
import * as JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import SubagentService from '@deepseek-ai/dsh-subagent'
import * as SubagentFork from '@deepseek-ai/dsh-subagent-fork-in-process'
import * as SubagentSpawn from '@deepseek-ai/dsh-subagent-spawn-in-process'
import { defineTool, RUN_CODE_NAME, ToolCompositionError, ToolRegistryUnavailableError } from '@deepseek-ai/dsh-tools'
import { PtcToolRegistry } from '@deepseek-ai/dsh-tool-registry-ptc'
import { MockAdapter } from '../../../core/agent-loop/tests/mock-adapter.ts'
import { mountWorkingDirectoryFixture } from '../../../subagent/subagent/tests/working-directory-fixture.ts'
import TeamService from '../src/index.ts'
import { TestSessionQuery } from './test-session-query.ts'

const roots: string[] = []
const contexts: Context[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  for (const ctx of contexts.splice(0).reverse()) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

async function setup(config: ConstructorParameters<typeof TeamService>[1]) {
  const ctx = new Context()
  contexts.push(ctx)
  await mountAgentLoopTestDependencies(ctx)
  await mountWorkingDirectoryFixture(ctx)
  const storageRoot = mkdtempSync(join(tmpdir(), 'dsh-team-delegation-'))
  roots.push(storageRoot)
  await ctx.plugin(JsonlSessionPersistence, { root: storageRoot })
  await ctx.plugin(TestSessionQuery)
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(SubagentService)
  await ctx.plugin(SubagentSpawn, { providerName: 'spawn' })
  await ctx.plugin(SubagentFork, { providerName: 'fork' })
  await ctx.plugin(TeamService, config)
  ctx.llm.registerAdapter(['mock'], new MockAdapter([]))
  const lead = await ctx.agentLoop.create(brandString<SessionId>('delegation-root'), { provider: 'mock', model: 'mock' })
  return { ctx, lead }
}

/** Register one stand-in tool on the root scope; a test names it as the delegation tool a root must show. */
function registerTool(ctx: Context, name: string): () => void {
  return ctx.tools.register(defineTool({
    name, description: 'A stand-in tool.', parameters: {},
    output: { schema: { type: 'object', additionalProperties: false, properties: {} }, render: () => [] },
    execute: () => Promise.resolve({}),
  }))
}

const modeEvents = (agent: Agent) => agent.session.ownEvents().filter(event => event.type === 'team/mode')

describe('delegation requirement', () => {
  it.each([{}, { delegationTools: [] }])('keeps Team mode selectable in every composition while delegationTools is %j', async (config) => {
    const { ctx, lead } = await setup(config)
    expect(ctx.agentTeams.canDelegate(lead)).toBe(true)
    await ctx.agentTeams.setEnabled(lead, true)
    expect(ctx.agentTeams.isEnabled(lead)).toBe(true)
  })

  it('refuses to enable a root with no visible delegation tool and appends nothing', async () => {
    const { ctx, lead } = await setup({ delegationTools: ['subagent'] })
    expect(ctx.agentTeams.canDelegate(lead)).toBe(false)
    await expect(ctx.agentTeams.setEnabled(lead, true)).rejects.toMatchObject({
      code: 'team/delegation-required', details: { tools: ['subagent'] },
    })
    expect(modeEvents(lead)).toEqual([])
    expect(ctx.agentTeams.isEnabled(lead)).toBe(false)
    await ctx.agentTeams.setEnabled(lead, false)
    expect(modeEvents(lead)).toEqual([])
  })

  it('enables the root while a delegation tool is visible to it', async () => {
    const { ctx, lead } = await setup({ delegationTools: ['subagent'] })
    const remove = registerTool(ctx, 'subagent')
    expect(ctx.agentTeams.canDelegate(lead)).toBe(true)
    await ctx.agentTeams.setEnabled(lead, true)
    expect(ctx.agentTeams.isEnabled(lead)).toBe(true)
    remove()
    expect(ctx.agentTeams.canDelegate(lead)).toBe(false)
  })

  it('allows a PTC root, whose program bindings this lookup cannot see', async () => {
    const { ctx } = await setup({ delegationTools: ['subagent'] })
    const handle = await ctx.agents.create({
      sessionId: brandString<SessionId>('ptc-root'), agentOptions: { provider: 'mock', model: 'mock' },
    })
    const unmount = new PtcToolRegistry(handle.agent.ctx, { name: RUN_CODE_NAME }).mountRoot()
    try {
      expect(ctx.tools.getAll(handle.agent).map(tool => tool.name)).toEqual([RUN_CODE_NAME])
      expect(ctx.agentTeams.canDelegate(handle.agent)).toBe(true)
      await ctx.agentTeams.setEnabled(handle.agent, true)
      expect(ctx.agentTeams.isEnabled(handle.agent)).toBe(true)
    } finally {
      unmount()
      await handle.dispose()
    }
  })

  it('answers false for a root created outside the Agent loop, which lists no tools', async () => {
    const { ctx } = await setup({ delegationTools: ['subagent'] })
    const handle = await ctx.agents.create({
      sessionId: brandString<SessionId>('root-without-tools'), agentOptions: { provider: 'mock', model: 'mock' },
    })
    expect(ctx.tools.getAll(handle.agent)).toEqual([])
    expect(ctx.agentTeams.canDelegate(handle.agent)).toBe(false)
    await handle.dispose()
  })

  it('answers false while the selected tool registry is unavailable', async () => {
    const { ctx, lead } = await setup({ delegationTools: ['subagent'] })
    vi.spyOn(ctx.tools, 'getAll').mockImplementationOnce(() => { throw new ToolRegistryUnavailableError() })
    expect(ctx.agentTeams.canDelegate(lead)).toBe(false)
  })

  it('propagates a composition failure of the tool registry', async () => {
    const { ctx, lead } = await setup({ delegationTools: ['subagent'] })
    vi.spyOn(ctx.tools, 'getAll').mockImplementationOnce(() => { throw new ToolCompositionError('subagent has two definitions') })
    expect(() => ctx.agentTeams.canDelegate(lead)).toThrow('subagent has two definitions')
  })

  it('applies defaultEnabled only where the root can delegate', async () => {
    const { ctx, lead } = await setup({ defaultEnabled: true, delegationTools: ['subagent'] })
    expect(modeEvents(lead)).toEqual([])
    expect(ctx.agentTeams.isEnabled(lead)).toBe(false)
    registerTool(ctx, 'subagent')
    const other = await ctx.agentLoop.create(brandString<SessionId>('delegated-root'), { provider: 'mock', model: 'mock' })
    expect(ctx.agentTeams.isEnabled(other)).toBe(true)
  })
})
