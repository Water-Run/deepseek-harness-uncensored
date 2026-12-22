/** In-process cumulative provider readings, separate from durable final usage and model inputs. */
import type { GenerateOptions, TokenUsage } from './types.ts'

interface Reading { time: number; usage: TokenUsage }
interface Observation { current?: Reading }
const observations = new WeakMap<GenerateOptions<string>, Observation>()

/**
 * Observe cumulative provider counts without adding a stream event or mutating a request.
 * @param request - Original request supplied to the stream waterfall.
 * @returns A per-dispatch reading. Dispose when iteration ends, including cancellation.
 */
export function observeUsageProgress(request: GenerateOptions<string>): Disposable & { readonly current?: Reading } {
  const state: Observation = {}
  observations.set(request, state)
  return Object.assign(state, {
    [Symbol.dispose]() {
      if (observations.get(request) === state) observations.delete(request)
    },
  })
}

/**
 * Carry the same observation through the runtime's per-adapter message projection.
 * @param original - Request from the waterfall.
 * @param projected - Options actually sent to the adapter.
 */
export function forwardUsageProgress(original: GenerateOptions<string>, projected: GenerateOptions<string>): void {
  const state = observations.get(original)
  if (state && projected !== original) observations.set(projected, state)
}

/**
 * Publish an intermediate cumulative count without influencing settlement or replay.
 * @param options - Active adapter request.
 * @param usage - Counters validated by the provider adapter.
 */
export function reportUsageProgress(options: GenerateOptions<string>, usage: TokenUsage): void {
  const state = observations.get(options)
  if (state) state.current = { time: Date.now(), usage: { ...usage } }
}
