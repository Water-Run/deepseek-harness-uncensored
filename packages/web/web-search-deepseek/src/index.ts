/**
 * Register a DeepSeek-backed provider in `ctx.web`. It calls the Anthropic-compatible Messages API
 * with native `web_search_20250305`. A search initiated by a Session on the DeepSeek account route
 * authenticates with the account token when the account service allows the search endpoint;
 * other searches use a configured API-key reference. A model credential is confined to the model
 * origin. An API-key conversation without a separate search endpoint follows its configured gateway.
 * The provider reports itself not ready for a model request whose search would have no usable credential.
 * @module @deepseek-ai/dsh-web-search-deepseek
 */
import type { Volatile } from '@deepseek-ai/cordis'

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-agent'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type { DeepSeekAuthRequest } from '@deepseek-ai/dsh-deepseek-auth'
import { launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment'
import { resolveAdapterOptions } from '@deepseek-ai/dsh-llm-deepseek-api-key'
import type {} from '@deepseek-ai/dsh-session'
import { WebError } from '@deepseek-ai/dsh-web'
import {
  DeepSeekSearchProvider,
  DEEPSEEK_DEFAULT_API_VERSION,
  DEEPSEEK_DEFAULT_BASE_URL,
  DEEPSEEK_DEFAULT_MAX_TOKENS,
  DEEPSEEK_DEFAULT_MAX_USES,
  DEEPSEEK_DEFAULT_MODEL,
  messagesSearchEndpoint,
} from './provider.ts'
import type { DeepSeekSearchLlmRequest, DeepSeekSearchProviderOptions } from './provider.ts'
import type { AnthropicResponse } from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * Admit and observe the provider-specific paid search exchange.
     * @mode waterfall
     * @param request - Logged, credential-free request.
     * @param signal - Caller cancellation.
     * @param next - Next observer or the HTTP exchange.
     */
    'web/deepseek-search-request'(request: DeepSeekSearchLlmRequest, signal: AbortSignal | undefined, next: () => Promise<AnthropicResponse>): Promise<AnthropicResponse>
  }
}

export {
  DeepSeekSearchProvider,
  DEEPSEEK_DEFAULT_API_VERSION,
  DEEPSEEK_DEFAULT_BASE_URL,
  DEEPSEEK_DEFAULT_MAX_TOKENS,
  DEEPSEEK_DEFAULT_MAX_USES,
  DEEPSEEK_DEFAULT_MODEL,
  DEEPSEEK_PROVIDER_ID,
} from './provider.ts'
export type { DeepSeekSearchLlmRequest, DeepSeekSearchProviderOptions } from './provider.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'web-search-deepseek'

/** The web seam this provider registers into. */
export const inject = ['web', 'deepseekAuth']

const DEFAULT_API_KEY_ENV = 'DEEPSEEK_API_KEY'

/** Plugin config (all optional — `apply` fills env-var and constant defaults). */
export interface Config {
  /** Literal DeepSeek API key; prefer {@link apiKeyEnv} so no secret enters configuration files. */
  apiKey: Volatile<string | undefined>
  /** Credential reference resolved for each search; defaults to `DEEPSEEK_API_KEY`. */
  apiKeyEnv: Volatile<string>
  /** Anthropic-compatible endpoint base; `/messages` is appended. */
  baseURL: Volatile<string | undefined>
  /** Anthropic-format model name. Defaults to `deepseek-v4-flash`. */
  model: Volatile<string>
  /** `anthropic-version` header value. Defaults to `2023-06-01`. */
  apiVersion: Volatile<string>
  /** Upper bound on generated tokens for the Messages request. Defaults to 4096. */
  maxTokens: Volatile<number>
  /** Maximum `web_search` server-tool uses per request. Defaults to 5. */
  maxUses: Volatile<number>
}

export const Config = z.object({
  apiKey: z.string().role('secret').volatile(),
  apiKeyEnv: z.string().role('credential-ref').default(DEFAULT_API_KEY_ENV).volatile(),
  // Declared here rather than only at the use site: a configuration surface
  // renders the resolved section, so a default the schema does not carry reads
  // there as no value at all.
  baseURL: z.string().volatile(),
  model: z.string().default(DEEPSEEK_DEFAULT_MODEL).volatile(),
  apiVersion: z.string().default(DEEPSEEK_DEFAULT_API_VERSION).volatile(),
  maxTokens: z.number().step(1).min(1).default(DEEPSEEK_DEFAULT_MAX_TOKENS).volatile(),
  maxUses: z.number().step(1).min(1).default(DEEPSEEK_DEFAULT_MAX_USES).volatile(),
})

/** Explicit endpoint override for the auxiliary search. */
const SEARCH_BASE_URL_ENV = 'DEEPSEEK_SEARCH_BASE_URL'

/** Provider route id `dsh-llm-deepseek-account` registers; `request/context` events record it per Session. */
const API_KEY_PROVIDER = 'deepseek-official'
const SEARCH_DEFAULT_ORIGIN = new URL(DEEPSEEK_DEFAULT_BASE_URL).origin

/** Settings namespace carrying this provider's endpoint, model, and key reference. */
export const WEB_SEARCH_DEEPSEEK_SETTINGS_NAMESPACE = 'web-search-deepseek'

/** Options for one search, with the key reference the readiness check reads. */
type SearchOptions = DeepSeekSearchProviderOptions & {
  /**
   * The request a search to `endpoint` makes for a model request on `route`, or `undefined` when the literal key is
   * the only credential it can send.
   */
  readonly authRequest: (route: string | undefined, endpoint: string) => DeepSeekAuthRequest | undefined
}

/**
 * Project one resolved section into the options the provider serves its next
 * search with. Environment fallbacks stay here rather than in the provider:
 * every value it reads is already fully defaulted.
 * @param ctx - plugin context supplying the credential and environment planes.
 * @param config - the currently authoritative section.
 * @param route - model provider route for this search, when known.
 * @returns options for one search.
 */
function resolveOptions(
  ctx: Context, config: { [K in keyof Config]: ReturnType<Config[K]['get']> }, route: string | undefined,
): SearchOptions {
  const environment = launchEnvironmentOf(ctx)
  const explicitBaseURL = config.baseURL ?? environment.get(SEARCH_BASE_URL_ENV)?.value
  let baseURL = explicitBaseURL ?? DEEPSEEK_DEFAULT_BASE_URL
  let apiKeyEnv = credentialRef(config.apiKeyEnv)
  const literalApiKey = config.apiKey !== undefined && config.apiKey.length > 0
    ? config.apiKey
    : undefined
  let keyError: WebError | undefined
  if (literalApiKey === undefined) {
    try {
      const model = ctx.get('deepseekApiKeyRoute')?.activeOptions() ?? (environment.get('DEEPSEEK_BASE_URL') === undefined
        ? undefined : resolveAdapterOptions({}, environment))
      if (model !== undefined) {
        const modelOrigin = new URL(model.baseURL).origin
        if (route === API_KEY_PROVIDER && explicitBaseURL === undefined && modelOrigin !== SEARCH_DEFAULT_ORIGIN
          && config.apiKeyEnv === DEFAULT_API_KEY_ENV) {
          baseURL = model.baseURL
          apiKeyEnv = model.apiKeyEnv
        }
        if (apiKeyEnv === model.apiKeyEnv && URL.canParse(baseURL) && new URL(baseURL).origin !== modelOrigin) {
          keyError = new WebError(
            'The Messages search endpoint and the model API key belong to different origins. Set the search Base URL'
            + ' to the model origin or configure a separate search API key reference.',
            'WEB_PROVIDER_CREDENTIAL_ORIGIN_MISMATCH',
          )
        }
      }
    } catch (cause) {
      keyError = new WebError('Correct the DeepSeek model endpoint before using a referenced key for Messages search.',
        'WEB_PROVIDER_MISCONFIGURED', { cause })
    }
  }
  const authRequest = (provider: string | undefined, endpoint: string): DeepSeekAuthRequest | undefined => {
    // The account sign-in pays only for a conversation on the account route, and only through that route.
    const accountConversation = ctx.deepseekAuth.routeKind(provider) === 'account'
    if ((literalApiKey !== undefined || keyError !== undefined) && !accountConversation) return undefined
    return {
      consumer: name,
      // A literal key is this provider's own credential, so beside it only the account sign-in is asked for.
      accepts: literalApiKey === undefined && keyError === undefined ? ['account', 'api-key'] : ['account'],
      billing: accountConversation ? 'auto' : 'api-key',
      route: provider,
      destination: { url: endpoint },
      // The referenced key is this provider's own too: it goes to the search endpoint, whatever the API-key route uses.
      connections: { 'api-key': { baseURL, reference: apiKeyEnv } },
      // Official DeepSeek expects `x-api-key`; an Anthropic-compatible proxy may expect `Authorization: Bearer`.
      apiKeyHeaders: ['x-api-key', 'authorization'],
    }
  }
  return {
    ...literalApiKey === undefined ? {} : { apiKey: literalApiKey },
    authRequest,
    authorize: async (endpoint, signal) => {
      const request = authRequest(route, endpoint)
      const released = request && await ctx.deepseekAuth.authorize(request, signal)
      if (!released && keyError) throw keyError
      return released
    },
    apiKeyEnv,
    baseURL,
    model: config.model,
    apiVersion: config.apiVersion,
    maxTokens: config.maxTokens,
    maxUses: config.maxUses,
    dispatch: (request, signal, send) => ctx.waterfall('web/deepseek-search-request', request, signal, send),
    recordRequest: (request) => {
      ctx.get('agents')?.currentInitiator()?.session.append(
        'web/deepseek-search-llm-request',
        request,
      )
    },
  }
}

/**
 * Whether the search a model request on `route` would make has a credential, checked in the order
 * the search resolves them: the account token first on the account route, then the API key. A failed
 * read answers false, because the search fails on that read instead of trying the next credential.
 * Only presence is checked: the API key's value is not read and the endpoint is not contacted, so a
 * wrong key or an endpoint without native search still counts as configured.
 * @param ctx - plugin context supplying the account, credential, and environment planes.
 * @param options - options the next search would use.
 * @param route - provider route of the model request being assembled.
 * @returns whether the account token or an API key is available to that search.
 */
async function searchConfigured(
  ctx: Context, options: SearchOptions, route: string | undefined,
): Promise<boolean> {
  const endpoint = messagesSearchEndpoint(options.baseURL)
  if (endpoint === undefined) return false
  const request = options.authRequest(route, endpoint)
  for (const candidate of request === undefined ? [] : ctx.deepseekAuth.candidates(request)) {
    // The search stops at a route whose settings do not resolve before it reads any credential.
    if ('unresolved' in candidate) return false
    try { if (await candidate.configured()) return true }
    catch (_unreadableCredential) { return false /* The search fails on this read before it tries the next credential. */ }
  }
  return options.apiKey !== undefined
}

/**
 * Register the DeepSeek search provider with `ctx.web`. Its `ready()` answers whether a
 * search for a model request on the given route would have a credential to send.
 */
export function apply(ctx: Context, config: Config): void {
  const options = (route: string | undefined) => resolveOptions(ctx, {
    apiKey: config.apiKey.get(), apiKeyEnv: config.apiKeyEnv.get(), baseURL: config.baseURL.get(), model: config.model.get(),
    apiVersion: config.apiVersion.get(), maxTokens: config.maxTokens.get(), maxUses: config.maxUses.get(),
  }, route)
  const provider = new DeepSeekSearchProvider(() => options(ctx.get('agents')?.currentInitiator()?.session.requestContext()?.provider))
  ctx.web.registerSearchProvider({
    id: provider.id,
    description: provider.description,
    available: () => provider.available(),
    ready: llmProvider => searchConfigured(ctx, options(llmProvider), llmProvider),
    search: (request, signal) => provider.search(request, signal),
  })
}
