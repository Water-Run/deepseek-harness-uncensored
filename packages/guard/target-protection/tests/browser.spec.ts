import { publishMemorySession } from '@deepseek-ai/dsh-agent-loop-testkit'
/** Actual browser MCP processes and mandatory browser-provider admission. @module */
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { Context } from '@deepseek-ai/cordis'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness, provideWorkingDirectoryFixture } from '@deepseek-ai/dsh-agent-loop-testkit'
import { mountSessionMcp } from '@deepseek-ai/dsh-experimental-browser-use-runtime/mcp'
import * as Stagehand from '@deepseek-ai/dsh-experimental-browser-use-stagehand-native'
import { HarnessError, ToolCallId } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it, onTestFinished, vi } from 'vitest'
import { z } from 'zod'
import Protection from '../src/index.ts'
import TargetBrowserUse from '../src/browser.ts'

const mcpFixture = fileURLToPath(new URL('../../../experimental/browser-use-runtime/tests/mcp-fixture.mjs', import.meta.url))
async function harness(audit = false) {
  const root = await mkdtemp(join(tmpdir(), 'dshu-browser-protection-')), ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose(); await rm(root, { recursive: true, force: true }) })
  await mountAgentLoopTestDependencies(ctx)
  provideWorkingDirectoryFixture(ctx, root)
  const owner = await ctx.plugin(Protection, { path: ':memory:', hostsFile: '',
    ...audit ? { auditPath: join(root, 'audit.sqlite') } : {} })
  await ctx.targetProtection.configure({ mainlandEnabled: true, rules: [] }, 1)
  await ctx.plugin(TargetBrowserUse)
  const runtime = await mountAgentLoopTestHarness(ctx)
  const configure = async (mainlandEnabled: boolean) => {
    const before = await ctx.targetProtection.snapshot()
    await ctx.targetProtection.configure({ mainlandEnabled, rules: [] }, before.revision)
  }
  const mount = () => ctx.plugin({
    inject: ['browserUse', 'agents', 'tools', 'systemPrompt', 'workingDirectory'],
    apply(inner: Context) {
      mountSessionMcp(inner, { name: 'browser-fixture', exclusive: true, command: process.execPath, args: [mcpFixture, root] })
    },
  })
  return { ctx, root, owner, runtime, configure, mount }
}
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false; throw error }
}
async function started(root: string): Promise<number[]> {
  const events = z.array(z.object({ event: z.string(), pid: z.number().int() })).parse(
    (await readFile(join(root, 'events.ndjson'), 'utf8')).trim().split('\n').map((line): unknown => JSON.parse(line)))
  return events.filter(event => event.event === 'start').map(event => event.pid)
}

it('refuses MCP browser startup before its discovery process is allocated', async () => {
  const h = await harness()
  await expect(h.mount()).rejects.toMatchObject({ code: 'TARGET_EXECUTION_UNCONFINED' })
  await expect(readFile(join(h.root, 'events.ndjson'))).rejects.toMatchObject({ code: 'ENOENT' })
})

it('attributes browser startup refusals to each owning Session before a tool call exists', async () => {
  const h = await harness(true)
  const ids = [SessionId('startup-main'), SessionId('startup-side')]
  for (const id of ids) publishMemorySession(h.ctx, id)
  const outcomes = await Promise.all(ids.map(id => h.ctx.targetProtection.bindAuditSession(id)(async () => h.mount())
    .then(() => 'started', (error: unknown) => {
      if (error instanceof HarnessError) return error.code
      throw error
    })))
  expect(outcomes).toEqual(['TARGET_EXECUTION_UNCONFINED', 'TARGET_EXECUTION_UNCONFINED'])
  const audit = h.ctx.targetProtection.auditHistory()
  expect(audit.state).toBe('ready')
  expect(audit.entries.map(entry => entry.source?.sessionId).sort()).toEqual([...ids].sort())
  await expect(readFile(join(h.root, 'events.ndjson'))).rejects.toMatchObject({ code: 'ENOENT' })
})

it('withdraws browser tools after protection activates and closes the browser with its provider', async () => {
  const h = await harness()
  await h.configure(false)
  const mounted = await h.mount()
  const agent = await h.runtime.create(SessionId('owned-browser'))
  const call = () => executeToolFixture(h.ctx, { agent, name: 'mcp__browser-fixture__visit', arguments: { label: 'owned' },
    callId: ToolCallId('visit'), signal: new AbortController().signal })
  expect((await call()).isError).toBe(false)
  const pids = await started(h.root)
  expect(pids.length).toBeGreaterThanOrEqual(1)
  await h.configure(true)
  expect(await call()).toMatchObject({ isError: true, error: { info: { code: 'TARGET_EXECUTION_UNCONFINED' } } })
  await mounted.dispose()
  await vi.waitFor(() => { expect(pids.map(alive)).toEqual(pids.map(() => false)) })
  expect(h.ctx.browserUse.providerName).toBeUndefined()
})

it('prevents a queued browser call once the policy withdraws permission', async () => {
  const h = await harness()
  await h.configure(false)
  await h.mount()
  const agent = await h.runtime.create(SessionId('queued-browser'))
  const call = (label: string) => executeToolFixture(h.ctx, { agent, name: 'mcp__browser-fixture__visit', arguments: { label },
    callId: ToolCallId(`visit-${label}`), signal: new AbortController().signal })
  expect((await call('before')).isError).toBe(false)
  const policy = h.ctx.targetProtection.executionSignal()
  const withdrawn = new Promise<void>((resolve) => { policy.addEventListener('abort', () => { resolve() }, { once: true }) })
  const saving = h.configure(true)
  await withdrawn
  expect(await call('queued')).toMatchObject({ isError: true, error: { info: { code: 'TARGET_EXECUTION_UNCONFINED' } } })
  await saving
})

it('rejects cached browser execution after its mandatory policy owner disappears', async () => {
  const h = await harness()
  await h.configure(false)
  const cached = h.ctx.browserUse
  const lease = cached.acquireExecution()
  if (lease === undefined) throw new Error('Guarded browser did not return its execution lease')
  onTestFinished(() => { lease.release() })
  const aborted: Promise<void> = new Promise((resolve) => { lease.signal.addEventListener('abort', () => { resolve() }, { once: true }) })
  const disposal = h.owner.dispose()
  await aborted
  expect(lease.signal.aborted).toBe(true)
  expect(() => cached.acquireExecution()).toThrow()
  lease.release()
  await disposal
})

it.each(['launch', 'attach'] as const)('refuses native Stagehand %s before Chromium or CDP allocation', async (mode) => {
  const h = await harness()
  let connections = 0
  const server = createServer((_request, response) => { response.writeHead(404).end() })
  server.on('connection', () => { connections++ })
  onTestFinished(async () => { server.closeAllConnections(); await new Promise<void>((resolve) => { server.close(() => { resolve() }) }) })
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('Missing owned CDP listener')
  await expect(h.ctx.plugin(Stagehand, { mode, model: { modelName: 'openai/gpt-4.1-mini', apiKey: 'unused-fixture-key' },
    ...mode === 'launch' ? { executablePath: process.execPath } : { cdpEndpoint: `http://127.0.0.1:${String(address.port)}` },
  })).rejects.toMatchObject({ code: 'TARGET_EXECUTION_UNCONFINED' })
  expect(connections).toBe(0)
})

it('withdraws Stagehand tools when protection starts after registration', async () => {
  const h = await harness()
  await h.configure(false)
  const provider = await h.ctx.plugin(Stagehand, { mode: 'attach', cdpEndpoint: 'http://127.0.0.1:1',
    model: { modelName: 'openai/gpt-4.1-mini', apiKey: 'unused-fixture-key' } })
  const agent = await h.runtime.create(SessionId('protected-stagehand'))
  await h.configure(true)
  const result = await executeToolFixture(h.ctx, { agent, name: 'stagehand_tabs', arguments: { action: 'list' },
    callId: ToolCallId('protected-tabs'), signal: new AbortController().signal })
  expect(result).toMatchObject({ isError: true, error: { info: { code: 'TARGET_EXECUTION_UNCONFINED' } } })
  await provider.dispose()
})
