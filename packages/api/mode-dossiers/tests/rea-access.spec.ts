/** Owner-only REA configuration rejects delegated callers before reading host paths or starting a process. @module */
import { Context } from '@deepseek-ai/cordis'
import type { PeerId, RemoteInvocation } from '@deepseek-ai/dsh-typert-protocol'
import { fileURLToPath } from 'node:url'
import type { ReaOptions, ReaProbe } from '@deepseek-ai/dsh-rea/types'
import { expect, it, vi } from 'vitest'
import { ModeDossiers } from '../src/index.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface PrincipalMap { /** Delegated integration test caller. */ 'rea-test': { kind: 'rea-test' } }
}

it('allows owner reads and rejects delegated settings and process probes', async () => {
  const ctx = new Context()
  try {
    new ModeDossiers(ctx)
    expect(ctx.modeDossiers.reaSettings()).toBeNull()
    const signal = new AbortController().signal
    const invocation: RemoteInvocation = {
      request: { namespace: 'modeDossiers', method: 'reaSettings', args: {} }, service: 'modeDossiers',
      peer: { id: 'rea-reader' as PeerId, ctx, principal: { kind: 'rea-test' }, interactions: 'none',
        signal, dispose: async () => {} }, signal,
      uplink: async function *<In>(): AsyncIterable<In> {},
    }
    const caller = ctx.extend({ invocation })
    expect(() => caller.modeDossiers.reaSettings()).toThrow('Only the application owner')
    await expect(caller.modeDossiers.probeRea(signal)).rejects.toThrow('Only the application owner')
    await expect(caller.modeDossiers.configureRea({ expectedRevision: 0, options: {
      enabled: false, nodePath: '', cliPath: '', kunaPath: '', ghidraPath: '', javaHome: '', idaConfig: '', provider: 'auto',
      startupTimeoutMs: 60000, toolTimeoutMs: 180000, catalogPageSize: 20,
    } })).rejects.toThrow('Only the application owner')
  } finally { await ctx.fiber.dispose() }
})

it('keeps owner settings versioned and closes a simulated local status check', async () => {
  const ctx = new Context()
  const options: ReaOptions = {
    enabled: false, nodePath: '', cliPath: '', kunaPath: '', ghidraPath: '', javaHome: '', idaConfig: '', provider: 'auto',
    startupTimeoutMs: 60000, toolTimeoutMs: 180000, catalogPageSize: 20,
  }
  const request = { expectedRevision: 3, options }
  const signal = new AbortController().signal
  const update = vi.fn(async () => {})
  const dispose = vi.fn(async () => {})
  const file = fileURLToPath(import.meta.url)
  const directory = fileURLToPath(new URL('.', import.meta.url))
  const result: ReaProbe = {
    name: 'stub', version: '1', toolCount: 0, tools: [],
    engines: [
      { name: 'auto', state: 'discover', kind: 'file', path: '' },
      { name: 'file', state: 'configured', kind: 'file', path: file },
      { name: 'directory', state: 'configured', kind: 'directory', path: directory },
      { name: 'wrong-file', state: 'configured', kind: 'file', path: directory },
      { name: 'wrong-directory', state: 'configured', kind: 'directory', path: file },
      { name: 'missing', state: 'configured', kind: 'file', path: file + '.missing' },
      { name: 'unreadable', state: 'configured', kind: 'file', path: 'invalid\0path' },
    ],
  }
  try {
    new ModeDossiers(ctx)
    const service = ctx.modeDossiers
    await expect(service.probeRea(signal)).rejects.toThrow('unavailable')
    await expect(service.configureRea(request)).rejects.toThrow('unavailable')
    ctx.provide('rea', {
      namespace: 'local-test', options,
      connect: async () => ({ connection: { describe: () => result }, dispose }),
    })
    expect(service.reaSettings()).toEqual({ options, revision: null })
    await expect(service.configureRea(request)).rejects.toThrow('unavailable')
    ctx.provide('settings', { describe: () => [{ ns: 'local-test', revision: 3 }], update })
    expect(service.reaSettings()).toEqual({ options, revision: 3 })
    await service.configureRea(request)
    expect(update).toHaveBeenCalledExactlyOnceWith('local-test', options, 3)
    expect((await service.probeRea(signal)).engines.map(row => row.state)).toEqual([
      'discover', 'configured', 'configured', 'missing', 'missing', 'missing', 'unreadable',
    ])
    expect(dispose).toHaveBeenCalledOnce()
  } finally { await ctx.fiber.dispose() }
})
