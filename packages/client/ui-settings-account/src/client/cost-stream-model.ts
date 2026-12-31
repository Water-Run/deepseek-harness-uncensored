/** Filtering, grouping, batching and layout of the billing stream, kept free of React so the view stays thin. @module */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendKind, SpendLive, SpendOrigin } from '@deepseek-ai/dsh-spend-limit/types'
import { buckets, metrics, sum, type Charge } from './cost-report.ts'
import { atIndex } from './chart-data.ts'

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

/** The selected grouping determines which identity or timestamp labels a set of charges. */
export type CostStreamGroup = {
  readonly key: string
  /** Settlement time of the group's newest row. */
  readonly latest: number
  readonly rows: readonly Charge[]
} & (
  | { readonly mode: 'session'; readonly sessionId: SessionId }
  | { readonly mode: 'turn'; readonly sessionId: SessionId; readonly turn: number | null }
  | { readonly mode: 'time'; readonly sessionId?: never; readonly time: number; readonly daily: boolean }
  | { readonly mode: 'request'; readonly sessionId?: never }
)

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
  | { readonly kind: 'head'; readonly key: string; readonly group: Exclude<CostStreamGroup, { mode: 'request' }> }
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
 * @returns Negative, zero or positive in newest-first stream order.
 */
function byLatest(left: CostStreamGroup, right: CostStreamGroup): number {
  return right.latest - left.latest
}

/**
 * @param rows - Rows in ledger order (oldest first).
 * @param keyOf - Grouping criterion.
 * @param build - Builds one group from its key and newest-first rows.
 * @returns The groups, newest first.
 */
function groupRows<Key>(rows: readonly Charge[], keyOf: (row: Charge) => Key,
  build: (key: Key, items: readonly Charge[]) => CostStreamGroup): CostStreamGroup[] {
  const groups: CostStreamGroup[] = []
  for (const [key, items] of Map.groupBy(rows, keyOf)) groups.push(build(key, [...items].reverse()))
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
 * Group the filtered rows for one grouping, newest group and newest row first.
 * @param rows - Filtered rows, oldest first.
 * @param mode - Grouping to apply.
 * @param granularity - Bucket size of the `time` grouping.
 * @returns The groups ordered by their newest row, newest first.
 */
export function groupCostRows(rows: readonly Charge[], mode: CostStreamMode,
  granularity: CostStreamGranularity): CostStreamGroup[] {
  if (mode === 'request') {
    return [...rows].reverse().map(row => ({ key: `r:${rowKey(row)}`, mode, latest: row.time, rows: [row] }))
  }
  if (mode === 'time') {
    const daily = granularity === 'day'
    return buckets([...rows], daily).map(({ time, items }) => ({
      key: `b:${daily ? 'd' : 'h'}:${String(time)}`, mode, time, daily,
      latest: atIndex(items, items.length - 1).time, rows: [...items].reverse(),
    })).sort(byLatest)
  }
  if (mode === 'session') {
    return groupRows(rows, row => row.billingId, (id, items) => ({
      key: `s:${id}`, mode, sessionId: id, latest: atIndex(items, 0).time, rows: items,
    }))
  }
  return groupRows(rows, row => `${row.sessionId}#${String(row.turn)}`, (key, items) => {
    const first = atIndex(items, 0)
    return {
      key: `t:${key}`, mode, sessionId: first.sessionId, turn: first.turn,
      latest: first.time, rows: items,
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
 * Flatten in-flight readings and newest-first groups into the lines the viewport renders.
 * @param groups - Groups inside the loaded batches, newest first.
 * @param collapsed - Keys of the groups whose rows stay hidden.
 * @param live - In-flight readings.
 * @returns Every rendered line, newest first, with the in-flight rows at the top.
 */
export function streamItems(groups: readonly CostStreamGroup[], collapsed: ReadonlySet<string>,
  live: readonly SpendLive[]): CostStreamItem[] {
  const items: CostStreamItem[] = []
  for (const reading of [...live].sort((left, right) => right.time - left.time)) {
    items.push({ kind: 'live', key: `l:${reading.sessionId}:${String(reading.time)}`, reading })
  }
  for (const group of groups) {
    if (group.mode !== 'request') items.push({ kind: 'head', key: `h:${group.key}`, group })
    if (collapsed.has(group.key)) continue
    for (const row of group.rows) items.push({ kind: 'row', key: `w:${rowKey(row)}`, row, group })
  }
  return items
}

/**
 * Keep the newest loaded batches from the front of the newest-first groups.
 * @param groups - Every group of the filtered rows, newest first.
 * @param batches - How many batches are loaded; at least one.
 * @returns The newest groups that fit those batches, ending on a group boundary.
 */
export function trailingGroups(groups: readonly CostStreamGroup[], batches: number): readonly CostStreamGroup[] {
  const budget = Math.max(1, batches) * BATCH_ITEMS
  let lines = 0
  let count = 0
  for (let index = 0; index < groups.length; index++) {
    const group = atIndex(groups, index)
    lines += group.mode === 'request' ? group.rows.length : group.rows.length + 1
    count++
    if (lines >= budget) break
  }
  return groups.slice(0, count)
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
    if (atIndex(starts, middle) <= top) low = middle
    else high = middle - 1
  }
  const bottom = top + height
  let last = low
  while (last + 1 < starts.length && atIndex(starts, last + 1) < bottom) last++
  return { first: Math.max(0, low - overscan), last: Math.min(starts.length - 1, last + overscan) }
}
