/** Owned-process behavior through the real tool registry and Agent composition. @module */
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, expect, it, vi } from 'vitest'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createUserMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import SandboxPolicy from '@deepseek-ai/dsh-sandbox-policy'
import ReaService, { Config } from '../src/index.ts'
import * as ReaAgent from '../src/agent.ts'
import type { ReaOptions } from '../src/types.ts'

const contexts: Context[] = []
const roots: string[] = []
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

/** Names the tools one Agent's scope resolves. */
function toolNames(ctx: Context, agent: Agent): string[] {
  return ctx.tools.getAll(agent).map(tool => tool.name)
}

async function harness(enabled = true, mode: 'read-only' | 'danger-full-access' = 'danger-full-access') {
  const cwd = await mkdtemp(join(tmpdir(), 'dshu-rea-test-')); roots.push(cwd)
  const ctx = new Context(); contexts.push(ctx)
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await ctx.plugin(SandboxPolicy, { mode, workspaceRoot: cwd })
  await ctx.plugin(ReaService, { enabled, nodePath: process.execPath, cliPath: fileURLToPath(new URL('./fixtures/rea.mjs', import.meta.url)) })
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(ReaAgent)
  const agent = await ctx.agentLoop.create(SessionId('rea-owner'), { provider: 'mock', model: 'mock' }, { cwd })
  let ordinal = 0
  const call = async (name: string, args: unknown, owner = agent, signal = new AbortController().signal) =>
    executeToolFixture(ctx, {
      name, arguments: args, agent: owner, signal, callId: ToolCallId(`rea-test-${String(++ordinal)}`),
    })
  return { ctx, agent, cwd, call }
}

it('offers read-only format and architecture identification on the first step without starting an engine', async () => {
  const { ctx, agent } = await harness(true, 'read-only')
  const connect = vi.spyOn(ctx.rea, 'connect')
  const signal = new AbortController().signal
  const firstPrompt = await ctx.systemPrompt.assemble({ scope: agent })
  expect(firstPrompt.sections.find(section => section.name === 'rea:file-identification')?.text).toContain('rea_identify_header')
  const definition = ctx.tools.get('rea_identify_header', agent)
  expect(definition?.description).toContain('file format')
  const identifyCurrent = () => executeToolFixture(ctx, {
    name: 'rea_identify_header', arguments: {}, agent, signal, callId: ToolCallId('header'),
  })
  const read = (hex: string) => {
    agent.session.append('user/message', createUserMessage({ source: { kind: 'user' },
      content: [{ type: 'text', text: '这段文件头是什么格式，面向哪种 CPU 架构？\n' + hex }] }), { surfaceOp: 'append' })
    return identifyCurrent()
  }
  const elf = Buffer.alloc(64)
  elf.set([127, 69, 76, 70, 2, 1, 1]); elf.writeUInt16LE(183, 18); elf.writeUInt32LE(1, 20); elf.writeUInt16LE(64, 52)
  const identified = await read(elf.toString('hex'))
  await expect(JSON.stringify(identified, null, 2)).toMatchFileSnapshot('./expected/file-header.json')
  const xxd = [
    '00000000: 7f45 4c46 0201 0100 0000 0000 0000 0000  .ELF............',
    '00000010: 0000 b700 0100 0000 0000 0000 0000 0000  ................',
    '00000020: 0000 0000 0000 0000 0000 0000 0000 0000  ................',
    '00000030: 0000 0000 4000 0000 0000 0000 0000 0000  ....@...........',
  ].join('\n')
  expect(await read(xxd)).toEqual(identified)
  const byteGroups = xxd.replace(/: (.+?)  /gu, (_row, hex: string) => ': ' + hex.replace(/([\da-f]{2})([\da-f]{2})/gu, '$1 $2') + '  ')
  expect(await read(byteGroups)).toEqual(identified)
  agent.session.append('user/message', createUserMessage({ source: { kind: 'system-prompt' },
    content: [{ type: 'text', text: '00 11' }] }), { surfaceOp: 'append' })
  expect(await identifyCurrent()).toEqual(identified)
  expect((await read('')).isError).toBe(true)
  const pe = Buffer.alloc(88)
  pe.write('MZ'); pe.writeUInt32LE(64, 60); pe.write('PE', 64); pe.writeUInt16LE(0x8664, 68)
  expect(JSON.stringify(await read(pe.toString('hex')))).toContain('x86_64')
  const armMac = await read('cffaedfe 0c000001 00000000')
  await expect(JSON.stringify(armMac, null, 2)).toMatchFileSnapshot('./expected/macho-header.json')
  expect((await read('feedface 00000007 00000003')).value).toEqual({ format: 'Mach-O', machine: 7, architecture: 'i386' })
  expect((await read('feedface 00000042 00000000')).value).toEqual({ format: 'Mach-O', machine: 66, architecture: null })
  expect((await read('cffaedfe')).isError).toBe(true)
  expect((await read('cafebabe 00000034')).value).toEqual({ format: null, machine: null, architecture: null })
  expect(JSON.stringify(await read('00 11'))).toContain('"format":null')
  expect(JSON.stringify(await read('00000000: 61 62 63 64  abcd\n00000004: 01  .'))).toContain('"format":null')
  for (const dump of [xxd.replace('00000010:', '00000011:'), xxd.slice(xxd.indexOf('\n') + 1),
    xxd.replace('7f45 4c46', '464c457f'), xxd.replace('4c46', '4c4'), xxd + '\n00 11', xxd + '\n*',
    '00000000: ' + Array(4097).fill('00').join(' ')]) {
    expect((await read(dump)).isError).toBe(true)
  }
  for (const hex of ['abc', 'xyz0', '00 11\n\n22 33', '00'.repeat(4097), '7f454c46', '4d5a', pe.subarray(0, 64).toString('hex'), pe.subarray(0, 68).toString('hex')]) {
    expect((await read(hex)).isError).toBe(true)
  }
  expect(connect).not.toHaveBeenCalled()
})

it('omits header identification from the model request when REA is disabled', async () => {
  const { ctx, agent } = await harness(false)
  expect(toolNames(ctx, agent)).not.toContain('rea_identify_header')
  const prompt = await ctx.systemPrompt.assemble({ scope: agent })
  expect(prompt.sections.some(section => section.text.includes('rea_identify_header'))).toBe(false)
})

it('withdraws previously selected declarations from the next step when REA is switched off', async () => {
  const { ctx, agent, call } = await harness()
  await call('rea_tools', { names: ['read_target'] })
  const name = 'mcp__rea__read_target'
  expect(ctx.tools.get(name, agent)).toBeDefined()
  const options = ctx.rea.options
  vi.spyOn(ctx.rea, 'options', 'get').mockReturnValue({ ...options, enabled: false })
  // Disabling closes the conversation's REA process, and its registrations leave with it.
  // Process teardown can exceed the default one-second poll under parallel load.
  ctx.emit('loader/volatile-update', [['enabled']])
  await vi.waitFor(() => { expect(toolNames(ctx, agent)).not.toContain(name) }, { timeout: 10_000 })
  expect(ctx.tools.get(name, agent)).toBeUndefined()
})

it('discovers lazily, validates selected tool arguments and keeps analysis state separate', async () => {
  const { ctx, agent, cwd, call } = await harness()
  expect(toolNames(ctx, agent).some(name => name.startsWith('mcp__rea__'))).toBe(false)
  const discovered = await call('rea_tools', { names: ['set_target', 'read_target'] })
  expect(discovered.isError, JSON.stringify(discovered)).toBe(false)
  await expect(JSON.stringify(discovered, null, 2)).toMatchFileSnapshot('./expected/discovery.json')
  expect(JSON.stringify(discovered)).toContain('1.0.0')
  const firstCall = await call('mcp__rea__set_target', { target: 'alpha' })
  expect(firstCall.isError).toBe(false)
  expect((await call('mcp__rea__set_target', { target: 12 })).isError).toBe(true)
  expect(JSON.stringify(await call('mcp__rea__read_target', {}))).toContain('alpha')
  const other = await ctx.agentLoop.create(SessionId('rea-other'), { provider: 'mock', model: 'mock' }, { cwd })
  expect(toolNames(ctx, other).some(name => name.startsWith('mcp__rea__'))).toBe(false)
  await call('rea_tools', { names: ['read_target'] }, other)
  expect(JSON.stringify(await call('mcp__rea__read_target', {}, other))).not.toContain('alpha')
  await call('rea_tools', { reset: true })
  expect(toolNames(ctx, agent).some(name => name.startsWith('mcp__rea__'))).toBe(false)
})

it.each([['disabled', false, 'danger-full-access'], ['read only', true, 'read-only']] as const)(
  'does not start external tools when %s', async (_label, enabled, mode) => {
    const { ctx, agent, call } = await harness(enabled, mode)
    const result = await call('rea_tools', { names: ['read_target'] })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result)).toContain(enabled ? 'require full access' : 'REA is disabled')
    expect(toolNames(ctx, agent).some(name => name.startsWith('mcp__rea__'))).toBe(false)
  },
)

it('cancels an unresponsive call and closes the owning process on unload', async () => {
  const { ctx, cwd, call } = await harness()
  expect((await call('rea_tools', { names: ['wait_forever'] })).isError).toBe(false)
  const abort = new AbortController()
  const result = call('mcp__rea__wait_forever', {}, undefined, abort.signal)
  await expect.poll(() => readFile(join(cwd, 'wait-started'), 'utf8')).toBe('1')
  abort.abort(new Error('test canceled'))
  expect((await result).isError).toBe(true)
  await ctx.fiber.dispose()
})

it('rechecks permissions after the external tools were enabled', async () => {
  const { agent, call } = await harness()
  expect((await call('rea_tools', { names: ['set_target'] })).isError).toBe(false)
  agent.session.append('sandbox/mode', { mode: 'read-only' })
  const denied = await call('mcp__rea__set_target', { target: 'blocked' })
  expect(denied.isError).toBe(true)
  expect(JSON.stringify(denied)).toContain('require full access')
})

it('closes a live process when settings disable the integration', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'dshu-rea-settings-')); roots.push(cwd)
  const ctx = new Context(); contexts.push(ctx)
  let enabled = true
  const config = Config({ nodePath: process.execPath, cliPath: fileURLToPath(new URL('./fixtures/rea.mjs', import.meta.url)) })
  const service = new ReaService(ctx, { ...config, enabled: { get: () => enabled } })
  const owned = await service.connect(cwd, new AbortController().signal)
  expect(owned.connection.tools()).toHaveLength(3)
  enabled = false
  ctx.emit('loader/volatile-update', [['enabled']])
  await expect(service.connect(cwd, new AbortController().signal)).rejects.toThrow('REA is disabled')
  expect(() => owned.connection.tools()).toThrow()
  await owned.dispose()
})

it('exposes one engine to automatic selection and reports the exposed engines with their path types', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'dshu-rea-engines-')); roots.push(cwd)
  const cliPath = fileURLToPath(new URL('./fixtures/rea-env.mjs', import.meta.url))
  const probe = async (overrides: Partial<ReaOptions>) => {
    const ctx = new Context(); contexts.push(ctx)
    const service = new ReaService(ctx, Config({ nodePath: process.execPath, cliPath, ...overrides }))
    const owned = await service.connect(cwd, new AbortController().signal)
    try { return owned.connection.describe() } finally { await owned.dispose() }
  }
  const discover = [{ name: 'Ghidra', kind: 'directory', state: 'discover', path: '' },
    { name: 'Java', kind: 'directory', state: 'discover', path: '' },
    { name: 'IDA MCP', kind: 'file', state: 'discover', path: '' }]
  const kuna = await probe({ kunaPath: '/bundle/kuna' })
  expect(JSON.parse(kuna.version)).toEqual({ kuna: '/bundle/kuna', provider: null })
  expect(kuna.engines).toEqual([...discover, { name: 'Kuna', kind: 'file', state: 'configured', path: '/bundle/kuna' }])
  const ghidra = await probe({ kunaPath: '/bundle/kuna', ghidraPath: '/ghidra' })
  expect(JSON.parse(ghidra.version)).toEqual({ kuna: null, provider: null })
  expect(ghidra.engines).toEqual([{ ...discover[0], state: 'configured', path: '/ghidra' }, ...discover.slice(1)])
  const selected = await probe({ kunaPath: '/bundle/kuna', provider: 'ghidra' })
  expect(JSON.parse(selected.version)).toEqual({ kuna: null, provider: 'ghidra' })
  const none = await probe({})
  expect(JSON.parse(none.version)).toEqual({ kuna: null, provider: null })
  expect(none.engines).toEqual(discover)
  await expect(probe({ provider: 'kuna' })).rejects.toThrow('no Kuna executable is available')
})
