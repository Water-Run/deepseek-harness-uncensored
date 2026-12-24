/** One incremental cost ledger shared by every widget, the billing stream and CSV export, with its aggregation index. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendChange, SpendLive, SpendParts, SpendSnapshot, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'
import type { Charge } from './cost-report.ts'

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
 * @returns Zeroed totals for a bucket no row reached.
 */
function emptyTotals(): CostTotals {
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
 * The one aggregation index every widget, the billing stream and CSV export read.
 *
 * Rows fold in and out of fixed buckets and groups, so a frame touches only what its rows touch; only a new window
 * rebuilds the index from the ledger.
 */
export class CostIndex {
  /** Bumped by every applied row change; readers memoize their derived views on it. */
  version = 0
  private readonly all = new Accumulator()
  private readonly hourly = new Map<number, Accumulator>()
  private readonly daily = new Map<number, Accumulator>()
  private readonly byHourOfDay = new Map<number, Accumulator>()
  private readonly byWeekdayHour = new Map<number, Accumulator>()
  private readonly grouped: Record<CostGroupKind, Map<string, Accumulator>> = {
    model: new Map(), kind: new Map(), origin: new Map(), session: new Map(),
    bill: new Map(), turn: new Map(), modelKind: new Map(),
  }
  private readonly histogram = new Map<number, number>()

  /**
   * @param window - Half-open sampling window this index covers.
   */
  constructor(readonly window: CostWindow) {}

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
    return this.all.freeze()
  }

  /**
   * Time buckets ordered by start.
   * @param daily - Bucket by local calendar day instead of local hour.
   * @returns Buckets with their totals.
   */
  buckets(daily = false): readonly CostBucket[] {
    const map = daily ? this.daily : this.hourly
    return [...map].sort((left, right) => left[0] - right[0]).map(([time, accumulator]) => ({ time, ...accumulator.freeze() }))
  }

  /**
   * Read the distribution over local hours.
   * @returns Local-hour distribution, 24 entries from midnight.
   */
  hours(): readonly CostTotals[] {
    return Array.from({ length: 24 }, (_, hour) => this.byHourOfDay.get(hour)?.freeze() ?? emptyTotals())
  }

  /**
   * Read the weekday by local hour matrix.
   * @returns Weekday by local hour matrix; row 0 is Sunday.
   */
  weekdays(): readonly (readonly CostTotals[])[] {
    return Array.from({ length: 7 }, (_, day) =>
      Array.from({ length: 24 }, (_, hour) => this.byWeekdayHour.get(day * 24 + hour)?.freeze() ?? emptyTotals()))
  }

  /**
   * Dimension groups ordered by cost, then id.
   * @param kind - Grouping to read.
   * @returns Groups with their totals.
   */
  groups(kind: CostGroupKind): readonly CostGroup[] {
    return [...this.grouped[kind]].map(([id, accumulator]) => ({ id, ...accumulator.freeze() }))
      .sort((left, right) => right.cost - left.cost || left.id.localeCompare(right.id))
  }

  /**
   * Read the fixed per-request cost histogram.
   * @returns Per-request cost histogram; entry i counts priced rows below HISTOGRAM_EDGES[i], the last entry the rest.
   */
  histogramCounts(): readonly number[] {
    return Array.from({ length: HISTOGRAM_EDGES.length + 1 }, (_, bucket) => this.histogram.get(bucket) ?? 0)
  }

  /**
   * Running total over the time buckets.
   * @param daily - Bucket by local calendar day instead of local hour.
   * @returns Cumulative amount at each bucket start.
   */
  cumulative(daily = false): readonly { time: number; value: number }[] {
    let value = 0
    return this.buckets(daily).map((bucket) => {
      value += bucket.cost
      return { time: bucket.time, value }
    })
  }

  private fold(row: Charge, sign: 1 | -1): void {
    if (row.time < this.window.from || row.time >= this.window.to) return
    this.version++
    this.all.apply(row, sign)
    const date = new Date(row.time)
    const hour = date.getHours()
    const hourStart = row.time - (date.getMinutes() * 60_000 + date.getSeconds() * 1000 + date.getMilliseconds())
    fold(this.hourly, hourStart, row, sign)
    fold(this.daily, date.setHours(0, 0, 0, 0), row, sign)
    fold(this.byHourOfDay, hour, row, sign)
    fold(this.byWeekdayHour, date.getDay() * 24 + hour, row, sign)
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
  private removed: Charge[] = []
  private added: Charge[] = []
  private active: { window: CostWindow; index: CostIndex } | undefined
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
    const sessions = new Map<SessionId, readonly Charge[]>()
    for (const item of series) sessions.set(item.sessionId, sortRows(rowsOf(item)))
    this.removed = []
    this.added = []
    this.active = undefined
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
    for (const [key, row] of before) {
      const match = after.get(key)
      if (match === undefined || !sameRow(row, match)) this.removed.push(row)
    }
    for (const [key, row] of after) {
      const match = before.get(key)
      if (match === undefined || !sameRow(row, match)) this.added.push(row)
    }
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
   * The aggregation index for one window; a new window rebuilds it, an unchanged window folds pending row changes.
   * @param window - Half-open sampling window every reader shares.
   * @returns The index covering that window.
   */
  index(window: CostWindow): CostIndex {
    const active = this.active
    if (active === undefined || active.window.from !== window.from || active.window.to !== window.to) {
      const index = new CostIndex(window)
      for (const row of this.rows()) index.add(row)
      this.active = { window, index }
      this.removed = []
      this.added = []
      return index
    }
    for (const row of this.removed) active.index.remove(row)
    for (const row of this.added) active.index.add(row)
    this.removed = []
    this.added = []
    return active.index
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
