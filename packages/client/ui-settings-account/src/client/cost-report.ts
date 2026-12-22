/** Report calculations use integer millionths of a yuan until formatting. */
import Big from 'big.js'
import type { BalanceSnapshot } from '@deepseek-ai/dsh-balance/types'
import type { SpendKind, SpendParts, SpendPeriod, SpendRequest, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'

/** A request keeps both the bill owner and the conversation that generated it. */
export type Charge = Omit<SpendSeries, 'requests'> & SpendRequest
/** Display order of disjoint usage charges. */
export const components = ['input', 'cacheRead', 'cacheWrite', 'output', 'search'] as const satisfies readonly (keyof SpendParts)[]
/** Display order of activities in the time breakdown. */
export const activities = ['answer', 'retry', 'title', 'summary', 'prediction', 'memory', 'search'] as const satisfies readonly SpendKind[]
/** Milliseconds in one day of a rolling window. */
export const day = 86_400_000
const periods: Record<SpendPeriod, number> = { '15m': 900_000, '1h': day / 24, '5h': day * 5 / 24, '1d': day, '7d': day * 7, '30d': day * 30 }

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
export function money(value: number): string {
  return '¥' + (value / 1_000_000).toFixed(6).replace(/(\.\d{2}\d*?)0+$/u, '$1')
}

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
export function balances(samples: BalanceSnapshot['samples'], start: number): { time: number; value: number }[] {
  return samples.flatMap((sample) => {
    if (sample.time < start) return []
    const wallet = sample.wallets.find(entry => entry.currency === 'CNY')
    return wallet ? [{ time: sample.time, value: new Big(wallet.toppedUp).plus(wallet.granted).times(1_000_000).round().toNumber() }] : []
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
} | undefined {
  const first = samples[0], last = samples.at(-1)
  if (!first || !last || first.time >= last.time) return
  let debits = 0, previous = first.value
  for (const sample of samples) {
    debits += Math.max(0, previous - sample.value)
    previous = sample.value
  }
  const known = sum(rows.filter(row => row.time > first.time && row.time <= last.time))
  return { start: first.time, end: last.time, debits, known, difference: debits - known }
}

/**
 * Sample rolling estimates in one pass over the ordered charges.
 * @param rows - All retained charges in chronological order, including the prefix before the viewed range.
 * @param period - Rolling ledger period.
 * @param start - First displayed observation.
 * @param end - Last displayed observation.
 * @returns An estimate at regularly spaced times, independent of ledger resets and reservations.
 */
export function rolling(rows: Charge[], period: SpendPeriod, start: number, end: number): { time: number; value: number }[] {
  let left = 0, right = 0, value = 0
  return Array.from({ length: 61 }, (_, index) => {
    const time = start + (end - start) * index / 60
    while ((rows[right]?.time ?? Infinity) <= time) value += rows[right++]?.cost ?? 0
    while ((rows[left]?.time ?? Infinity) <= time - periods[period]) value -= rows[left++]?.cost ?? 0
    return { time, value }
  })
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
 * @returns UTF-8 CSV with explicit units and empty missing fields.
 */
export function costCsv(rows: Charge[]): string {
  const lines = [['timeUTC', ...fields, 'costCNY', ...components.map(key => key + 'CNY')].join(',')]
  for (const row of rows) {
    lines.push([new Date(row.time).toISOString(), ...fields.map(key => row[key]),
      row.cost === null ? null : row.cost / 1_000_000, ...components.map(key => row.parts ? row.parts[key] / 1_000_000 : null)].map(cell).join(','))
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
