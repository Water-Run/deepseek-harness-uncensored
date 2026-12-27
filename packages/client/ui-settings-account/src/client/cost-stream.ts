/** The `cost-stream` resource: one full read, then Host change frames applied incrementally. */
import type { ResourceProvider } from '@deepseek-ai/dsh-client-resources/client'
import { RemoteError, remoteErrorOf, type RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendChange, SpendCursor, SpendReport, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'
import type { CostLedgerState, CostLedgerStore } from './cost-ledger.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface ResourceProtocolMap {
    'cost-stream': CostLedgerState
  }
}

/** One change frame with the connection generation that delivered it. */
export interface CostStreamItem {
  readonly generation: number
  readonly value: SpendChange
  /** Acknowledge the frame after its baseline or cursor was validated. */
  accept(): void
}

/** Everything the provider needs from the Host, narrowed so a test can drive it. */
export interface CostStreamDeps {
  /**
   * Read one page of every conversation's priced rows.
   * @param cursor - Next page's cursor, or undefined for the first page.
   * @returns The page, or its failure.
   */
  page(cursor?: SpendCursor): Promise<RemoteResult<SpendReport>>
  /**
   * Read one conversation's priced rows.
   * @param sessionId - Conversation to refresh.
   * @returns Its rows, null when it no longer exists, or the failure.
   */
  session(sessionId: SessionId): Promise<RemoteResult<SpendSeries | null>>
  /** @returns The reconnecting Host stream whose disposal interrupts pending reads. */
  stream(): AsyncIterable<CostStreamItem> & { dispose(): Promise<void> }
  /**
   * @param message - Diagnostic message.
   * @param error - What failed.
   */
  warn(message: string, error: unknown): void
}

/** The history one full read covers. */
interface CostHistory {
  readonly series: SpendSeries[]
  readonly unavailable: SessionId[]
}

/**
 * @param signal - Stream cancellation.
 * @returns Whether the address was released; read through a call so no earlier check narrows it away.
 */
function released(signal: AbortSignal): boolean {
  return signal.aborted
}

/**
 * @param message - Human diagnostic.
 * @returns A failure frame's error for an unavailable stream.
 */
function unavailable(message: string): RemoteError<'gateway/internal'> {
  return new RemoteError('gateway/internal', message, {})
}

/**
 * Read every page of the history.
 * @param deps - Host reads.
 * @param signal - Stream cancellation.
 * @returns Every conversation's rows, or the first page's failure.
 */
async function readAll(deps: CostStreamDeps, signal: AbortSignal): Promise<RemoteResult<CostHistory>> {
  const series: SpendSeries[] = []
  const missing: SessionId[] = []
  let cursor: SpendCursor | undefined
  do {
    const result = await deps.page(cursor)
    if (!result.ok) return { ok: false, error: result.error }
    series.push(...result.value.series)
    missing.push(...result.value.unavailable)
    cursor = result.value.next ?? undefined
  } while (cursor !== undefined && !released(signal))
  return { ok: true, value: { series, unavailable: missing } }
}

/**
 * Feed one ledger from the Host change stream.
 *
 * The stream's first frame is taken before the history read, so changes during the read arrive as later frames instead
 * of being lost; a frame that names conversations refreshes only those, and a durable change that names none reads the
 * whole history again. Failed incremental reads keep the last complete view and retry on the next frame.
 * Each new connection generation replaces the history, including changes missed while disconnected.
 * @param ledger - Ledger every cost view reads.
 * @param deps - Host reads and diagnostics.
 * @returns The `cost-stream` provider.
 */
export function costStreamProvider(ledger: CostLedgerStore, deps: CostStreamDeps): ResourceProvider<'cost-stream'> {
  return {
    protocol: 'cost-stream',
    async *open(_address, { signal }): AsyncGenerator<RemoteResult<CostLedgerState>> {
      if (released(signal)) return
      let watch: ReturnType<CostStreamDeps['stream']> | undefined
      let closing: Promise<void> | undefined
      const close = (): void => { closing ??= watch?.dispose() }
      try {
        watch = deps.stream()
        signal.addEventListener('abort', close, { once: true })
        const changes = watch[Symbol.asyncIterator]()
        const baseline = await changes.next()
        if (released(signal)) return
        if (baseline.done === true) {
          yield { ok: false, error: unavailable('The cost stream closed before its first frame.') }
          return
        }
        const history = await readAll(deps, signal)
        if (released(signal)) return
        if (!history.ok) {
          yield { ok: false, error: history.error }
          return
        }
        const opening = baseline.value
        let generation = opening.generation
        let reread = false
        const dirty = new Set<SessionId>()
        ledger.replaceAll(history.value.series, history.value.unavailable, opening.value)
        opening.accept()
        yield { ok: true, value: ledger.getSnapshot() }
        for (;;) {
          const next = await changes.next()
          if (released(signal)) return
          if (next.done === true) return
          const item = next.value
          if (ledger.needsHistory(item.value) || reread || item.generation !== generation) {
            const all = await readAll(deps, signal)
            if (released(signal)) return
            if (!all.ok) {
              reread = true
              yield { ok: false, error: all.error }
              continue
            }
            ledger.replaceAll(all.value.series, all.value.unavailable, item.value)
            generation = item.generation
            reread = false
          } else {
            for (const id of item.value.sessions) dirty.add(id)
            const updates = new Map<SessionId, SpendSeries | null>()
            for (const id of dirty) {
              const result = await deps.session(id)
              if (released(signal)) return
              if (!result.ok) {
                yield { ok: false, error: result.error }
                break
              }
              updates.set(id, result.value)
            }
            if (updates.size !== dirty.size) continue
            ledger.applyFrame(item.value, updates)
          }
          dirty.clear()
          item.accept()
          yield { ok: true, value: ledger.getSnapshot() }
        }
      } catch (error) {
        if (!released(signal)) {
          deps.warn('account: the cost stream failed', error)
          yield { ok: false, error: remoteErrorOf(error) ?? unavailable('The cost stream is unavailable.') }
        }
      } finally {
        signal.removeEventListener('abort', close)
        close()
        await closing
      }
    },
  }
}
