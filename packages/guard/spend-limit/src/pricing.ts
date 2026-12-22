/** Conservative published peak-rate quotes; unknown routes cannot pass an enabled limit. */
import type { TokenUsage } from '@deepseek-ai/dsh-llm'
import type { SpendParts, SpendRate } from './types.ts'

/** Official Flash peak prices checked 2026-10-23; deployment configuration can replace them. */
export const DEFAULT_RATES: SpendRate[] = [{ providers: ['deepseek-official', 'deepseek-account'], models: ['deepseek-flash', 'deepseek-v4-flash', 'deepseek-v4-flash-vision-exp'], input: 2, cachedInput: 0.04, cacheWrite: 2, output: 8, contextTokens: 1_000_000, maxOutputTokens: 256_000, searchRequest: 0.005 }]

/**
 * Calculate a conservative request reservation using the entire configured context allowance.
 * @param rate - Matching deployment rate.
 * @param maxTokens - Exact output ceiling from the request, or the configured provider default.
 * @param searches - Maximum native search uses.
 * @returns Integer micro-CNY; rounding always increases the estimate.
 */
export function reserveCost(rate: SpendRate, maxTokens: number | undefined, searches = 0): number {
  return Math.ceil(rate.contextTokens * Math.max(rate.input, rate.cachedInput, rate.cacheWrite)
    + (maxTokens ?? rate.maxOutputTokens) * rate.output + searches * rate.searchRequest * 1_000_000)
}

/**
 * Price disjoint usage counters; reasoning tokens are already included in output tokens.
 * @param rate - Rate captured before dispatch.
 * @param usage - Complete final provider counters.
 * @param searches - Successful native search uses.
 * @returns Integer micro-CNY.
 */
export function usageCost(rate: SpendRate, usage: TokenUsage, searches = 0): number {
  const parts = usageParts(rate, usage, searches)
  return parts.input + parts.cacheRead + parts.cacheWrite + parts.output + parts.search
}

/**
 * Round the cumulative amount once per request so the displayed breakdown adds up to the billed estimate.
 * @param rate - Exact route pricing.
 * @param usage - Mutually exclusive provider counters.
 * @param searches - Successful search uses.
 * @returns Integer micro-CNY by source.
 */
export function usageParts(rate: SpendRate, usage: TokenUsage, searches = 0): SpendParts {
  const input = usage.inputTokens * rate.input
  const read = input + (usage.cacheReadTokens ?? 0) * rate.cachedInput
  const write = read + (usage.cacheWriteTokens ?? 0) * rate.cacheWrite
  const output = write + usage.outputTokens * rate.output
  return {
    input: Math.ceil(input),
    cacheRead: Math.ceil(read) - Math.ceil(input),
    cacheWrite: Math.ceil(write) - Math.ceil(read),
    output: Math.ceil(output) - Math.ceil(write),
    search: Math.ceil(output + searches * rate.searchRequest * 1_000_000) - Math.ceil(output),
  }
}
