/** SQLite estimates are a cache keyed by session revision and rates. Auxiliary counters are independent receipts. */
import type { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { AuxiliaryUsage } from './session-usage.ts'
import type { SpendRequest } from './types.ts'

const count = z.number().int().nonnegative()
const parts = z.object({ input: count, cacheRead: count, cacheWrite: count, output: count, search: count })
const request = z.object({
  seq: count, time: count, turn: count.nullable(), step: count.nullable(),
  kind: z.enum(['answer', 'retry', 'prediction', 'memory', 'summary', 'title', 'search']),
  provider: z.string().nullable(), model: z.string().nullable(),
  input: count.nullable(), cacheRead: count.nullable(), cacheWrite: count.nullable(), output: count.nullable(), searches: count.nullable(),
  firstTokenMs: count.nullable(), durationMs: count.nullable(), parts: parts.nullable(), cost: count.nullable(),
})
const receipt = z.object({
  usage: z.object({ inputTokens: count, outputTokens: count, cacheReadTokens: count.default(0),
    cacheWriteTokens: count.default(0) }).optional(),
  searches: count, durationMs: count,
})

/** Stable address of a title or search request recorded before dispatch. */
export interface UsageAddress {
  id: SessionId
  created: number
  seq: number
  time: number
}

/** Content-free account index. Each writer uses the ledger's connection and lifetime. */
export class UsageIndex {
  /** @param db - Open spending database, with transactions controlled by the ledger. */
  constructor(private readonly db: DatabaseSync) {}

  /** Create both tables within the owner's migration transaction. */
  migrate(): void {
    this.db.exec(`CREATE TABLE IF NOT EXISTS usage_receipts (
      session_id TEXT NOT NULL, created INTEGER NOT NULL, seq INTEGER NOT NULL, value TEXT NOT NULL,
      PRIMARY KEY(session_id, created, seq)) STRICT;
      CREATE TABLE IF NOT EXISTS usage_cache (
      session_id TEXT PRIMARY KEY, created INTEGER NOT NULL, revision TEXT NOT NULL, prices TEXT NOT NULL,
      total INTEGER NOT NULL, unpriced INTEGER NOT NULL, rows TEXT NOT NULL) STRICT`)
  }

  /** Preserve auxiliary billing evidence without updating admission or the session log.
   * @param address - Log position of the original request.
   * @param value - Provider-reported counters and observed elapsed time.
   */
  record(address: UsageAddress, value: AuxiliaryUsage): void {
    const data = receipt.parse(value)
    this.db.prepare('INSERT OR REPLACE INTO usage_receipts VALUES (?, ?, ?, ?)')
      .run(address.id, address.created, address.seq, JSON.stringify(data))
    this.db.prepare('DELETE FROM usage_cache WHERE session_id = ?').run(address.id)
  }

  /** Read auxiliary counters for one lifetime.
   * @param id - Session to inspect.
   * @param created - Session creation time, to exclude reused identifiers.
   * @returns Validated receipts indexed by request sequence.
   */
  receipts(id: SessionId, created: number): Map<number, AuxiliaryUsage> {
    const rows = this.db.prepare('SELECT seq, value FROM usage_receipts WHERE session_id = ? AND created = ?').all(id, created)
    return new Map(rows.map(row => [count.parse(row.seq), receipt.parse(JSON.parse(z.string().parse(row.value)))]))
  }

  /** Read only an exact current cache match.
   * @param id - Source conversation.
   * @param created - Session lifetime.
   * @param revision - Storage revision of the complete recorded history.
   * @param prices - Canonical price schedule used by the estimator.
   * @returns Stored charges or undefined when a new fold is needed.
   */
  lookup(id: SessionId, created: number, revision: string, prices: string): SpendRequest[] | undefined {
    const value = this.db.prepare('SELECT rows FROM usage_cache WHERE session_id = ? AND created = ? AND revision = ? AND prices = ?')
      .get(id, created, revision, prices)
    if (!value) return undefined
    return z.array(request).parse(JSON.parse(z.string().parse(value.rows)))
  }

  /** Replace one session's account estimate after reading its full local history.
   * @param id - Source conversation.
   * @param created - Session creation time.
   * @param revision - Observed storage revision.
   * @param prices - Effective prices at read time.
   * @param rows - Distinct request charges after dropping inherited events.
   */
  save(id: SessionId, created: number, revision: string, prices: string, rows: readonly SpendRequest[]): void {
    const total = rows.reduce((sum, row) => sum + (row.cost ?? 0), 0)
    this.db.prepare('INSERT OR REPLACE INTO usage_cache VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, created, revision, prices, total, rows.filter(row => row.cost === null).length, JSON.stringify(rows))
  }

  /** Drop both kinds of per-session data.
   * @param id - Deleted conversation whose auxiliary data must not be retained.
   */
  forget(id: SessionId): void {
    this.db.prepare('DELETE FROM usage_receipts WHERE session_id = ?').run(id)
    this.db.prepare('DELETE FROM usage_cache WHERE session_id = ?').run(id)
  }
}
