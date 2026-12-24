/** One incremental cost ledger shared by every widget, the billing stream and CSV export, with its aggregation index. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendChange, SpendLive, SpendParts, SpendSnapshot, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'
import { origins, type Charge } from './cost-report.ts'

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
 * Decoded tokens per second of one total.
 * @param total - Totals of a bucket, group or window.
 * @returns Tokens per second over the measured time, or null without a duration.
 */
export function throughputOf(total: CostTotals): number | null {
  return total.durationMs > 0 ? tokensOf(total) / (total.durationMs / 1000) : null
}

/**
 * Zeroed totals for a bucket no row reached.
 * @returns Totals with every counter at zero.
 */
export function zeroTotals(): CostTotals {
  return {
    cost: 0, requests: 0, unpriced: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, searches: 0,
    measured: 0, durationMs: 0, timed: 0, firstTokenMs: 0, firstTimed: 0,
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
 * @param rows - Rows in settlement order.
 * @param from - Inclusive lower bound.
 * @param to - Exclusive upper bound.
 * @returns The rows inside the half-open range.
 */
function between(rows: readonly Charge[], from: number, to: number): readonly Charge[] {
  if (to <= from) return []
  let low = 0
  let high = rows.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if ((rows[middle]?.time ?? Number.POSITIVE_INFINITY) < from) low = middle + 1
    else high = middle
  }
  let end = low
  while (end < rows.length && (rows[end]?.time ?? Number.POSITIVE_INFINITY) < to) end++
  return rows.slice(low, end)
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

  /** Half-open window this index covers; widening it does not fold in the newly covered rows. */
  get window(): CostWindow {
    return this.current
  }

  /**
   * Widen the covered window; the caller folds in the rows of the newly covered ranges.
   * @param window - Window that contains the one this index covers.
   */
  widen(window: CostWindow): void {
    this.current = window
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
          const total = (running[position] ?? 0) + value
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
    if (origin >= 0) {
      foldOrigin(this.originHourly, hourStart, origin, row, sign)
      foldOrigin(this.originDaily, dayStart, origin, row, sign)
    }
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
  /** Durable ledger revision last applied; a change without named conversations forces a full read. */
  readonly historyRevision: number | undefined
  /** True once a full history read completed. */
  readonly complete: boolean
  readonly snapshot: SpendSnapshot | undefined
  readonly live: readonly SpendLive[]
  readonly unavailable: readonly SessionId[]
  /** Priced rows per conversation, oldest first. */
  readonly sessions: ReadonlyMap<SessionId, readonly Charge[]>
  /** Monotonic counter of applied changes; derived views compare it. */
  readonly version: number
}

/** What one Host change frame asks the ledger to refresh. */
export interface CostFramePlan {
  /** Conversations whose priced rows must be read again. */
  readonly dirty: readonly SessionId[]
  /** The durable ledger changed without naming a conversation; the whole history must be read again. */
  readonly resync: boolean
}

/** Most scopes the store keeps an index for at once. */
const MAX_ACTIVE_INDEXES = 4

/** One cached index and the row changes it has not folded in yet. */
interface ActiveIndex {
  readonly index: CostIndex
  removed: Charge[]
  added: Charge[]
}

/**
 * The single incremental ledger behind every cost view.
 *
 * Rows arrive per conversation and fold into one aggregation index, so widgets, the billing stream and CSV export
 * read one window from one source. A frame that names conversations refreshes only those; a full read replaces the
 * history and makes the next index read rebuild.
 */
export class CostLedgerStore {
  private state: CostLedgerState = {
    revision: 0, historyRevision: undefined, complete: false, snapshot: undefined,
    live: [], unavailable: [], sessions: new Map(), version: 0,
  }
  private readonly listeners = new Set<() => void>()
  private readonly active = new Map<string, ActiveIndex>()
  private rowsCache: { version: number; rows: readonly Charge[] } | undefined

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
   * Replace the whole history; the next index read rebuilds instead of folding deltas.
   * @param series - Every conversation's priced rows.
   * @param unavailable - Conversations whose ledger could not be read.
   */
  replaceAll(series: readonly SpendSeries[], unavailable: readonly SessionId[]): void {
    // One conversation may span several pages, so its rows accumulate instead of the last page winning.
    const paged = new Map<SessionId, Charge[]>()
    for (const item of series) {
      const rows = paged.get(item.sessionId)
      if (rows === undefined) paged.set(item.sessionId, rowsOf(item))
      else rows.push(...rowsOf(item))
    }
    const sessions = new Map<SessionId, readonly Charge[]>()
    for (const [sessionId, rows] of paged) sessions.set(sessionId, sortRows(rows))
    this.active.clear()
    this.rowsCache = undefined
    this.publish({ ...this.state, sessions, unavailable: [...unavailable], complete: true })
  }

  /**
   * Replace one conversation's rows, or drop them when the conversation no longer exists.
   * @param sessionId - Conversation refreshed.
   * @param series - Its priced rows, or null when it is gone.
   */
  mergeSession(sessionId: SessionId, series: SpendSeries | null): void {
    const previous = this.state.sessions.get(sessionId) ?? []
    const next = series === null ? [] : sortRows(rowsOf(series))
    const before = keyed(previous)
    const after = keyed(next)
    const removed: Charge[] = []
    const added: Charge[] = []
    for (const [key, row] of before) {
      const match = after.get(key)
      if (match === undefined || !sameRow(row, match)) removed.push(row)
    }
    for (const [key, row] of after) {
      const match = before.get(key)
      if (match === undefined || !sameRow(row, match)) added.push(row)
    }
    this.record(removed, added)
    const sessions = new Map(this.state.sessions)
    if (next.length === 0) sessions.delete(sessionId)
    else sessions.set(sessionId, next)
    this.rowsCache = undefined
    this.publish({ ...this.state, sessions })
  }

  /**
   * Record one Host frame's totals and in-flight readings, and plan the row refresh it implies.
   * @param change - Frame delivered by the Host change stream.
   * @returns The conversations to read again, and whether the whole history must be read again.
   */
  applyFrame(change: SpendChange): CostFramePlan {
    const known = this.state.historyRevision
    const historyRevision = change.snapshot.historyRevision
    const resync = known !== undefined && historyRevision !== undefined && historyRevision !== known && change.sessions.length === 0
    this.publish({
      ...this.state, revision: change.revision, historyRevision,
      snapshot: change.snapshot, live: change.snapshot.live ?? [],
    })
    return { dirty: change.sessions, resync }
  }

  /**
   * Read every row the ledger holds, in settlement order.
   * @returns Every priced row, oldest first.
   */
  rows(): readonly Charge[] {
    const cached = this.rowsCache
    if (cached !== undefined && cached.version === this.state.version) return cached.rows
    const rows = [...this.state.sessions.values()].flat().sort(compareRows)
    this.rowsCache = { version: this.state.version, rows }
    return rows
  }

  /**
   * The aggregation index for one window and scope: an unchanged window folds pending row changes, a wider window
   * folds in only the rows it newly covers, and any other window rebuilds the index from the ledger.
   * @param window - Half-open sampling window every reader shares.
   * @param scope - Rows the reader keeps, or undefined for every row.
   * @returns The index covering that window and scope.
   */
  index(window: CostWindow, scope?: CostScope): CostIndex {
    const key = scope?.key ?? ''
    const cached = this.active.get(key)
    if (cached !== undefined) {
      this.sync(cached)
      const covered = cached.index.window
      if (covered.from === window.from && covered.to === window.to) {
        this.remember(key, cached)
        return cached.index
      }
      if (window.from <= covered.from && window.to >= covered.to) {
        const rows = this.rows()
        cached.index.widen(window)
        for (const row of between(rows, window.from, covered.from)) cached.index.add(row)
        for (const row of between(rows, covered.to, window.to)) cached.index.add(row)
        this.remember(key, cached)
        return cached.index
      }
    }
    const index = new CostIndex(window, scope?.accept)
    for (const row of this.rows()) index.add(row)
    this.remember(key, { index, removed: [], added: [] })
    return index
  }

  /**
   * Fold the row changes recorded since the last read into one cached index.
   * @param entry - Cached index to bring up to date.
   */
  private sync(entry: ActiveIndex): void {
    for (const row of entry.removed) entry.index.remove(row)
    for (const row of entry.added) entry.index.add(row)
    entry.removed = []
    entry.added = []
  }

  /**
   * Queue row changes for every cached index.
   * @param removed - Rows that left the ledger or changed.
   * @param added - Rows that entered the ledger or changed.
   */
  private record(removed: readonly Charge[], added: readonly Charge[]): void {
    for (const entry of this.active.values()) {
      entry.removed = entry.removed.concat(removed)
      entry.added = entry.added.concat(added)
    }
  }

  /**
   * Keep one entry per scope, most recently read last, and drop the oldest beyond the cap.
   * @param key - Scope key of the entry.
   * @param entry - Cached index to keep.
   */
  private remember(key: string, entry: ActiveIndex): void {
    this.active.delete(key)
    this.active.set(key, entry)
    for (const stale of this.active.keys()) {
      if (this.active.size <= MAX_ACTIVE_INDEXES) break
      this.active.delete(stale)
    }
  }

  private publish(next: Omit<CostLedgerState, 'version'>): void {
    this.state = { ...next, version: this.state.version + 1 }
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
 * @param rows - Rows of one conversation in stable order.
 * @returns Each row under a key that stays stable while the conversation only grows or changes.
 */
function keyed(rows: readonly Charge[]): Map<string, Charge> {
  const seen = new Map<string, number>()
  const out = new Map<string, Charge>()
  for (const row of rows) {
    const base = baseKey(row)
    const occurrence = seen.get(base) ?? 0
    seen.set(base, occurrence + 1)
    out.set(`${base}#${occurrence}`, row)
  }
  return out
}

/**
 * @param left - One row.
 * @param right - Another row under the same key.
 * @returns Whether both rows still carry the same observation.
 */
function sameRow(left: Charge, right: Charge): boolean {
  return left.time === right.time && left.cost === right.cost && left.billingId === right.billingId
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
