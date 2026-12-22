/** Historical occupancy from reservation lifetimes and fixed-price settlements. */
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { SpendPeriod, SpendWindowPoint } from './types.ts'

const count = z.number().int().nonnegative()
const meta = z.object({ since: count, revision: count })
const change = z.object({ stamp: count, delta: z.number().int() })
const RESOLUTION = 120

/** Preserve the earliest and latest state and both extremes per time bin. */
function compact(points: SpendWindowPoint[], start: number, end: number): SpendWindowPoint[] {
  if (points.length <= RESOLUTION * 2 || start === end) return points
  const result: SpendWindowPoint[] = []
  const bins = Map.groupBy(points, point => Math.floor((point.time - start) * RESOLUTION / (end - start)))
  for (const values of bins.values()) {
    const minimum = values.reduce((a, b) => a.total < b.total ? a : b)
    const maximum = values.reduce((a, b) => a.total > b.total ? a : b)
    for (const point of values) {
      if (point === values[0] || point === minimum || point === maximum || point === values.at(-1)) result.push(point)
    }
  }
  return result
}

/** Each interval is half open. Pending reservations apply to all windows and survive resets. */
export class WindowHistory {
  /**
   * Use the same connection and transaction as the admission ledger.
   * @param db - Ledger database.
   * @param durations - Rolling windows in milliseconds, including the longest retention window.
   */
  constructor(private readonly db: DatabaseSync, private readonly durations: Readonly<Record<SpendPeriod, number>>) {}

  /**
   * Seed only the opening occupancy. Older ledgers have no reservation start or reset history.
   * @param now - First observable time for this database.
   */
  migrate(now: number): void {
    this.db.exec(`CREATE TABLE IF NOT EXISTS quota_epoch (
      id INTEGER PRIMARY KEY CHECK(id = 1), since INTEGER NOT NULL, revision INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS quota_intervals (
      period TEXT, ticket TEXT, started INTEGER NOT NULL, ended INTEGER, amount INTEGER NOT NULL CHECK(amount >= 0)) STRICT;
      CREATE INDEX IF NOT EXISTS quota_expiry ON quota_intervals(ended);
      CREATE UNIQUE INDEX IF NOT EXISTS quota_ticket ON quota_intervals(ticket) WHERE ticket IS NOT NULL`)
    if (!this.db.prepare('INSERT OR IGNORE INTO quota_epoch VALUES (1, ?, 0)').run(now).changes) return
    this.db.prepare(`INSERT INTO quota_intervals
      SELECT NULL, id, ?, NULL, reserved FROM charges WHERE state = 'pending'`).run(now)
    const seed = this.db.prepare(`INSERT INTO quota_intervals
      SELECT ?, NULL, ?, time + ?, COALESCE(cost, reserved) FROM charges
      WHERE state != 'pending' AND time + ? > ? AND NOT EXISTS (
        SELECT 1 FROM window_exclusions WHERE charge_id = charges.id AND period = ?)`)
    for (const [period, duration] of Object.entries(this.durations)) seed.run(period, now, duration, duration, now, period)
  }

  private changed(time: number): void {
    this.db.prepare('UPDATE quota_epoch SET revision = revision + 1 WHERE id = 1').run()
    this.db.prepare('DELETE FROM quota_intervals WHERE ended <= ?').run(time - this.durations['30d'])
  }

  /** Current change number shared by all local writers. */
  get revision(): number {
    return count.parse(this.db.prepare('SELECT revision FROM quota_epoch WHERE id = 1').get()?.revision)
  }

  /**
   * Record the first instant of a reservation.
   * @param id - Reservation ticket.
   * @param time - Admission time.
   * @param amount - Reserved micro-CNY.
   */
  reserve(id: string, time: number, amount: number): void {
    this.db.prepare('INSERT INTO quota_intervals VALUES (NULL, ?, ?, NULL, ?)').run(id, time, amount)
    this.changed(time)
  }

  /**
   * End the shared reservation and freeze the amount until expiry or reset.
   * @param id - Reservation ticket.
   * @param time - Settlement time.
   * @param amount - Micro-CNY, including uncertain reservations.
   */
  settle(id: string, time: number, amount: number): void {
    this.db.prepare('UPDATE quota_intervals SET ended = ?, ticket = NULL WHERE ticket = ?').run(time, id)
    if (amount > 0) {
      const insert = this.db.prepare('INSERT INTO quota_intervals VALUES (?, NULL, ?, ?, ?)')
      for (const [period, duration] of Object.entries(this.durations)) insert.run(period, time, time + duration, amount)
    }
    this.changed(time)
  }

  /**
   * End completed charges for selected windows, without shortening a pending reservation.
   * @param time - Reset time.
   * @param period - One window or all six.
   */
  reset(time: number, period?: SpendPeriod): void {
    this.db.prepare('UPDATE quota_intervals SET ended = ? WHERE ended > ? AND (? IS NULL OR period = ?)')
      .run(time, time, period ?? null, period ?? null)
    this.changed(time)
  }

  /**
   * Read the actual charges and reservations seen by a rolling window.
   * @param period - Selected duration.
   * @param start - Earliest requested time, clipped to available observations.
   * @param now - Upper bound, inclusive.
   * @returns Timestamped occupancy in integer micro-CNY.
   */
  points(period: SpendPeriod, start: number, now: number): SpendWindowPoint[] {
    const { since } = meta.parse(this.db.prepare('SELECT since, revision FROM quota_epoch WHERE id = 1').get())
    const from = Math.min(now, Math.max(since, start, now - this.durations['30d']))
    const rows = this.db.prepare(`WITH events AS (
      SELECT MAX(started, ?) AS stamp, amount AS delta FROM quota_intervals
        WHERE (period IS NULL OR period = ?) AND started <= ? AND (ended IS NULL OR ended > ?)
      UNION ALL
      SELECT ended, -amount FROM quota_intervals WHERE (period IS NULL OR period = ?) AND ended > ? AND ended <= ?)
      SELECT stamp, SUM(delta) AS delta FROM events GROUP BY stamp ORDER BY stamp`).iterate(from, period, now, from, period, from, now)
    const points: SpendWindowPoint[] = []
    let total = 0
    for (const raw of rows) {
      const { stamp, delta } = change.parse(raw)
      if (!points.length && stamp !== from) points.push({ time: from, total })
      total += delta
      points.push({ time: stamp, total })
    }
    if (!points.length) points.push({ time: from, total })
    if (points.at(-1)?.time !== now) points.push({ time: now, total })
    return compact(points, from, now)
  }
}
