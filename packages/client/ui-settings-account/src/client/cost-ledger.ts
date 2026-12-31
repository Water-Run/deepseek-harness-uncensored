/** One incremental cost ledger shared by every widget, the billing stream and CSV export, with its aggregation index. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendChange, SpendParts, SpendSnapshot, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'
import { origins, type Charge } from './cost-report.ts'
import { atIndex } from './chart-data.ts'

/** Half-open sampling window shared by every reader; an unbounded `to` means everything recorded so far. */
export interface CostWindow {
  readonly from: number
  readonly to: number
}

/** Additive totals every bucket and group shares; a missing counter stays out of its sum and is counted apart. */
export interface CostTotals {
  readonly cost: number
  readonly requests: number
  readonly unpriced: number
  readonly input: number
  readonly cacheRead: number
  readonly cacheWrite: number
  readonly output: number
  readonly searches: number
  /** Rows that reported output tokens. */
  readonly measured: number
  readonly durationMs: number
  /** Paired output and elapsed time from requests reporting both, excluding zero-duration readings. */
  readonly timedOutput: number
  readonly outputDurationMs: number
  /** Rows that reported a duration. */
  readonly timed: number
  readonly firstTokenMs: number
  /** Rows that reported a first-token latency. */
  readonly firstTimed: number
  readonly parts: SpendParts
}

/** One time bucket's totals. */
export interface CostBucket extends CostTotals {
  readonly time: number
}

/** One dimension group's totals. */
export interface CostGroup extends CostTotals {
  readonly id: string
}

/** One point of a running total. */
export interface CostSeriesPoint {
  readonly time: number
  readonly value: number
}

/** One time bucket's cost per origin, in {@link origins} order. */
export interface CostOriginBucket {
  readonly time: number
  readonly cost: readonly number[]
}

/** Row predicate that narrows an index to the rows one reader keeps. */
export type CostRowFilter = (row: Charge) => boolean

/** One index's scope: a stable key plus the rows it keeps. */
export interface CostScope {
  /** Identity of the scope; two reads with one key share one cached index. */
  readonly key: string
  /** Rows the index keeps. */
  readonly accept: CostRowFilter
}

/** Dimension groupings the index maintains. */
export type CostGroupKind = 'model' | 'kind' | 'origin' | 'session' | 'bill' | 'turn' | 'modelKind'

/** Every maintained grouping, in reader order. */
export const GROUP_KINDS: readonly CostGroupKind[] = ['model', 'kind', 'origin', 'session', 'bill', 'turn', 'modelKind']

/** Upper bounds, in micro-CNY, of the fixed per-request cost histogram; the last bucket stays open. */
export const HISTOGRAM_EDGES: readonly number[] = [1_000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000]

/**
 * Context tokens of one total: uncached input plus cache reads and writes.
 * @param total - Totals of a bucket, group or window.
 * @returns The context size in tokens.
 */
export function contextOf(total: CostTotals): number {
  return total.input + total.cacheRead + total.cacheWrite
}

/**
 * Cache hit fraction of the context.
 * @param total - Totals of a bucket, group or window.
 * @returns The fraction of context tokens served from cache, or null without context tokens.
 */
export function hitOf(total: CostTotals): number | null {
  const context = contextOf(total)
  return context > 0 ? total.cacheRead / context : null
}

/**
 * Every token one total accounts for.
 * @param total - Totals of a bucket, group or window.
 * @returns Context plus output tokens.
 */
export function tokensOf(total: CostTotals): number {
  return contextOf(total) + total.output
}

/**
 * Mean of a sum over the rows that reported it.
 * @param sum - Accumulated value.
 * @param count - Rows that reported the value.
 * @returns The mean, or null when no row reported it.
 */
export function meanOf(sum: number, count: number): number | null {
  return count > 0 ? sum / count : null
}

/**
 * Output tokens per second over requests with both counters.
 * @param total - Totals of a bucket, group or window.
 * @returns Tokens per second over the measured time, or null without a duration.
 */
export function throughputOf(total: CostTotals): number | null {
  return total.outputDurationMs > 0 ? total.timedOutput * 1000 / total.outputDurationMs : null
}

/**
 * Zeroed totals for a bucket no row reached.
 * @returns Totals with every counter at zero.
 */
export function zeroTotals(): CostTotals {
  return {
    cost: 0, requests: 0, unpriced: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, searches: 0,
    measured: 0, durationMs: 0, timed: 0, timedOutput: 0, outputDurationMs: 0, firstTokenMs: 0, firstTimed: 0,
    parts: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, search: 0 },
  }
}

/** Mutable additive totals; every field folds in and out exactly. */
class Accumulator {
  cost = 0
  requests = 0
  unpriced = 0
  input = 0
  cacheRead = 0
  cacheWrite = 0
  output = 0
  searches = 0
  measured = 0
  durationMs = 0
  timedOutput = 0
  outputDurationMs = 0
  timed = 0
  firstTokenMs = 0
  firstTimed = 0
  readonly parts: SpendParts = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, search: 0 }

  /**
   * Fold one row in or out.
   * @param row - Priced row.
   * @param sign - 1 to add the row, -1 to take it back out.
   */
  apply(row: Charge, sign: 1 | -1): void {
    this.requests += sign
    if (row.cost === null) this.unpriced += sign
    else this.cost += sign * row.cost
    this.input += sign * (row.input ?? 0)
    this.cacheRead += sign * (row.cacheRead ?? 0)
    this.cacheWrite += sign * (row.cacheWrite ?? 0)
    this.output += sign * (row.output ?? 0)
    this.searches += sign * (row.searches ?? 0)
    if (row.output !== null) this.measured += sign
    if (row.durationMs !== null) {
      this.durationMs += sign * row.durationMs
      this.timed += sign
      if (row.durationMs > 0 && row.output !== null) {
        this.timedOutput += sign * row.output
        this.outputDurationMs += sign * row.durationMs
      }
    }
    if (row.firstTokenMs !== null) {
      this.firstTokenMs += sign * row.firstTokenMs
      this.firstTimed += sign
    }
    const parts = row.parts
    if (parts !== null) {
      this.parts.input += sign * parts.input
      this.parts.cacheRead += sign * parts.cacheRead
      this.parts.cacheWrite += sign * parts.cacheWrite
      this.parts.output += sign * parts.output
      this.parts.search += sign * parts.search
    }
  }

  /** @returns An immutable copy of the current totals. */
  freeze(): CostTotals {
    return {
      cost: this.cost, requests: this.requests, unpriced: this.unpriced,
      input: this.input, cacheRead: this.cacheRead, cacheWrite: this.cacheWrite, output: this.output,
      timedOutput: this.timedOutput, outputDurationMs: this.outputDurationMs,
      searches: this.searches, measured: this.measured, durationMs: this.durationMs, timed: this.timed,
      firstTokenMs: this.firstTokenMs, firstTimed: this.firstTimed, parts: { ...this.parts },
    }
  }
}

const groupKey: Record<CostGroupKind, (row: Charge) => string> = {
  model: row => row.model ?? '',
  kind: row => row.kind,
  origin: row => row.origin,
  session: row => row.sessionId,
  bill: row => row.billingId,
  turn: row => `${row.sessionId}#${row.turn ?? ''}`,
  modelKind: row => `${row.model ?? ''}|${row.kind}`,
}

/**
 * Fold one row into a keyed map, dropping entries that emptied out.
 * @param map - Keyed accumulators.
 * @param key - Accumulator key.
 * @param row - Priced row.
 * @param sign - 1 to add the row, -1 to take it back out.
 */
function fold<Key>(map: Map<Key, Accumulator>, key: Key, row: Charge, sign: 1 | -1): void {
  const accumulator = map.get(key) ?? new Accumulator()
  accumulator.apply(row, sign)
  if (accumulator.requests === 0) map.delete(key)
  else map.set(key, accumulator)
}

/**
 * Fold one row into one time bucket's slice for one origin.
 * @param map - Per-bucket origin slices.
 * @param time - Bucket start.
 * @param origin - Position of the row's origin in {@link origins}.
 * @param row - Priced row.
 * @param sign - 1 to add the row, -1 to take it back out.
 */
function foldOrigin(map: Map<number, Map<number, Accumulator>>, time: number, origin: number, row: Charge, sign: 1 | -1): void {
  const slices = map.get(time) ?? new Map<number, Accumulator>()
  const accumulator = slices.get(origin) ?? new Accumulator()
  accumulator.apply(row, sign)
  if (accumulator.requests === 0) slices.delete(origin)
  else slices.set(origin, accumulator)
  if (slices.size === 0) map.delete(time)
  else map.set(time, slices)
}

/** One derived view of an index slice, rebuilt only when the index folds a row in or out. */
class Slice<T> {
  private entry: { version: number; value: T } | undefined

  /**
   * @param version - Current index version.
   * @param build - Builds the view.
   * @returns The cached view while the index is unchanged, otherwise a freshly built one.
   */
  read(version: number, build: () => T): T {
    const entry = this.entry
    if (entry !== undefined && entry.version === version) return entry.value
    const value = build()
    this.entry = { version, value }
    return value
  }
}

/**
 * Find the first settlement at or after a time by binary search.
 * @param rows - Rows in settlement order.
 * @param time - Requested timestamp.
 * @returns Position of that settlement, or the row count when every row is earlier.
 */
export function firstAt(rows: readonly Charge[], time: number): number {
  let low = 0
  let high = rows.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (atIndex(rows, middle).time < time) low = middle + 1
    else high = middle
  }
  return low
}

/**
 * Slice settlement-ordered rows within a half-open timestamp range.
 * @param rows - Rows in settlement order.
 * @param from - Inclusive lower bound.
 * @param to - Exclusive upper bound.
 * @returns The rows inside the half-open range.
 */
export function between(rows: readonly Charge[], from: number, to: number): Charge[] {
  if (to <= from) return []
  return rows.slice(firstAt(rows, from), firstAt(rows, to))
}

/**
 * The one aggregation index every widget, the billing stream and CSV export read.
 *
 * Rows fold in and out of fixed buckets and groups, so a frame touches only what its rows touch; only a new window
 * rebuilds the index from the ledger.
 */
export class CostIndex {
  /** Bumped by every applied row change; readers memoize their derived views on it. */
  version = 0
  private current: CostWindow
  private readonly all = new Accumulator()
  private readonly hourly = new Map<number, Accumulator>()
  private readonly daily = new Map<number, Accumulator>()
  private readonly byHourOfDay = new Map<number, Accumulator>()
  private readonly byWeekdayHour = new Map<number, Accumulator>()
  private readonly originHourly = new Map<number, Map<number, Accumulator>>()
  private readonly originDaily = new Map<number, Map<number, Accumulator>>()
  private readonly totalsSlice = new Slice<CostTotals>()
  private readonly hourlySlice = new Slice<readonly CostBucket[]>()
  private readonly dailySlice = new Slice<readonly CostBucket[]>()
  private readonly hoursSlice = new Slice<readonly CostTotals[]>()
  private readonly weekdaysSlice = new Slice<readonly (readonly CostTotals[])[]>()
  private readonly histogramSlice = new Slice<readonly number[]>()
  private readonly cumulativeHourly = new Slice<readonly CostSeriesPoint[]>()
  private readonly cumulativeDaily = new Slice<readonly CostSeriesPoint[]>()
  private readonly originHourlySlice = new Slice<readonly CostOriginBucket[]>()
  private readonly originDailySlice = new Slice<readonly CostOriginBucket[]>()
  private readonly originCumulativeHourly = new Slice<readonly CostOriginBucket[]>()
  private readonly originCumulativeDaily = new Slice<readonly CostOriginBucket[]>()
  private readonly groupSlices = new Map<CostGroupKind, Slice<readonly CostGroup[]>>()
  private readonly grouped: Record<CostGroupKind, Map<string, Accumulator>> = {
    model: new Map(), kind: new Map(), origin: new Map(), session: new Map(),
    bill: new Map(), turn: new Map(), modelKind: new Map(),
  }
  private readonly histogram = new Map<number, number>()

  /**
   * @param window - Half-open sampling window this index covers.
   * @param accept - Rows the index keeps; every row by default.
   */
  constructor(window: CostWindow, private readonly accept: CostRowFilter = () => true) {
    this.current = window
  }

  /** Half-open window this index covers. */
  get window(): CostWindow {
    return this.current
  }

  /**
   * Remove rows leaving the window before accepting the newly covered rows.
   * @param window - Next overlapping time range.
   * @param rows - Current charges in settlement order.
   */
  shift(window: CostWindow, rows: readonly Charge[]): void {
    const previous = this.current
    for (const row of between(rows, previous.from, window.from)) this.remove(row)
    for (const row of between(rows, window.to, previous.to)) this.remove(row)
    this.current = window
    for (const row of between(rows, window.from, previous.from)) this.add(row)
    for (const row of between(rows, previous.to, window.to)) this.add(row)
  }

  /**
   * Fold one row in; rows outside the window are ignored.
   * @param row - Priced row that entered the ledger.
   */
  add(row: Charge): void {
    this.fold(row, 1)
  }

  /**
   * Take one row back out; rows outside the window are ignored.
   * @param row - Priced row that left the ledger or changed.
   */
  remove(row: Charge): void {
    this.fold(row, -1)
  }

  /**
   * Sum every row the window covers.
   * @returns Totals of every row inside the window.
   */
  totals(): CostTotals {
    return this.totalsSlice.read(this.version, () => this.all.freeze())
  }

  /**
   * Time buckets ordered by start.
   * @param daily - Bucket by local calendar day instead of local hour.
   * @returns Buckets with their totals.
   */
  buckets(daily = false): readonly CostBucket[] {
    const map = daily ? this.daily : this.hourly
    return (daily ? this.dailySlice : this.hourlySlice).read(this.version, () =>
      [...map].sort((left, right) => left[0] - right[0]).map(([time, accumulator]) => ({ time, ...accumulator.freeze() })))
  }

  /**
   * Read the distribution over local hours.
   * @returns Local-hour distribution, 24 entries from midnight.
   */
  hours(): readonly CostTotals[] {
    return this.hoursSlice.read(this.version, () =>
      Array.from({ length: 24 }, (_, hour) => this.byHourOfDay.get(hour)?.freeze() ?? zeroTotals()))
  }

  /**
   * Read the weekday by local hour matrix.
   * @returns Weekday by local hour matrix; row 0 is Sunday.
   */
  weekdays(): readonly (readonly CostTotals[])[] {
    return this.weekdaysSlice.read(this.version, () => Array.from({ length: 7 }, (_, day) =>
      Array.from({ length: 24 }, (_, hour) => this.byWeekdayHour.get(day * 24 + hour)?.freeze() ?? zeroTotals())))
  }

  /**
   * Dimension groups ordered by cost, then id.
   * @param kind - Grouping to read.
   * @returns Groups with their totals.
   */
  groups(kind: CostGroupKind): readonly CostGroup[] {
    let slice = this.groupSlices.get(kind)
    if (slice === undefined) {
      slice = new Slice<readonly CostGroup[]>()
      this.groupSlices.set(kind, slice)
    }
    return slice.read(this.version, () => [...this.grouped[kind]].map(([id, accumulator]) => ({ id, ...accumulator.freeze() }))
      .sort((left, right) => right.cost - left.cost || left.id.localeCompare(right.id)))
  }

  /**
   * Read the fixed per-request cost histogram.
   * @returns Per-request cost histogram; entry i counts priced rows below HISTOGRAM_EDGES[i], the last entry the rest.
   */
  histogramCounts(): readonly number[] {
    return this.histogramSlice.read(this.version, () =>
      Array.from({ length: HISTOGRAM_EDGES.length + 1 }, (_, bucket) => this.histogram.get(bucket) ?? 0))
  }

  /**
   * Running total over the time buckets.
   * @param daily - Bucket by local calendar day instead of local hour.
   * @returns Cumulative amount at each bucket start.
   */
  cumulative(daily = false): readonly CostSeriesPoint[] {
    return (daily ? this.cumulativeDaily : this.cumulativeHourly).read(this.version, () => {
      let value = 0
      return this.buckets(daily).map((bucket) => {
        value += bucket.cost
        return { time: bucket.time, value }
      })
    })
  }

  /**
   * Per-origin cost of every time bucket, in {@link origins} order.
   * @param daily - Bucket by local calendar day instead of local hour.
   * @returns Buckets ordered by start, each carrying one cost per origin.
   */
  originBuckets(daily = false): readonly CostOriginBucket[] {
    const map = daily ? this.originDaily : this.originHourly
    return (daily ? this.originDailySlice : this.originHourlySlice).read(this.version, () =>
      [...map].sort((left, right) => left[0] - right[0]).map(([time, slices]) => ({
        time, cost: origins.map((_, position) => slices.get(position)?.freeze().cost ?? 0),
      })))
  }

  /**
   * Running cost per origin at every bucket start, in {@link origins} order.
   * @param daily - Bucket by local calendar day instead of local hour.
   * @returns Cumulative buckets ordered by start.
   */
  originCumulative(daily = false): readonly CostOriginBucket[] {
    return (daily ? this.originCumulativeDaily : this.originCumulativeHourly).read(this.version, () => {
      const running: number[] = origins.map(() => 0)
      return this.originBuckets(daily).map((bucket) => {
        const cost: number[] = []
        for (const [position, value] of bucket.cost.entries()) {
          const total = atIndex(running, position) + value
          running[position] = total
          cost.push(total)
        }
        return { time: bucket.time, cost }
      })
    })
  }

  private fold(row: Charge, sign: 1 | -1): void {
    if (!this.accept(row)) return
    if (row.time < this.current.from || row.time >= this.current.to) return
    this.version++
    this.all.apply(row, sign)
    const date = new Date(row.time)
    const hour = date.getHours()
    const weekday = date.getDay()
    const hourStart = row.time - (date.getMinutes() * 60_000 + date.getSeconds() * 1000 + date.getMilliseconds())
    const dayStart = date.setHours(0, 0, 0, 0)
    fold(this.hourly, hourStart, row, sign)
    fold(this.daily, dayStart, row, sign)
    fold(this.byHourOfDay, hour, row, sign)
    fold(this.byWeekdayHour, weekday * 24 + hour, row, sign)
    const origin = origins.indexOf(row.origin)
    foldOrigin(this.originHourly, hourStart, origin, row, sign)
    foldOrigin(this.originDaily, dayStart, origin, row, sign)
    for (const kind of GROUP_KINDS) fold(this.grouped[kind], groupKey[kind](row), row, sign)
    const cost = row.cost
    if (cost !== null) {
      const below = HISTOGRAM_EDGES.findIndex(edge => cost < edge)
      const bucket = below === -1 ? HISTOGRAM_EDGES.length : below
      const counted = (this.histogram.get(bucket) ?? 0) + sign
      if (counted === 0) this.histogram.delete(bucket)
      else this.histogram.set(bucket, counted)
    }
  }
}

/** Immutable view every reader observes; per-conversation arrays are replaced, never mutated. */
export interface CostLedgerState {
  /** Host frame revision last applied; 0 before the first frame. */
  readonly revision: number
  /** Durable ledger revision last applied. */
  readonly historyRevision: number | undefined
  /** Bills whose history was read to the end, each with the conversations that could not be read. */
  readonly bills: ReadonlyMap<SessionId, readonly SessionId[]>
  /** Rows received so far by a history read that needs further pages, by bill. */
  readonly reading: ReadonlyMap<SessionId, number>
  readonly snapshot: SpendSnapshot | undefined
  /** Priced rows per conversation, oldest first. */
  readonly sessions: ReadonlyMap<SessionId, readonly Charge[]>
  /** Monotonic counter of applied changes; derived views compare it. */
  readonly version: number
}

/** Most scopes the store keeps an index for at once. */
const MAX_ACTIVE_INDEXES = 4

/**
 * The single incremental ledger behind every cost view.
 *
 * Rows arrive per conversation and fold into one aggregation index, so widgets, the billing stream and CSV export
 * read one window from one source. The store keeps every bill it has read, so reopening one shows its last rows while
 * they refresh. Conversations whose rows did not change keep their array, so readers can compare rows by identity.
 */
export class CostLedgerStore {
  private state: CostLedgerState = {
    revision: 0, historyRevision: undefined, bills: new Map(), reading: new Map(), snapshot: undefined,
    sessions: new Map(), version: 0,
  }
  private readonly listeners = new Set<() => void>()
  private readonly active = new Map<string, CostIndex>()
  private rowsCache: readonly Charge[] | undefined

  /**
   * Read the ledger's current view.
   * @returns The current immutable view.
   */
  getSnapshot(): CostLedgerState {
    return this.state
  }

  /**
   * Observe every applied change.
   * @param listener - Called after every applied change.
   * @returns Unsubscribe function.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /**
   * Report how far a paged history read has come.
   * @param billingId - Bill being read.
   * @param rows - Rows received so far.
   */
  progress(billingId: SessionId, rows: number): void {
    this.publish({ ...this.state, reading: new Map(this.state.reading).set(billingId, rows) })
  }

  /**
   * Replace one bill's history. Rows of other bills stay.
   * @param billingId - Bill the read covers.
   * @param series - Priced rows of every conversation on the bill.
   * @param unavailable - Conversations on the bill whose rows could not be read.
   * @param change - Host snapshot covered by the read, omitted for a standalone history refresh.
   */
  replaceBill(billingId: SessionId, series: readonly SpendSeries[], unavailable: readonly SessionId[], change?: SpendChange): void {
    const updates = new Map<SessionId, Charge[]>()
    for (const [id, rows] of this.state.sessions) if (rows[0]?.billingId === billingId) updates.set(id, [])
    // One conversation may span several pages, so its rows accumulate instead of the last page winning.
    const paged = new Set<SessionId>()
    for (const item of series) {
      const rows = paged.has(item.sessionId) ? updates.get(item.sessionId) : undefined
      if (rows === undefined) updates.set(item.sessionId, rowsOf(item))
      else for (const row of rowsOf(item)) rows.push(row)
      paged.add(item.sessionId)
    }
    const reading = new Map(this.state.reading)
    reading.delete(billingId)
    this.publish({
      ...this.state, reading, sessions: this.merge(updates),
      bills: new Map(this.state.bills).set(billingId, [...unavailable]),
    }, change)
  }

  /**
   * Publish a Host frame and all its refreshed rows together. A missing conversation removes its prior charges.
   * @param change - Totals and live readings for the completed refresh.
   * @param updates - Successful reads, including any conversations missed on earlier frames.
   */
  applyFrame(change: SpendChange, updates: ReadonlyMap<SessionId, SpendSeries | null>): void {
    const rows = new Map<SessionId, readonly Charge[]>()
    for (const [id, series] of updates) rows.set(id, series === null ? [] : rowsOf(series))
    let bills = this.state.bills
    for (const [bill, missing] of this.state.bills) {
      const left = missing.filter(id => !updates.has(id))
      if (left.length < missing.length) bills = new Map(bills).set(bill, left)
    }
    this.publish({ ...this.state, sessions: this.merge(rows), bills }, change)
  }

  /**
   * Fold refreshed conversations into the rows and the live indexes.
   * @param updates - New rows per conversation; an empty list removes the conversation.
   * @returns The next rows per conversation, or the current map when no row changed.
   */
  private merge(updates: ReadonlyMap<SessionId, readonly Charge[]>): ReadonlyMap<SessionId, readonly Charge[]> {
    let sessions: Map<SessionId, readonly Charge[]> | undefined
    for (const [id, rows] of updates) {
      const next = sortRows(rows)
      if (!this.updateIndexes(this.state.sessions.get(id) ?? [], next)) continue
      sessions ??= new Map(this.state.sessions)
      if (next.length === 0) sessions.delete(id)
      else sessions.set(id, next)
    }
    if (sessions) this.rowsCache = undefined
    return sessions ?? this.state.sessions
  }

  /** Apply changes in settlement order, even when a cached scope is not read between two corrections. */
  private updateIndexes(previous: readonly Charge[], next: readonly Charge[]): boolean {
    // A settlement usually appends one request. Compare the unchanged prefix without allocating per-row keys.
    let left = 0
    let right = 0
    const removed: Charge[] = []
    const added: Charge[] = []
    while (left < previous.length && right < next.length) {
      const oldRow = atIndex(previous, left)
      const newRow = atIndex(next, right)
      if (sameRow(oldRow, newRow)) {
        left++
        right++
        continue
      }
      const order = compareRows(oldRow, newRow)
      if (order <= 0) { removed.push(oldRow); left++ }
      if (order >= 0) { added.push(newRow); right++ }
    }
    while (left < previous.length) removed.push(atIndex(previous, left++))
    while (right < next.length) added.push(atIndex(next, right++))
    if (removed.length === 0 && added.length === 0) return false
    for (const index of this.active.values()) {
      for (const row of removed) index.remove(row)
      for (const row of added) index.add(row)
    }
    return true
  }

  /**
   * Read every row the ledger holds, in settlement order.
   * @returns Every priced row, oldest first.
   */
  rows(): readonly Charge[] {
    this.rowsCache ??= [...this.state.sessions.values()].flat().sort(compareRows)
    return this.rowsCache
  }

  /**
   * Overlapping windows reuse the scope index and fold only the rows that enter or leave.
   * @param window - Half-open sampling window every reader shares.
   * @param scope - Rows the reader keeps, or undefined for every row.
   * @returns The index covering that window and scope.
   */
  index(window: CostWindow, scope?: CostScope): CostIndex {
    const key = scope?.key ?? ''
    const cached = this.active.get(key)
    if (cached !== undefined) {
      const covered = cached.window
      if (covered.from === window.from && covered.to === window.to) {
        this.remember(key, cached)
        return cached
      }
      if (window.from <= covered.to && window.to >= covered.from) {
        cached.shift(window, this.rows())
        this.remember(key, cached)
        return cached
      }
    }
    const index = new CostIndex(window, scope?.accept)
    for (const row of between(this.rows(), window.from, window.to)) index.add(row)
    this.remember(key, index)
    return index
  }

  /**
   * Keep one entry per scope, most recently read last, and drop the oldest beyond the cap.
   * @param key - Scope key of the entry.
   * @param entry - Cached index to keep.
   */
  private remember(key: string, entry: CostIndex): void {
    this.active.delete(key)
    this.active.set(key, entry)
    for (const stale of this.active.keys()) {
      if (this.active.size <= MAX_ACTIVE_INDEXES) break
      this.active.delete(stale)
    }
  }

  private publish(next: Omit<CostLedgerState, 'version'>, change?: SpendChange): void {
    this.state = {
      ...next, version: this.state.version + 1,
      ...(change && { revision: change.revision, historyRevision: change.snapshot.historyRevision, snapshot: change.snapshot }),
    }
    for (const listener of [...this.listeners]) listener()
  }
}

/**
 * Attribute one page's rows to their conversation.
 * @param series - One conversation's priced rows.
 * @returns Charges in settlement order.
 */
function rowsOf(series: SpendSeries): Charge[] {
  const origin = series.origin ?? (series.sessionId === series.billingId ? 'main' : 'side')
  return series.requests.map(row => ({ sessionId: series.sessionId, billingId: series.billingId, origin, ...row }))
}

/**
 * @param rows - Rows of one conversation.
 * @returns The same rows in a stable order.
 */
function sortRows(rows: readonly Charge[]): readonly Charge[] {
  return [...rows].sort(compareRows)
}

/**
 * @param left - One row.
 * @param right - Another row.
 * @returns Negative, zero or positive in settlement order.
 */
function compareRows(left: Charge, right: Charge): number {
  return left.time - right.time || left.seq - right.seq || left.sessionId.localeCompare(right.sessionId)
    || baseKey(left).localeCompare(baseKey(right))
}

/**
 * @param row - Priced row.
 * @returns Identity of the request inside its conversation, without its position.
 */
function baseKey(row: Charge): string {
  return `${row.seq}|${row.kind}|${row.turn ?? ''}|${row.step ?? ''}|${row.provider ?? ''}|${row.model ?? ''}`
}

/**
 * @param left - One row.
 * @param right - Another row from the same conversation.
 * @returns Whether both rows still carry the same observation.
 */
function sameRow(left: Charge, right: Charge): boolean {
  return left.seq === right.seq && left.kind === right.kind && left.turn === right.turn && left.step === right.step
    && left.model === right.model && left.provider === right.provider
    && left.time === right.time && left.cost === right.cost && left.billingId === right.billingId
    && left.origin === right.origin && left.input === right.input && left.cacheRead === right.cacheRead
    && left.cacheWrite === right.cacheWrite && left.output === right.output && left.searches === right.searches
    && left.firstTokenMs === right.firstTokenMs && left.durationMs === right.durationMs
    && sameParts(left.parts, right.parts)
}

/**
 * @param left - One row's disjoint costs.
 * @param right - Another row's disjoint costs.
 * @returns Whether both rows split their cost the same way.
 */
function sameParts(left: SpendParts | null, right: SpendParts | null): boolean {
  if (left === null || right === null) return left === right
  return left.input === right.input && left.cacheRead === right.cacheRead && left.cacheWrite === right.cacheWrite
    && left.output === right.output && left.search === right.search
}
