/** Filtering, grouping, batching and layout of the billing stream, kept free of React so the view stays thin. @module */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendKind, SpendLive, SpendOrigin } from '@deepseek-ai/dsh-spend-limit/types'
import { buckets, metrics, sum, type Charge } from './cost-report.ts'

/** Grouping the stream offers; `request` keeps one row per request and renders no header. */
export type CostStreamMode = 'session' | 'turn' | 'time' | 'request'

/** Bucket size of the `time` grouping. */
export type CostStreamGranularity = 'hour' | 'day'

/** Filters every grouping shares; an empty choice keeps every row. */
export interface CostStreamFilter {
  readonly query: string
  readonly kind: SpendKind | ''
  readonly origin: SpendOrigin | ''
  readonly unpriced: boolean
}

/** The filter that keeps every row. */
export const everyRow: CostStreamFilter = { query: '', kind: '', origin: '', unpriced: false }

/** One group of rows the stream renders under one collapsible header. */
export interface CostStreamGroup {
  readonly key: string
  readonly mode: CostStreamMode
  /** Start of the time bucket, for the `time` grouping. */
  readonly time: number | undefined
  /** Whether the time bucket is a local calendar day. */
  readonly daily: boolean
  /** Conversation the group belongs to: the bill of a `session` group, the conversation of a `turn` group. */
  readonly sessionId: SessionId | undefined
  /** Turn the group covers, for the `turn` grouping. */
  readonly turn: number | null | undefined
  /** Surface the newest row came from. */
  readonly origin: SpendOrigin | undefined
  /** Settlement time of the group's newest row. */
  readonly latest: number
  readonly rows: readonly Charge[]
}

/** Totals one group header shows. */
export interface CostStreamSummary {
  readonly cost: number
  readonly requests: number
  readonly unpriced: number
  readonly tokens: number | null
  readonly hit: number | null
  readonly ms: number | null
}

/** One rendered line of the stream: a group header, a settled request or an in-flight reading. */
export type CostStreamItem =
  | { readonly kind: 'head'; readonly key: string; readonly group: CostStreamGroup }
  | { readonly kind: 'row'; readonly key: string; readonly row: Charge; readonly group: CostStreamGroup }
  | { readonly kind: 'live'; readonly key: string; readonly reading: SpendLive }

/** Fixed height of a request row and of an in-flight row, in pixels. */
export const ROW_HEIGHT = 46
/** Fixed height of a group header, in pixels. */
export const HEAD_HEIGHT = 40
/** Lines one batch loads; a batch always ends on a group boundary. */
export const BATCH_ITEMS = 120

/**
 * @param row - Priced row.
 * @returns Identity of the row inside its conversation.
 */
function rowKey(row: Charge): string {
  return `${row.sessionId}:${String(row.seq)}:${row.kind}:${String(row.turn ?? '')}:${String(row.step ?? '')}`
}

/**
 * @param left - One group.
 * @param right - Another group.
 * @returns Negative, zero or positive in stream order.
 */
function byLatest(left: CostStreamGroup, right: CostStreamGroup): number {
  return left.latest - right.latest
}

/**
 * @param rows - Rows in stream order.
 * @param keyOf - Grouping criterion.
 * @param build - Builds one group from its key and rows.
 * @returns The groups, oldest first.
 */
function groupRows<Key>(rows: readonly Charge[], keyOf: (row: Charge) => Key,
  build: (key: Key, items: readonly Charge[]) => CostStreamGroup): CostStreamGroup[] {
  const groups: CostStreamGroup[] = []
  for (const [key, items] of Map.groupBy(rows, keyOf)) groups.push(build(key, items))
  return groups.sort(byLatest)
}

/**
 * Keep the rows that match the filters, in the order the ledger holds them.
 * @param rows - Window rows, oldest first.
 * @param filter - Keyword, activity, surface and missing-price filters.
 * @returns The matching rows, oldest first.
 */
export function filterCostRows(rows: readonly Charge[], filter: CostStreamFilter): Charge[] {
  const needle = filter.query.trim().toLocaleLowerCase()
  if (needle === '' && filter.kind === '' && filter.origin === '' && !filter.unpriced) return [...rows]
  return rows.filter(row => (filter.kind === '' || row.kind === filter.kind)
    && (filter.origin === '' || row.origin === filter.origin)
    && (!filter.unpriced || row.cost === null)
    && (needle === ''
      || `${row.provider ?? ''} ${row.model ?? ''} ${row.sessionId} ${row.billingId}`.toLocaleLowerCase().includes(needle)))
}

/**
 * Group the filtered rows for one grouping, oldest group first.
 * @param rows - Filtered rows, oldest first.
 * @param mode - Grouping to apply.
 * @param granularity - Bucket size of the `time` grouping.
 * @returns The groups ordered by their newest row.
 */
export function groupCostRows(rows: readonly Charge[], mode: CostStreamMode,
  granularity: CostStreamGranularity): CostStreamGroup[] {
  if (mode === 'request') {
    return rows.map(row => ({
      key: `r:${rowKey(row)}`, mode, time: undefined, daily: false, sessionId: undefined, turn: undefined,
      origin: row.origin, latest: row.time, rows: [row],
    }))
  }
  if (mode === 'time') {
    const daily = granularity === 'day'
    return buckets([...rows], daily).map(({ time, items }) => ({
      key: `b:${daily ? 'd' : 'h'}:${String(time)}`, mode, time, daily, sessionId: undefined, turn: undefined,
      origin: undefined, latest: items.at(-1)?.time ?? time, rows: items,
    })).sort(byLatest)
  }
  if (mode === 'session') {
    return groupRows(rows, row => row.billingId, (id, items) => ({
      key: `s:${id}`, mode, time: undefined, daily: false, sessionId: id, turn: undefined,
      origin: undefined, latest: items.at(-1)?.time ?? 0, rows: items,
    }))
  }
  return groupRows(rows, row => `${row.sessionId}#${String(row.turn)}`, (key, items) => {
    const first = items[0]
    return {
      key: `t:${key}`, mode, time: undefined, daily: false, sessionId: first?.sessionId, turn: first?.turn,
      origin: first?.origin, latest: items.at(-1)?.time ?? 0, rows: items,
    }
  })
}

/**
 * Total one group header's rows.
 * @param rows - Rows of one group.
 * @returns Cost, request count, unpriced count, tokens, cache hit rate and measured time.
 */
export function summarizeRows(rows: readonly Charge[]): CostStreamSummary {
  const measured = metrics(rows)
  let unpriced = 0
  for (const row of rows) if (row.cost === null) unpriced++
  return { cost: sum(rows), requests: rows.length, unpriced, tokens: measured.tokens, hit: measured.hit, ms: measured.ms }
}

/**
 * Flatten groups and in-flight readings into the lines the viewport renders.
 * @param groups - Groups inside the loaded batches, oldest first.
 * @param collapsed - Keys of the groups whose rows stay hidden.
 * @param live - In-flight readings, newest last.
 * @returns Every rendered line, oldest first, with the in-flight rows at the end.
 */
export function streamItems(groups: readonly CostStreamGroup[], collapsed: ReadonlySet<string>,
  live: readonly SpendLive[]): CostStreamItem[] {
  const items: CostStreamItem[] = []
  for (const group of groups) {
    if (group.mode !== 'request') items.push({ kind: 'head', key: `h:${group.key}`, group })
    if (collapsed.has(group.key)) continue
    for (const row of group.rows) items.push({ kind: 'row', key: `w:${rowKey(row)}`, row, group })
  }
  for (const reading of live) {
    items.push({ kind: 'live', key: `l:${reading.sessionId}:${String(reading.time)}`, reading })
  }
  return items
}

/**
 * Cut the loaded batches off the oldest end of the groups.
 * @param groups - Every group of the filtered rows, oldest first.
 * @param batches - How many batches are loaded; at least one.
 * @returns The newest groups that fit those batches, ending on a group boundary.
 */
export function trailingGroups(groups: readonly CostStreamGroup[], batches: number): readonly CostStreamGroup[] {
  const budget = Math.max(1, batches) * BATCH_ITEMS
  let lines = 0
  let count = 0
  for (let index = groups.length - 1; index >= 0; index--) {
    const group = groups[index]
    if (group === undefined) continue
    lines += group.mode === 'request' ? group.rows.length : group.rows.length + 1
    count++
    if (lines >= budget) break
  }
  return groups.slice(groups.length - count)
}

/** Where every rendered line starts, and how tall the whole stream is. */
export interface CostStreamLayout {
  readonly starts: readonly number[]
  readonly total: number
}

/**
 * Measure the stream once per model change.
 * @param items - Rendered lines, oldest first.
 * @returns The top offset of every line and the total height.
 */
export function layoutOf(items: readonly CostStreamItem[]): CostStreamLayout {
  const starts: number[] = []
  let total = 0
  for (const item of items) {
    starts.push(total)
    total += item.kind === 'head' ? HEAD_HEIGHT : ROW_HEIGHT
  }
  return { starts, total }
}

/** First and last line the viewport shows. */
export interface CostStreamRange {
  readonly first: number
  readonly last: number
}

/**
 * Read the lines a viewport shows, with an overscan so scrolling never shows a gap.
 * @param layout - Offsets of every line.
 * @param top - Scroll offset of the viewport.
 * @param height - Height of the viewport.
 * @param overscan - Lines rendered above and below the viewport.
 * @returns The first and the last line to render.
 */
export function visibleRange(layout: CostStreamLayout, top: number, height: number, overscan = 6): CostStreamRange {
  const starts = layout.starts
  if (starts.length === 0) return { first: 0, last: -1 }
  let low = 0
  let high = starts.length - 1
  while (low < high) {
    const middle = (low + high + 1) >>> 1
    if ((starts[middle] ?? Number.POSITIVE_INFINITY) <= top) low = middle
    else high = middle - 1
  }
  const bottom = top + height
  let last = low
  while (last + 1 < starts.length && (starts[last + 1] ?? Number.POSITIVE_INFINITY) < bottom) last++
  return { first: Math.max(0, low - overscan), last: Math.min(starts.length - 1, last + overscan) }
}
