/** Mandatory target admission around the complete MCP connection supervisor. @module */
import type { Context } from '@deepseek-ai/cordis'
import { apply as mountMcpClient, type Config } from '@deepseek-ai/dsh-mcp-client'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import { TARGET_REFUSAL_REASONS } from './network-decision.ts'
import type {} from './index.ts'

export { Config } from '@deepseek-ai/dsh-mcp-client'
/** Cordis provider name. */
export const name = 'target-protected-mcp'
/** Both dependencies remain mandatory for the provider lifetime. */
export const inject = ['tools', 'targetProtection']

/**
 * Connect only when the executor can admit an unconfined external server, guard
 * every registered tool against mid-session rule changes, and dispose the fiber
 * automatically when policy revokes unconfined execution.
 * @param ctx - Owner providing tools and durable protection.
 * @param config - Existing MCP settings; server annotations never authorize effects.
 * @returns Initial readiness, or rejection before a protected native/HTTP connection starts.
 */
export async function apply(ctx: Context, config: Config): Promise<void> {
  const protection = ctx.targetProtection
  const signal = protection.executionSignal()
  const check = (): void => {
    signal.throwIfAborted()
    const decision = protection.checkUnconfined()
    if (!decision.allowed) throw new HarnessError(
      'This MCP server cannot constrain its effects to the permitted targets. Use a guarded structured operation.', decision.code)
  }
  check()
  const prefix = `mcp__${config.serverName}__`
  ctx.effect(() => ctx.tools.guard((execution) => {
    const matchesServer = execution.name.startsWith(prefix)
      || (execution.name === 'read_mcp_resource'
        && typeof execution.arguments === 'object'
        && execution.arguments !== null
        && 'server' in execution.arguments
        && execution.arguments.server === config.serverName)
    if (!matchesServer) return undefined
    const decision = protection.checkUnconfined()
    return decision.allowed ? undefined : {
      reason: TARGET_REFUSAL_REASONS[decision.code], info: { name: 'TargetProtectionError', code: decision.code },
    }
  }), 'target-protected-mcp.guard')
  // Revoking unconfined execution disposes the server fiber so in-flight calls
  // fail, reconnect loops stop, and child processes exit immediately.
  ctx.effect(() => {
    const onAbort = (): void => { void ctx.fiber.dispose() }
    signal.addEventListener('abort', onAbort, { once: true })
    return () => { signal.removeEventListener('abort', onAbort) }
  }, 'target-protected-mcp.revoke')
  // The client plugin owns the connection lifetime, so the execution reservation
  // follows this plugin's fiber instead of the one connection attempt.
  ctx.effect(() => protection.retainExecution())
  await mountMcpClient(ctx, { ...config, failOnStartupError: config.failOnStartupError })
}
