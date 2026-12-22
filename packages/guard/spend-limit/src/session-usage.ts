/** Compact, incremental usage facts shared by the session footer, detail table and account report. */
import { assistantStreamFirstTokenTime, lastAssistantStreamChunk } from '@deepseek-ai/dsh-llm'
import type { SessionEvent, SessionLogOffset } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-llm-retry/types'
import type {} from '@deepseek-ai/dsh-memory/types'
import type { TokenUsage } from '@deepseek-ai/dsh-llm'
import type { Branded } from '@deepseek-ai/dsh-brand'
import { usageParts } from './pricing.ts'
import type { SessionSpendUsage, SpendKind, SpendRate, SpendRequest } from './types.ts'

const MAX_POINTS = 240
type ModelRoute = { readonly provider: string; readonly model: string }
type Stamp = Pick<SessionEvent, 'seq' | 'time'>
type BillingEvent = SessionEvent | (Stamp & (
  | { readonly type: 'input/prediction'
    readonly data: {
      readonly phase: 'request' | 'result'
      readonly requestId?: Branded<'PredictionRequestId'>
      readonly request?: ModelRoute
      readonly usage?: TokenUsage
    } }
  | { readonly type: 'session/title-llm-request'; readonly data: { readonly route: ModelRoute } }
  | { readonly type: 'compaction/summary'; readonly data: ModelRoute & { readonly usage?: TokenUsage; readonly llmStreamCall?: true } }
  | { readonly type: 'web/deepseek-search-llm-request'; readonly data: { readonly body: { readonly model: string } } }
))

/** One exact session history cut and the prefix it inherited from another session. */
export interface SessionSpendLog {
  readonly events: readonly BillingEvent[]
  readonly inheritedEventCount: SessionLogOffset
}

/** Extra provider counters keyed by the original title or search request in this session. */
export interface AuxiliaryUsage {
  usage?: TokenUsage | undefined
  searches: number
  durationMs: number
}

interface Fact {
  seq: number
  time: number
  kind: SpendKind
  turn: number | null
  step: number | null
  provider: string | null
  model: string | null
  firstTokenMs: number | null
  durationMs: number | null
  usage: TokenUsage | undefined
}

interface Receipt {
  fact: Fact
  replaces?: number
  previous?: Receipt | undefined
}

interface UsageState {
  inherited: number
  route?: ModelRoute
  turn?: number
  step?: number
  started?: number
  retry?: boolean
  last?: { turn: number; step: number; seq: number } | undefined
  pending: ReadonlyMap<string, Fact>
  head?: Receipt
}

function initial(inherited: number): UsageState { return { inherited, pending: new Map() } }

function fact(state: UsageState, event: Stamp, kind: SpendKind, route?: ModelRoute, usage?: TokenUsage): Fact {
  return { seq: event.seq, time: event.time, kind, turn: state.turn ?? null, step: state.step ?? null,
    provider: route?.provider ?? null, model: route?.model ?? null, firstTokenMs: null, durationMs: null, usage }
}

function add(state: UsageState, row: Fact, replaces?: number): UsageState {
  return { ...state, head: { fact: row, previous: state.head, ...(replaces === undefined ? {} : { replaces }) } }
}

function applyUsage(state: UsageState, event: BillingEvent): UsageState {
  if (event.type === 'request/header') {
    const { provider, model } = event.data.header.config
    return { ...state, route: { provider, model } }
  }
  if (event.seq < state.inherited) return state
  switch (event.type) {
    case 'step/start':
    case 'llm/retry-started':
      return { ...state, turn: event.data.turn, step: event.data.step, started: event.time,
        last: undefined, retry: event.type === 'llm/retry-started' }
    case 'session/title-llm-request':
      return add(state, fact(state, event, 'title', event.data.route))
    case 'compaction/summary':
      return event.data.llmStreamCall || event.data.usage
        ? add(state, fact(state, event, 'summary', event.data, event.data.usage)) : state
    case 'web/deepseek-search-llm-request':
      return add(state, fact(state, event, 'search', { provider: 'deepseek-official', model: event.data.body.model }))
    case 'memory/extraction':
    case 'input/prediction': {
      const key = event.type + ':' + (event.data.requestId ?? String(event.seq))
      const pending = new Map(state.pending)
      if (event.data.phase === 'request') {
        const prediction = event.type === 'input/prediction'
        pending.set(key, fact(state, event, prediction ? 'prediction' : 'memory', prediction ? event.data.request : event.data))
        return { ...state, pending }
      }
      const start = pending.get(key)
      if (!start || event.data.requestId === undefined) return state
      pending.delete(key)
      return add({ ...state, pending }, { ...start, seq: event.seq, time: event.time,
        usage: event.data.usage, durationMs: Math.max(0, event.time - start.time) })
    }
    case 'assistant/attempt':
    case 'assistant/message': {
      const { turn, step, stream } = event.data
      const usage = event.type === 'assistant/message' && event.data.usage !== undefined
        ? event.data.usage : lastAssistantStreamChunk(stream, 'usage')?.usage
      const first = assistantStreamFirstTokenTime(stream)
      const start = state.turn === turn && state.step === step ? state.started : undefined
      const replaces = state.last?.turn === turn && state.last.step === step ? state.last.seq : undefined
      return add({ ...state, last: { turn, step, seq: event.seq } }, {
        ...fact(state, event, state.retry && start !== undefined ? 'retry' : 'answer', state.route, usage),
        turn, step, firstTokenMs: start !== undefined && first !== undefined && first >= start ? first - start : null,
        durationMs: start !== undefined && event.time >= start ? event.time - start : null,
      }, replaces)
    }
    // Other plugins' session events do not change cost facts.
    default: return state
  }
}

/** The Session data owner evaluates only the newly appended suffix on subsequent reads. */
export const spendFacts = {
  key: 'spend-request-facts',
  init: (_header: object, inherited: SessionLogOffset) => initial(inherited),
  apply: applyUsage,
}

/**
 * Price a projection without retaining prompts or response blocks.
 * @param state - Session data's immutable fold.
 * @param rates - Active rate table.
 * @param auxiliary - Title and native search receipts for this exact session.
 * @returns Every distinct request in chronological order, including unpriced requests.
 */
export function spendRows(state: UsageState, rates: readonly SpendRate[],
  auxiliary: ReadonlyMap<number, AuxiliaryUsage> = new Map()): SpendRequest[] {
  const rows: SpendRequest[] = []
  const superseded = new Set<number>()
  const price = ({ usage: original, ...row }: Fact): void => {
    const receipt = row.kind === 'title' || row.kind === 'search' ? auxiliary.get(row.seq) : undefined
    const usage = receipt?.usage ?? original
    const rate = rates.find(value => row.provider !== null && value.providers.includes(row.provider)
      && row.model !== null && value.models.includes(row.model))
    const parts = rate && usage ? usageParts(rate, usage, receipt?.searches) : null
    rows.push({ ...row, durationMs: receipt?.durationMs ?? row.durationMs,
      input: usage?.inputTokens ?? null, output: usage?.outputTokens ?? null,
      cacheRead: usage ? usage.cacheReadTokens ?? 0 : null, cacheWrite: usage ? usage.cacheWriteTokens ?? 0 : null,
      searches: row.kind === 'search' ? receipt?.searches ?? null : 0,
      parts, cost: parts === null ? null : parts.input + parts.cacheRead + parts.cacheWrite + parts.output + parts.search })
  }
  for (let head = state.head; head; head = head.previous) {
    if (head.replaces !== undefined) superseded.add(head.replaces)
    if (!superseded.has(head.fact.seq)) price(head.fact)
  }
  for (const pending of state.pending.values()) price(pending)
  return rows.sort((a, b) => a.time - b.time || a.seq - b.seq)
}

/** Combine independent charges for a footer without downsampling the totals.
 * @param rows - Rows from the owning session and its side generations.
 * @returns Priced CNY, coverage counts and a bounded cumulative curve.
 */
export function spendSummary(rows: readonly SpendRequest[]): SessionSpendUsage {
  let total = 0, unknown = 0
  const ordered = rows.toSorted((a, b) => a.time - b.time)
  const points: SessionSpendUsage['points'] = []
  const stride = Math.max(1, (ordered.length - 1) / (MAX_POINTS - 1))
  for (const [index, row] of ordered.entries()) {
    if (row.cost === null) unknown++
    else total += row.cost
    if (index === Math.round(points.length * stride)) points.push({ time: row.time, total: total / 1_000_000 })
  }
  return { total: total / 1_000_000, requests: ordered.length, unpricedRequests: unknown, points }
}

/**
 * Estimate request usage from independent session histories.
 * @param events - Events of the main session.
 * @param rates - Current deployment prices.
 * @param inheritedEventCount - Prefix already paid for by an ancestor.
 * @param related - Side conversations, each with its own fork watermark.
 * @returns The bounded session footer summary.
 */
export function sessionSpendUsage(
  events: readonly BillingEvent[], rates: readonly SpendRate[], inheritedEventCount: SessionLogOffset,
  related: readonly SessionSpendLog[] = [],
): SessionSpendUsage {
  const rows = [{ events, inheritedEventCount }, ...related].flatMap(log =>
    spendRows(log.events.reduce(applyUsage, initial(log.inheritedEventCount)), rates))
  return spendSummary(rows)
}
