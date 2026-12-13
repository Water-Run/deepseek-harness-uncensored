/** Keep a provider's browser inside the Session's security proxy, or start none. @module */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-security-proxy'
import { BrowserSessionError } from './error.ts'

/**
 * Whether the security proxy currently serves this Agent's conversation.
 * The call reads settings only; it issues no listener.
 * @param ctx - Provider context with an optional security proxy.
 * @param agent - Exact Agent that would own a browser.
 * @param provider - Provider identity the proxy attributes the conversation to.
 * @returns Whether a browser for this Agent must use the session proxy.
 */
export async function browserProxyCovered(ctx: Context, agent: Agent, provider: string): Promise<boolean> {
  const proxy = ctx.get('securityProxy')
  // `route` publishes the one-time off reminder; reading `get` first leaves that to tool calls.
  if (proxy === undefined || !(await proxy.get()).settings.enabled) return false
  return proxy.route(agent, provider) !== undefined
}

/**
 * Refuse a browser acquisition whose conversation the security proxy serves.
 * None of these browsers can present the session listener's proxy credentials at launch or attachment, so starting
 * one would reach targets outside the proxy.
 * @param ctx - Provider context with an optional security proxy.
 * @param agent - Exact Agent that would own a browser.
 * @param provider - Provider identity, repeated in the failure text.
 * @throws {BrowserSessionError} with code `BROWSER_PROXY_UNROUTED` when the conversation's independent proxy is enabled.
 */
export async function refuseProxiedBrowser(ctx: Context, agent: Agent, provider: string): Promise<void> {
  if (!(await browserProxyCovered(ctx, agent, provider))) return
  throw new BrowserSessionError(
    `${provider}: this security conversation runs through the independent proxy, and its browser cannot use that proxy. No browser was started. Turn the independent proxy off to use this browser.`,
    'BROWSER_PROXY_UNROUTED')
}
