import { expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import TypertRegistry from '@deepseek-ai/dsh-typert-registry'
import { apply as gateway, inject as gatewayInject } from '@deepseek-ai/dsh-api-gateway/client'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import { apply, inject } from '../src/client/index.ts'

/** A page whose Remote assembly has mounted over the Gateway and a connection that must stay unused. */
async function mountAssembly() {
  const ctx = new Context()
  await ctx.plugin(TypertRegistry)
  ctx.provide('connection', {
    interactions: 'none', isLoopback: true,
    generation: { getSnapshot: () => undefined, subscribe: () => () => {} },
    state: { getSnapshot: () => undefined, subscribe: () => () => {} },
    reconnect: () => {}, registerGenerationSource: () => () => {}, start: () => ({ stop: () => {} }),
    openWebSocket: () => { throw new Error('namespace assembly must not open a socket') },
    rpc: {
      call: async () => { throw new Error('namespace assembly must not call the Host') },
      open: async function *() { throw new Error('namespace assembly must not open a stream') },
    },
  } satisfies ConnectionHandle)
  await ctx.plugin({ inject: gatewayInject, apply: gateway })
  const mounted = ctx.plugin({ inject, apply })
  await mounted
  return { ctx, mounted }
}

it('mounts the application Remote namespaces together and retracts them on disposal', async () => {
  const { ctx, mounted } = await mountAssembly()
  try {
    expect(typeof ctx.remote.dynamicCordisRunner.syncInspectManifest).toBe('function')
    expect(typeof ctx.remote.memory.describe).toBe('function')
    expect(typeof ctx.remote.memory.deleteRecord).toBe('function')
    expect(typeof ctx.remote.modeDossiers.inventory).toBe('function')
    expect(typeof ctx.remote.securityProxy.get).toBe('function')
    expect(typeof ctx.remote.actionCards.act).toBe('function')
    expect(typeof ctx.remote.pluginRecommendations.describe).toBe('function')
    await mounted.dispose()
    expect(ctx.get('remote.memory')).toBeUndefined()
    expect(ctx.get('remote.actionCards')).toBeUndefined()
    expect(ctx.get('remote.pluginRecommendations')).toBeUndefined()
  } finally { await ctx.fiber.dispose() }
})

it('mounts the connectorAccounts namespace the connector account page surfaces inject', async () => {
  const { ctx, mounted } = await mountAssembly()
  try {
    expect(ctx.get('remote.connectorAccounts')).toBeDefined()
    expect(typeof ctx.remote.connectorAccounts.start).toBe('function')
    expect(typeof ctx.remote.connectorAccounts.cancel).toBe('function')
    await mounted.dispose()
    expect(ctx.get('remote.connectorAccounts')).toBeUndefined()
  } finally { await ctx.fiber.dispose() }
})
