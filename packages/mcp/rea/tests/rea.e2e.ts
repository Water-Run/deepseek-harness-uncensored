/** Real optional REA/Ghidra/Kuna acceptance through the shipped consumer; owns only temporary samples. @module */
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { expect, it } from 'vitest'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { SessionId } from '@deepseek-ai/dsh-session'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import SandboxPolicy from '@deepseek-ai/dsh-sandbox-policy'
import ReaService from '../src/index.ts'
import * as ReaAgent from '../src/agent.ts'
import { REA_STARTING_TOOLS } from '../src/starting-tools.ts'
import product from '../../../../product.json' with { type: 'json' }

type ToolResult = Awaited<ReturnType<typeof executeToolFixture>>

const nodePath = process.env['DSH_REA_TEST_NODE']
const cliPath = process.env['DSH_REA_TEST_CLI']
const ghidraPath = process.env['DSH_REA_TEST_GHIDRA']
const javaHome = process.env['DSH_REA_TEST_JAVA_HOME']
const binary = process.env['DSH_REA_TEST_BINARY']
const kunaPath = process.env['DSH_REA_TEST_KUNA']
const kunaTarget = process.env['DSH_REA_TEST_KUNA_TARGET']

/** Decode the evidence object that an analysis tool returns as its only text part. */
function evidence(result: ToolResult): Record<string, unknown> {
  const part = result.content.find((block): block is { type: 'text'; text: string } => block.type === 'text')
  if (part === undefined) throw new Error('The analysis tool returned no text part')
  return JSON.parse(part.text) as Record<string, unknown>
}

/** Mount the shipped consumer around one REA service; every returned call fails its test on a tool error. */
async function harness(options: { nodePath: string; cliPath?: string; kunaPath?: string; ghidraPath?: string; javaHome?: string; provider?: 'ghidra' }) {
  const cwd = await mkdtemp(join(tmpdir(), 'dshu-rea-product-'))
  const ctx = new Context()
  try {
    await writeFile(join(cwd, 'package.json'), JSON.stringify({ name: 'rea-product-fixture', version: '1.0.0', type: 'module' }))
    await writeFile(join(cwd, 'index.js'), 'export function addValues(left, right) { return left + right }\n')
    await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
    await ctx.plugin(SandboxPolicy, { mode: 'danger-full-access', workspaceRoot: cwd })
    await ctx.plugin(ReaService, { enabled: true, ...options })
    await ctx.plugin(AgentLoop, { agents: [] })
    await ctx.plugin(ReaAgent)
    const agent = await ctx.agentLoop.create(SessionId('rea-real'), {}, { cwd })
    let callNumber = 0
    const call = async (name: string, arguments_: unknown): Promise<ToolResult> => {
      const result = await executeToolFixture(ctx, { name, arguments: arguments_, agent,
        signal: AbortSignal.timeout(240000), callId: ToolCallId(`rea-${String(++callNumber)}`) })
      expect(result.isError, JSON.stringify(result)).toBe(false)
      return result
    }
    return { ctx, cwd, agent, call }
  } catch (error) {
    await ctx.fiber.dispose()
    await rm(cwd, { recursive: true, force: true })
    throw error
  }
}

it.skipIf(nodePath === undefined)('discovers bundled REA, analyzes JavaScript and optionally an owned native sample', async () => {
  if (nodePath === undefined) throw new Error('A compatible Node runtime is required for REA acceptance')
  const { ctx, cwd, agent, call } = await harness({ nodePath, ...cliPath === undefined ? {} : { cliPath },
    ...ghidraPath === undefined ? {} : { ghidraPath, provider: 'ghidra' as const },
    ...javaHome === undefined ? {} : { javaHome } })
  try {
    const discovery = await call('rea_tools', { names: ['analyze_javascript_application'] })
    expect(JSON.stringify(discovery)).toContain(String(product.rea.toolCount))
    expect(ctx.tools.getAll(agent).filter(tool => tool.name.startsWith('mcp__rea__'))).toHaveLength(1)
    // The complete evidence exceeds REA's default agent result budget, and its default summary delivery omits function names.
    expect(JSON.stringify(await call('mcp__rea__analyze_javascript_application', { input_path: cwd, detail: 'complete' }))).toContain('addValues')
    if (binary !== undefined && ghidraPath !== undefined && javaHome !== undefined) {
      const target = join(cwd, 'sample.exe')
      await copyFile(binary, target)
      await call('rea_tools', { names: ['open_binary', 'binary_overview', 'analyze_function'] })
      await call('mcp__rea__open_binary', { path: target })
      expect(JSON.stringify(await call('mcp__rea__binary_overview', {}))).toContain('sample.exe')
      expect(JSON.stringify(await call('mcp__rea__analyze_function', { procedure: 'add_values', detail: 'summary' }))).toContain('add_values')
    }
  } finally {
    await ctx.fiber.dispose()
    await rm(cwd, { recursive: true, force: true })
  }
}, 300000)

it.skipIf(nodePath === undefined || kunaPath === undefined || kunaTarget === undefined)(
  'decompiles an owned native sample with the supplied Kuna executable under automatic selection', async () => {
    if (nodePath === undefined || kunaPath === undefined || kunaTarget === undefined) {
      throw new Error('A compatible Node runtime, a Kuna executable and an owned copy of the compiled Frida target are required')
    }
    const { ctx, cwd, call } = await harness({ nodePath, kunaPath, ...cliPath === undefined ? {} : { cliPath } })
    try {
      // The persona's first move: one call enabling the whole starting set, which the live catalog must contain.
      const discovery = await call('rea_tools', { names: [...REA_STARTING_TOOLS] })
      expect(JSON.stringify(discovery)).toContain(String(product.rea.toolCount))
      for (const tool of REA_STARTING_TOOLS) expect(JSON.stringify(discovery)).toContain(tool)
      const target = join(cwd, process.platform === 'win32' ? 'frida-target.exe' : 'frida-target')
      await copyFile(kunaTarget, target)
      await call('mcp__rea__open_binary', { path: target })
      // No provider is set: automatic selection must name Kuna as the only usable engine.
      const overview = evidence(await call('mcp__rea__binary_overview', {}))
      expect(overview.analysis_profile).toMatchObject({ parameters: { upstream_analysis_profile: { provider: { id: 'kuna' } } } })
      expect(overview.normalized_result).toMatchObject({ procedure_count: expect.any(Number) as number })
      const pseudoCode = evidence(await call('mcp__rea__procedure_pseudo_code', { procedure: 'dshu_frida_value' }))
      expect(pseudoCode.provider_selection).toMatchObject({ selection_source: 'auto-single-candidate' })
      expect(String(pseudoCode.normalized_result)).toMatch(/\bdshu_frida_value\(void\)\s*\{\s*return \w+;\s*\}/u)
    } finally {
      await ctx.fiber.dispose()
      await rm(cwd, { recursive: true, force: true })
    }
  }, 300000)
