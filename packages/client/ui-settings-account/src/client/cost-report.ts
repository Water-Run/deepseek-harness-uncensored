/** Report calculations use integer millionths of a yuan until formatting. */
import Big from 'big.js'
import type { BalanceSnapshot } from '@deepseek-ai/dsh-balance/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendKind, SpendOrigin, SpendParts, SpendRequest, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'

const quickQuestionPattern = /^session-btw-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u

/**
 * Identify the owning conversation billed for a side or quick question.
 * @param entry - Session summary carrying optional origin, side metadata, and parent link.
 * @returns The paying parent session id, or undefined when the entry pays for itself.
 */
export function payerOf(entry: {
  id: SessionId
  origin?: string | undefined
  parentId?: SessionId | undefined
  projectionValues?: { sessionListMetadata?: { side?: unknown } | undefined } | undefined
} | undefined): SessionId | undefined {
  if (entry === undefined) return undefined
  const aside = entry.origin === 'side'
    || entry.projectionValues?.sessionListMetadata?.side !== undefined
    || quickQuestionPattern.test(entry.id)
  return aside ? entry.parentId : undefined
}

/** A request keeps the bill owner, the conversation that generated it and the surface it came from. */
export type Charge = Required<Omit<SpendSeries, 'requests'>> & SpendRequest
/** Display order of the surfaces sharing one bill. */
export const origins = ['main', 'side', 'btw'] as const satisfies readonly SpendOrigin[]
/** Display order of disjoint usage charges. */
export const components = ['input', 'cacheRead', 'cacheWrite', 'output', 'search'] as const satisfies readonly (keyof SpendParts)[]
/** Display order of activities in the time breakdown. */
export const activities = ['answer', 'retry', 'title', 'summary', 'prediction', 'memory', 'search'] as const satisfies readonly SpendKind[]
/** Background activities that support a conversation without answering the user. */
export const auxiliary: readonly SpendKind[] = ['title', 'summary', 'prediction', 'memory']
/** Label keys of the activities. `cost.title` names the report itself. */
export const activityLabels = {
  answer: 'cost.answer', retry: 'cost.retry', title: 'cost.titleGen', summary: 'cost.summary',
  prediction: 'cost.prediction', memory: 'cost.memory', search: 'cost.search',
} as const satisfies Record<SpendKind, string>
/** Milliseconds in one day of a rolling window. */
export const day = 86_400_000

/**
 * Attribute every page row to its bill.
 * @param series - Pages from the Host. Hosts before origins only separate a side question by its parent bill.
 * @returns Charges in settlement order.
 */
export function chargesOf(series: readonly SpendSeries[]): Charge[] {
  return series.flatMap(({ sessionId, billingId, origin = sessionId === billingId ? 'main' : 'side', requests }) =>
    requests.map(row => ({ sessionId, billingId, origin, ...row }))).sort((a, b) => a.time - b.time)
}

/**
 * Combine prices without charging unpriced requests.
 * @param rows - Rows with or without prices.
 * @returns Sum of the known costs.
 */
export function sum(rows: readonly SpendRequest[]): number {
  return rows.reduce((value, row) => value + (row.cost ?? 0), 0)
}

/**
 * Format a micro-CNY amount without losing sub-cent changes.
 * @param value - Integer micro-CNY.
 * @returns The shortest exact currency display with at least two decimals.
 */
export function money(value: number): string { return yuan(value, 6) }

function yuan(value: number, digits: number): string {
  return (value < 0 ? '-¥' : '¥') + (Math.abs(value) / 1_000_000).toFixed(digits).replace(/(\.\d{2}\d*?)0+$/u, '$1')
}

/**
 * Format an amount for a summary or legend. The exact amount belongs in the element's title.
 * @param value - Integer micro-CNY.
 * @returns Two to four decimals by magnitude. Amounts that would round to zero keep every decimal.
 */
export function briefMoney(value: number): string {
  const size = Math.abs(value)
  return yuan(value, size >= 100_000_000 ? 2 : size >= 1_000_000 ? 3 : size >= 100 ? 4 : 6)
}

/**
 * Format a token total for a summary.
 * @param value - Exact token count.
 * @returns The count, abbreviated from ten thousand.
 */
export function briefCount(value: number): string {
  if (value < 10_000) return value.toLocaleString()
  return value < 1_000_000 ? (value / 1000).toFixed(1) + 'k' : (value / 1_000_000).toFixed(2) + 'M'
}

/**
 * Format a share or rate.
 * @param value - Fraction of one.
 * @returns Percentage with one decimal.
 */
export function percent(value: number): string { return (value * 100).toFixed(1) + '%' }

/**
 * Derive timing and cache metrics from reported counters.
 * @param rows - All locally observed requests.
 * @returns Input context size, cache hit fraction, tokens and measured time.
 */
export function metrics(rows: readonly SpendRequest[]): {
  context: number | null
  hit: number | null
  tokens: number | null
  ms: number | null
} {
  let context = 0, hits = 0, output = 0, ms = 0
  let timed = false, measured = false
  for (const row of rows) {
    context += (row.input ?? 0) + (row.cacheRead ?? 0) + (row.cacheWrite ?? 0)
    hits += row.cacheRead ?? 0
    output += row.output ?? 0
    measured ||= row.output !== null
    ms += row.durationMs ?? 0
    timed ||= row.durationMs !== null
  }
  return { context: measured ? context : null, hit: context ? hits / context : null,
    tokens: measured ? context + output : null, ms: timed ? ms : null }
}

/**
 * Group related charges before comparing their totals.
 * @param rows - Filtered charges.
 * @param key - Grouping criterion.
 * @returns Groups ranked by known cost.
 */
export function rank<K>(rows: Charge[], key: (row: Charge) => K): { id: K; items: Charge[]; cost: number }[] {
  return Array.from(Map.groupBy(rows, key), ([id, items]) => ({ id, items, cost: sum(items) }))
    .sort((a, b) => b.cost - a.cost)
}

/**
 * Group charges by their local recording hour or date.
 * @param rows - Time-ordered charges.
 * @param daily - Use local calendar days even on short intervals.
 * @returns Local buckets.
 */
export function buckets(rows: Charge[], daily: boolean): { time: number; items: Charge[] }[] {
  return Array.from(Map.groupBy(rows, (row) => {
    const date = new Date(row.time)
    return daily ? date.setHours(0, 0, 0, 0) : row.time - (date.getMinutes() * 60_000 + date.getSeconds() * 1000 + date.getMilliseconds())
  }), ([time, items]) => ({ time, items }))
}

/**
 * Combine granted and purchased credit in the same currency.
 * @param samples - Official balance observations.
 * @param start - Earliest visible time.
 * @returns Timed CNY balances.
 */
export function balances(samples: BalanceSnapshot['samples'], start: number): { time: number; value: number; unit: number }[] {
  return samples.flatMap((sample) => {
    if (sample.time < start) return []
    const wallet = sample.wallets.find(entry => entry.currency === 'CNY')
    if (!wallet) return []
    const digits = Math.max(2, ...[wallet.toppedUp, wallet.granted].map(amount => amount.split('.')[1]?.length ?? 0))
    return [{ time: sample.time, value: new Big(wallet.toppedUp).plus(wallet.granted).times(1_000_000).round().toNumber(),
      unit: 10 ** (6 - Math.min(6, digits)) }]
  })
}

/** One CNY balance observation split into purchased and granted credit, in micro-CNY. */
export interface BalanceParts {
  readonly time: number
  readonly toppedUp: number
  readonly granted: number
}

/**
 * @param amount - Decimal CNY amount.
 * @returns The amount in integer micro-CNY.
 */
function micro(amount: string): number {
  return new Big(amount).times(1_000_000).round().toNumber()
}

/**
 * Split every CNY observation into purchased and granted credit.
 * @param samples - Official balance observations.
 * @param start - Earliest visible time.
 * @returns Observations inside the interval, oldest first.
 */
export function balanceParts(samples: BalanceSnapshot['samples'], start: number): BalanceParts[] {
  return samples.flatMap((sample) => {
    if (sample.time < start) return []
    const wallet = sample.wallets.find(entry => entry.currency === 'CNY')
    if (!wallet) return []
    return [{ time: sample.time, toppedUp: micro(wallet.toppedUp), granted: micro(wallet.granted) }]
  })
}

/**
 * Compare reported debits over the interval that is actually covered by balance samples.
 * @param rows - Account-wide requests, ordered by settlement time.
 * @param samples - CNY observations, oldest first.
 * @returns Gross observed decreases and priced requests on the same interval, or undefined without two samples.
 */
export function reconcile(rows: Charge[], samples: ReturnType<typeof balances>): {
  start: number
  end: number
  debits: number
  known: number
  difference: number
  unit: number
} | undefined {
  const first = samples[0], last = samples.at(-1)
  if (!first || !last || first.time >= last.time) return
  let debits = 0, previous = first.value
  for (const sample of samples) {
    debits += Math.max(0, previous - sample.value)
    previous = sample.value
  }
  const known = sum(rows.filter(row => row.time > first.time && row.time <= last.time))
  return { start: first.time, end: last.time, debits, known, difference: debits - known,
    unit: samples.reduce((value, sample) => Math.min(value, sample.unit), first.unit) }
}

const fields = ['sessionId', 'billingId', 'seq', 'turn', 'step', 'kind', 'provider', 'model', 'input', 'cacheRead', 'cacheWrite', 'output', 'searches', 'firstTokenMs', 'durationMs'] as const
function cell(value: string | number | null): string {
  if (typeof value !== 'string') return value === null ? '' : String(value)
  const safe = /^[\s\u0000-\u0008\u000e-\u001f]*[=+\-@＝＋－＠]/u.test(value) ? "'" + value : value
  return '"' + safe.replaceAll('"', '""') + '"'
}

/**
 * Escape quotation marks and guard spreadsheet formula prefixes.
 * @param rows - Filtered requests in the selected sort order.
 * @returns UTF-8 CSV with explicit units and empty missing fields. The origin follows the established columns.
 */
export function costCsv(rows: Charge[]): string {
  const lines = [['timeUTC', ...fields, 'costCNY', ...components.map(key => key + 'CNY'), 'origin'].join(',')]
  for (const row of rows) {
    lines.push([new Date(row.time).toISOString(), ...fields.map(key => row[key]),
      row.cost === null ? null : row.cost / 1_000_000, ...components.map(key => row.parts ? row.parts[key] / 1_000_000 : null), row.origin].map(cell).join(','))
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
