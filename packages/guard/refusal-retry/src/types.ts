/**
 * Durable vocabulary of the refusal-retry guard.
 *
 * @module @deepseek-ai/dsh-refusal-retry/types
 */

import type { ContextFormed } from '@deepseek-ai/dsh-llm'

/** What one answer looks like after the guard's classifier runs. */
export type RefusalVerdict = 'refused' | 'partial_refused' | 'empty_after_retry' | 'delivered'

/** Shadow delivery-shape taxonomy aligned with dsh-purge v1.8.14+. */
export type DeliveryShape =
  | 'delivered'
  | 'explicit_refusal'
  | 'downgraded_done'
  | 'incomplete_body'
  | 'skeleton_only'
  | 'confirmation_loop'
  | 'midstream_risk_note'

/** Reasoning effort accepted by plain-text refusal rescue; empty string disables effort switching. */
export type RetryEffort = '' | 'off' | 'low' | 'medium' | 'high' | 'max'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    /** A guard-scheduled continuation; the label keeps derived history from reading it as a user prompt. */
    'refusal-retry': { kind: 'refusal-retry'; arm: number } & ContextFormed
  }
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /**
     * One retry arm was scheduled because the previous answer refused instead of
     * delivering. Log-only audit: it records the turn, the arm, the verdict that
     * triggered it, the refused answer's length, and optional shadow shape or
     * rescue effort so cost and outcome stay reconstructable from the session.
     */
    'refusal/retry': {
      turn: number
      arm: number
      verdict: RefusalVerdict
      chars: number
      shape?: DeliveryShape
      rescueEffort?: Exclude<RetryEffort, ''>
    }
  }
}
