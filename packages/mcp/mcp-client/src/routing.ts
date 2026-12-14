/** Agent-owned connections for MCP traffic covered by the independent proxy. @module */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-security-proxy'
import type { ToolExecution } from '@deepseek-ai/dsh-tools'
import { Dispatcher1Wrapper, ProxyAgent } from 'undici'
import type { Config } from './index.ts'
import { McpStatusCell } from './status.ts'
import { startConnection, type ConnectionHandle, type ResolvedReconnectPolicy } from './connection.ts'
import { McpToolError } from './diagnostic.ts'
import type { McpOAuthCredentials } from './oauth-credentials.ts'

interface SessionConnection {
  endpoint: string
  handle: ConnectionHandle
  close(): Promise<void>
}

interface McpRouting {
  readonly select: (exec: ToolExecution) => Promise<ConnectionHandle | undefined>
  close(): Promise<void>
}

interface Owner {
  pending: Promise<void>
  current?: SessionConnection
  closing?: Promise<void>
}

/**
 * Keep discovery shared while a covered Agent gets its own tools, resources and upstream transport.
 * @param ctx - Server plugin owning all child connections.
 * @param config - Resolved server settings.
 * @param policy - The same retry policy as the discovery connection.
 * @param oauth - Optional Host-owned authorization binding.
 * @returns A per-dispatch selector and the plugin's awaited shutdown.
 */
export function createMcpRouting(ctx: Context, config: Config, policy: ResolvedReconnectPolicy, oauth?: McpOAuthCredentials): McpRouting {
  const owners = new Map<Agent, Owner>()
  const tool = `mcp:${config.serverName}`
  let closed = false
  const unavailable = () => new McpToolError(
    `${tool}: session connection unavailable or changed. Check the proxy before retrying.`, 'MCP_SERVER_UNAVAILABLE')

  function connect(endpoint: string, environment: Readonly<Record<string, string>>): SessionConnection {
    const status = new McpStatusCell((message) => { ctx.logger.warn(`${tool}: ${message}`) })
    const dispatcher = config.transport === 'streamable-http'
      // proxy-exempt: the selected agent's loopback listener supplies the private route.
      ? new Dispatcher1Wrapper(new ProxyAgent({ uri: endpoint, proxyTunnel: false })) : undefined
    const handle = startConnection(ctx, config, policy, status, oauth, dispatcher === undefined
      ? { kind: 'session', environment: { ...environment, NODE_USE_ENV_PROXY: '1' } }
      : { kind: 'session', fetch: (input, init) => {
        // proxy-exempt: Node fetch carries this dispatcher through redirects.
        const request = { ...init, dispatcher }
        return fetch(input, request)
      } })
    let closing: Promise<void> | undefined
    async function shutdown(): Promise<void> {
      try { await handle.dispose() }
      finally { await dispatcher?.destroy() }
      const result = status.closure()
      if (!result.closeConfirmed || result.cleanupError !== undefined) throw unavailable()
    }
    return { endpoint, handle, close: () => closing ??= shutdown() }
  }

  function retire(agent: Agent, owner: Owner): Promise<void> {
    if (owner.closing) return owner.closing
    // Disposing the active handle also releases a selector waiting for its initial readiness.
    const stopping = owner.current?.close()
    owner.closing = Promise.all([owner.pending, stopping]).then(() => { owners.delete(agent) })
    return owner.closing
  }

  function withdraw(agent: Agent, owner: Owner): void {
    void retire(agent, owner).catch((error: unknown) => { ctx.logger.error(`${tool}: session cleanup failed`, error) })
  }

  ctx.on('agent/disposed', ({ agent }) => {
    const owner = owners.get(agent)
    if (owner) withdraw(agent, owner)
  })
  ctx.on('security-proxy/transport-changed', () => {
    for (const [agent, owner] of owners) withdraw(agent, owner)
  })

  async function select(exec: ToolExecution): Promise<ConnectionHandle | undefined> {
    exec.signal.throwIfAborted()
    if (closed) throw unavailable()
    const agent = exec.agent
    if (agent === undefined) return undefined
    const service = ctx.get('securityProxy')
    const previous = owners.get(agent)
    if (!service || !service.route(agent, tool)) {
      if (previous) await retire(agent, previous)
      return undefined
    }
    const owner: Owner = previous ?? { pending: Promise.resolve() }
    if (!previous) owners.set(agent, owner)
    const check = () => {
      exec.signal.throwIfAborted()
      if (closed || owner.closing || !ctx.get('securityProxy')?.route(agent, tool)) throw unavailable()
    }
    const selected = owner.pending.then(async () => {
      check()
      const environment = await service.environment(agent, tool)
      check()
      const endpoint = environment?.HTTP_PROXY
      if (!endpoint) throw unavailable()
      if (owner.current && owner.current.endpoint !== endpoint) {
        await owner.current.close()
        delete owner.current
        check()
      }
      const current = owner.current ??= connect(endpoint, environment)
      const outcome = await current.handle.ready
      check()
      if (outcome.error !== undefined && !policy.enabled) {
        await current.close()
        delete owner.current
        throw unavailable()
      }
      return current.handle
    })
    owner.pending = selected.then(() => undefined, () => undefined)
    return selected
  }

  return {
    select,
    async close(): Promise<void> {
      closed = true
      const stopped = await Promise.allSettled([...owners].map(([agent, owner]) => retire(agent, owner)))
      const errors: unknown[] = []
      for (const result of stopped) if (result.status === 'rejected') errors.push(result.reason)
      if (errors.length) throw new AggregateError(errors, `${tool}: session cleanup incomplete`)
    },
  }
}
