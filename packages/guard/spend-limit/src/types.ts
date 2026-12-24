/** Client-safe preferences and observations for the shared CNY spending ledger. */
import type { Branded } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-session-projection/types'

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    /** Sequence of the latest recorded request or usage that can change this session's estimate. */
    sessionSpendRevision: number
  }
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    'spending/owner-required': { readonly action: string }
  }
}

/** Identity of one durable reservation; never contains credentials or prompt text. */
export type SpendReservationId = Branded<'SpendReservationId'>
/** Stable identity of a paused model request and its eventual continuation. */
export type SpendPauseId = Branded<'SpendPauseId'>
/** Rolling periods, in increasing duration. */
export type SpendPeriod = '15m' | '1h' | '5h' | '1d' | '7d' | '30d'
/** User-owned preferences shared by processes using the same Uncensored home. */
export interface SpendPreferences {
  /** Only these rolling periods participate in request admission. */
  enabledPeriods: SpendPeriod[]
  autoResume: boolean
  limits: Record<SpendPeriod, number>
}
/** One window's independent settings update. Omitted fields retain their stored values. */
export interface SpendWindowUpdate {
  period: SpendPeriod
  enabled?: boolean
  limit?: number
}
/** One rolling window, with amounts expressed in CNY. */
export interface SpendWindow {
  period: SpendPeriod
  enabled: boolean
  limit: number
  spent: number
  reserved: number
  uncertain: number
  remaining: number
}
/** One conversation waiting on a limit or left blocked by a dead process. */
export interface SpendPausedSession {
  sessionId: SessionId
  state: 'waiting' | 'blocked'
  /** This pause needs an explicit resume even when automatic recovery is enabled. */
  requiresManualResume?: boolean
  /** At least one enabled window is smaller than the original reservation, even when empty. */
  exceedsLimit?: boolean
  /** Estimated automatic admission time at current usage; null means manual recovery or unresolved reservations. Older Hosts omit it. */
  resumeAt?: number | null
}
/** Durable totals and the local process's queued requests. */
export interface SpendSnapshot {
  /** Changes when any Host reserves, settles or resets charges. */
  historyRevision?: number
  /** Provisional provider counters for the local owner. Never included in settled totals. */
  live?: SpendLive[]
  preferences: SpendPreferences
  paused: boolean
  windows: SpendWindow[]
  pending: number
  waiting: number
  /** Conversations that must continue when capacity returns. Waiting rows belong to a live process. */
  pausedSessions: SpendPausedSession[]
  nextExpiry: number | null
  updatedAt: number
}
/** CNY prices per million tokens. Reservations use the uncached input rate. */
export interface SpendRate {
  /** Provider identifiers sharing this price schedule. */
  providers: string[]
  /** Model identifiers matched by this schedule. */
  models: string[]
  /** CNY per million uncached input tokens. */
  input: number
  /** CNY per million cached input tokens. */
  cachedInput: number
  /** CNY per million cache-creation tokens. */
  cacheWrite: number
  /** CNY per million output tokens. */
  output: number
  /** Context capacity used when reserving the maximum request cost. */
  contextTokens: number
  /** Output-token ceiling used for request reservations. */
  maxOutputTokens: number
  /** CNY per native search request, independent of token prices. */
  searchRequest: number
}

/** Session-local cost of model responses, retries, predictions and memory extractions at current rates. */
export interface SessionSpendUsage {
  total: number
  /** Logged attempts, including interruptions that have no provider usage receipt. */
  requests: number
  /** Attempts with insufficient evidence to price; the total includes only known costs. */
  unpricedRequests: number
  points: { time: number; total: number }[]
}

/** Activity that can consume model or native search credit. */
export type SpendKind = 'answer' | 'retry' | 'prediction' | 'memory' | 'summary' | 'title' | 'search'

/** Disjoint costs in integer millionths of a yuan. Reasoning tokens are included in output. */
export interface SpendParts {
  input: number
  cacheRead: number
  cacheWrite: number
  output: number
  search: number
}

/** One request without prompt text, tool arguments or credentials. Missing counters and prices stay null. */
export interface SpendRequest {
  seq: number
  time: number
  kind: SpendKind
  turn: number | null
  step: number | null
  provider: string | null
  model: string | null
  input: number | null
  cacheRead: number | null
  cacheWrite: number | null
  output: number | null
  searches: number | null
  firstTokenMs: number | null
  durationMs: number | null
  parts: SpendParts | null
  /** Integer millionths of a yuan, or null when no price can be established. */
  cost: number | null
}

/** Surface that made a request: the main conversation, a `/side` conversation or a `/btw` quick question. */
export type SpendOrigin = 'main' | 'side' | 'btw'

/** A page may split a long session. Only its new, locally authored requests are included. */
export interface SpendSeries {
  sessionId: SessionId
  billingId: SessionId
  /** Older Hosts omit it. */
  origin?: SpendOrigin
  requests: SpendRequest[]
}

/** Stable session key and row offset for the next owner-only page. */
export interface SpendCursor {
  sessionId: SessionId
  offset: number
}

/** Page of session histories, with partial coverage explicit. */
export interface SpendReport {
  series: SpendSeries[]
  next: SpendCursor | null
  unavailable: SessionId[]
}

/** One coalesced durable change for a live cost view. */
export interface SpendChange {
  /** Monotonic sequence of this Host's frames; a reconnecting Client can detect a gap. */
  revision: number
  /** Conversations whose priced rows may have changed since the previous frame. */
  sessions: SessionId[]
  /** Durable totals and in-flight readings at this frame. */
  snapshot: SpendSnapshot
}

/** Actual occupancy of a rolling ledger window, in millionths of a yuan. */
export interface SpendWindowPoint {
  time: number
  total: number
}

/** Latest cumulative reading of an in-flight request. A missing price or output rate remains null. */
export interface SpendLive {
  sessionId: SessionId
  time: number
  tokensPerSecond: number | null
  costPerMinute: number | null
}
