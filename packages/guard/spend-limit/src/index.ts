/** Built-in spending admission for model streams and DeepSeek native search. */
import type { Context } from '@deepseek-ai/cordis'
import schema from '@deepseek-ai/schemastery'
import { principalOf, Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-web-search-deepseek'
import { nativeAsideKind } from '@deepseek-ai/dsh-session-query'
import type {} from '@deepseek-ai/dsh-session-projection'
import { z } from 'zod'
import { SpendRecovery, type SpendContinuationHandler } from './continuation.ts'
import type { Session, SessionHeader, SessionId } from '@deepseek-ai/dsh-session'
import { SpendLedger } from './ledger.ts'
import { SpendGate } from './gate.ts'
import type { AuxiliaryUsage } from './session-usage.ts'
import { spendFacts, spendRows, spendSummary } from './session-usage.ts'
import type { UsageAddress } from './usage-index.ts'
import type { SpendChange, SpendCursor, SpendReport, SpendRequest, SpendSeries, SpendWindowPoint } from './types.ts'
import { DEFAULT_RATES } from './pricing.ts'
import type { SessionSpendUsage, SpendPeriod, SpendPreferences, SpendRate, SpendSnapshot, SpendWindowUpdate } from './types.ts'
export type * from './types.ts'

/** Deployment-owned ledger path and conservative rates. User limits live in the ledger. */
export interface Config {
  /** SQLite ledger path, independent of individual conversations. */
  path: string
  /** Interval in milliseconds for rechecking waiting requests and durable pauses. */
  pollMs: number
  /** Provider/model rates used for reservations and settlement estimates. */
  rates: SpendRate[]
}
/** All deployment-varying rates are configurable without changing source. */
export const Config = schema.object({
  path: schema.string().required(), pollMs: schema.number().step(1).min(50).max(60000).default(1000), rates: schema.array(schema.object({
    providers: schema.array(schema.string()).required(), models: schema.array(schema.string()).required(),
    input: schema.number().min(0).max(10000).required(), cachedInput: schema.number().min(0).max(10000).required(),
    cacheWrite: schema.number().min(0).max(10000).required(), output: schema.number().min(0).max(10000).required(),
    contextTokens: schema.number().step(1).min(1).max(100000000).required(),
    maxOutputTokens: schema.number().step(1).min(1).max(100000000).required(), searchRequest: schema.number().min(0).max(10000).required(),
  })).default(DEFAULT_RATES) })
export const name = 'spend-limit'
export const inject = ['llm']
declare module '@deepseek-ai/cordis' { interface Context { spendLimit: SpendLimitRemote } }
interface SpendRuntime { ready: Promise<SpendGate>; recovery: SpendRecovery }
// The title producer extends the purpose map only in profiles which install it.
function auxiliaryTitle(purpose?: string): boolean { return purpose === 'session-title' }
/** Side conversations and quick questions share their parent's bill. Forks and subagents keep their own. */
function billOf({ id, parentSession, origin }: SessionHeader): Required<Pick<SpendSeries, 'billingId' | 'origin'>> {
  const aside = origin === 'side' ? origin : nativeAsideKind(id, parentSession)
  return parentSession === undefined || aside === undefined ? { billingId: id, origin: 'main' }
    : { billingId: parentSession, origin: aside }
}
const count = z.number().int().nonnegative()
const usageSchema = z.object({ input_tokens: count, output_tokens: count,
  cache_read_input_tokens: count.optional(), cache_creation_input_tokens: count.optional() })
/** Session events that can change a conversation's priced rows; see `spendFacts.apply`. */
const rowEvents = new Set(['request/header', 'step/start', 'llm/retry-started', 'assistant/attempt', 'assistant/message',
  'memory/extraction', 'input/prediction', 'compaction/summary', 'session/title-llm-request', 'session/title',
  'web/deepseek-search-llm-request'])
/** In-flight readings refresh at this interval while a request streams. */
const LIVE_FRAME_MS = 1_000

/** Authenticated settings and observations; no request content or credentials are stored. */
export class SpendLimitRemote extends TypertRemoteService {
  private readonly lifetime = new AbortController()
  private readonly changes = new Set<(sessionId?: SessionId) => void>()
  private frames = 0
  /** @param ctx - Service owner. @param runtime - Owned ledger and recovery worker. */
  constructor(ctx: Context, private readonly runtime: SpendRuntime) {
    super(ctx, 'spendLimit', { namespace: 'spending' })
    ctx.effect(() => () => { this.lifetime.abort() }, 'spend-limit: end change streams')
  }
  /**
   * Record that durable totals or one conversation's priced rows changed.
   * Open `watch` streams coalesce the mark into their next frame.
   * @param sessionId - Conversation whose rows changed; omit for a totals-only change.
   */
  markChanged(sessionId?: SessionId): void {
    for (const listener of [...this.changes]) listener(sessionId)
  }
  private assertOwner(action: string): void {
    if (principalOf(this.ctx.invocation) !== undefined) throw new RemoteError('spending/owner-required',
      'Only the application owner can access this spending operation.', { action })
  }
  /**
   * Register the lifecycle owner that captures and restores ordinary conversations.
   * @param handler - Normal conversation restoration path.
   * @param capture - Tests ownership of a live Session before creating a durable pause.
   * @returns Cancelling, draining registration disposer.
   */
  registerContinuation(handler: SpendContinuationHandler, capture: (id: SessionId) => boolean): () => Promise<void> {
    return this.runtime.recovery.register(handler, capture)
  }
  /**
   * Discard a conversation's saved continuation, including one awaiting restoration.
   * @param sessionId - Conversation whose pending continuation has been withdrawn.
   * @param retainUsage - Keep receipts for a cleared side generation still in the parent bill.
   */
  async forgetSession(sessionId: SessionId, retainUsage: boolean = false): Promise<void> {
    const { ledger } = await this.runtime.ready
    ledger.clearSession(sessionId)
    if (!retainUsage) ledger.usage.forget(sessionId)
    this.markChanged(sessionId)
  }
  /**
   * Read the durable ledger; initialization failures remain visible to every caller.
   * @returns Shared limits, rolling totals and local waiters.
   */
  @Remote
  async get(): Promise<SpendSnapshot> {
    this.assertOwner('spending/get')
    return this.read()
  }

  private async read(): Promise<SpendSnapshot> {
    const gate = await this.runtime.ready
    const snapshot = gate.ledger.snapshot(gate.waiting)
    const live = gate.liveUsage()
    return live.length ? { ...snapshot, live } : snapshot
  }
  /**
   * Read rolling occupancy independently of the current price schedule or retained sessions.
   * @param period - Ledger window.
   * @param start - Earliest desired timestamp, in milliseconds since the epoch.
   * @returns Recorded occupancy changes, bounded to the last 30 days.
   */
  @Remote
  async windowHistory(period: SpendPeriod, start: number): Promise<SpendWindowPoint[]> {
    this.assertOwner('spending/windowHistory')
    if (!Number.isSafeInteger(start) || start < 0) throw new RemoteError('gateway/internal', 'Invalid history start time.', {})
    return (await this.runtime.ready).ledger.windowHistory(period, start)
  }

  /**
   * Read recorded estimates for a conversation, all its side generations and its quick questions, even when limits are off.
   * @param sessionId - Conversation to inspect; only the application owner may read it.
   * @returns CNY estimate and bounded cumulative history, with missing usage or rates counted explicitly.
   */
  @Remote
  async sessionUsage(sessionId: SessionId): Promise<SessionSpendUsage> {
    this.assertOwner('spending/sessionUsage')
    const query = this.queries()
    const gate = await this.runtime.ready
    const rows = [...await this.charges(gate, sessionId)]
    for (const { header, live } of await query.listSessions()) {
      if (header.parentSession !== sessionId || billOf(header).billingId !== sessionId) continue
      // Quick questions add one session each. Stored ones that did not change are read from the index.
      for (const row of await this.charges(gate, header.id, !live)) rows.push(row)
    }
    return spendSummary(rows)
  }

  private queries() {
    const query = this.ctx.get('sessionQuery')
    if (query === undefined) throw new RemoteError('gateway/internal', 'Session history is unavailable.', {})
    return query
  }

  private async charges(gate: SpendGate, id: SessionId, stored = false): Promise<SpendRequest[]> {
    const signal = this.ctx.invocation?.signal
    const index = gate.ledger.usage
    const prices = JSON.stringify(gate.rates)
    const options = signal === undefined ? {} : { signal }
    if (stored) {
      const snapshot = await this.ctx.get('sessionPersistence')?.stat(id, options)
      if (snapshot) {
        const cached = index.lookup(id, snapshot.header.createdAt, snapshot.revision, prices)
        if (cached) return cached
      }
    }
    using source = await this.queries().observeSession(id, { ...options, projectionMode: 'none' })
    const created = source.header.createdAt
    const rows = spendRows(source.data.evaluateState(spendFacts), gate.rates, index.receipts(id, created))
    if (source.revision) index.save(id, created, source.revision, prices, rows)
    return rows
  }

  /**
   * Read request-level costs for the application owner. Each page contains at most 500 rows.
   * @param cursor - Resume a previous read at the named session and local offset.
   * @param billingId - Read only the conversations charged to this bill; every stored conversation when omitted.
   * @returns Price estimates grouped by billing conversation, the next cursor, and unreadable session ids.
   */
  @Remote
  async costPage(cursor?: SpendCursor, billingId?: SessionId): Promise<SpendReport> {
    this.assertOwner('spending/costPage')
    if (cursor && (!Number.isSafeInteger(cursor.offset) || cursor.offset < 0)) {
      throw new RemoteError('gateway/internal', 'Invalid cost report offset.', {})
    }
    const gate = await this.runtime.ready
    const signal = this.ctx.invocation?.signal
    const list = await this.queries().listSessions(signal)
    const result: SpendReport = { series: [], next: null, unavailable: [] }
    let remaining = 500
    for (const { header, live } of list.sort((a, b) => a.header.id < b.header.id ? -1 : a.header.id > b.header.id ? 1 : 0)) {
      signal?.throwIfAborted()
      const id = header.id
      if (cursor && id < cursor.sessionId) continue
      const bill = billOf(header)
      if (billingId !== undefined && bill.billingId !== billingId) continue
      const offset = cursor?.sessionId === id ? cursor.offset : 0
      if (remaining === 0) { result.next = { sessionId: id, offset }; break }
      try {
        const rows = await this.charges(gate, id, !live)
        const requests = rows.slice(offset, offset + remaining)
        if (requests.length) result.series.push({ sessionId: id, ...bill, requests })
        remaining -= requests.length
        if (offset + requests.length < rows.length) {
          result.next = { sessionId: id, offset: offset + requests.length }
          break
        }
      } catch (error) {
        signal?.throwIfAborted()
        this.ctx.logger.warn('spend-limit: a session was omitted from the cost report', error)
        result.unavailable.push(id)
      }
    }
    return result
  }

  /**
   * Read one conversation's priced rows for an incremental refresh.
   * @param sessionId - Conversation to read; only the application owner may read it.
   * @returns The conversation's rows with its bill owner, or null when it no longer exists.
   */
  @Remote
  async sessionCost(sessionId: SessionId): Promise<SpendSeries | null> {
    this.assertOwner('spending/sessionCost')
    const gate = await this.runtime.ready
    const signal = this.ctx.invocation?.signal
    const entry = (await this.queries().listSessions(signal)).find(item => item.header.id === sessionId)
    if (entry === undefined) return null
    return { sessionId, ...billOf(entry.header), requests: await this.charges(gate, sessionId, !entry.live) }
  }

  /**
   * Follow durable totals and conversation changes without polling.
   * @param signal - Client stream cancellation, including disconnect.
   * @returns The current state, then one frame per coalesced change; in-flight readings refresh once a second while a request streams.
   */
  @Remote({ mode: 'stream' })
  async *watch(signal: AbortSignal): AsyncIterable<SpendChange> {
    this.assertOwner('spending/watch')
    const gate = await this.runtime.ready
    const combined = AbortSignal.any([signal, this.lifetime.signal])
    const sessions = new Set<SessionId>()
    let wake = Promise.withResolvers<void>()
    let version = 0
    let seen = -1
    let live = ''
    let timer: ReturnType<typeof setInterval> | undefined
    const notify = (sessionId?: SessionId): void => {
      if (sessionId !== undefined) sessions.add(sessionId)
      version++
      wake.resolve()
    }
    const stopLedger = gate.ledger.onChange(() => { notify() })
    const cancelled = (): void => { notify() }
    this.changes.add(notify)
    combined.addEventListener('abort', cancelled, { once: true })
    try {
      for (;;) {
        if (seen === version) await wake.promise
        if (combined.aborted) break
        wake = Promise.withResolvers<void>()
        seen = version
        const readings = gate.liveUsage()
        const snapshot = gate.ledger.snapshot(gate.waiting)
        const dirty = [...sessions]
        sessions.clear()
        yield { revision: ++this.frames, sessions: dirty, snapshot: readings.length ? { ...snapshot, live: readings } : snapshot }
        clearInterval(timer)
        timer = !gate.hasLiveReaders() && readings.length === 0 ? undefined : setInterval(() => {
          const next = JSON.stringify(gate.liveUsage())
          if (next === live) return
          live = next
          notify()
        }, LIVE_FRAME_MS)
        live = JSON.stringify(readings)
      }
    } finally {
      clearInterval(timer)
      stopLedger()
      this.changes.delete(notify)
      combined.removeEventListener('abort', cancelled)
    }
  }

  /**
   * Save user preferences across local processes.
   * @param preferences - Complete user limits.
   * @returns Committed settings and totals.
   */
  @Remote
  async configure(preferences: SpendPreferences): Promise<SpendSnapshot> {
    this.assertOwner('spending/configure')
    const gate = await this.runtime.ready
    gate.ledger.configure(preferences)
    await this.runtime.recovery.flush(gate)
    return this.get()
  }
  /**
   * Save one window without overwriting concurrent changes to another window.
   * @param update - Window and the settings to change.
   * @returns Committed preferences and totals.
   */
  @Remote
  async configureWindow(update: SpendWindowUpdate): Promise<SpendSnapshot> {
    this.assertOwner('spending/configure-window')
    const gate = await this.runtime.ready
    gate.ledger.configureWindow(update)
    await this.runtime.recovery.flush(gate)
    return this.get()
  }
  /**
   * Save the automatic continuation preference independently of window settings.
   * @param enabled - Whether paused conversations should continue when capacity returns.
   * @returns Committed preferences and totals.
   */
  @Remote
  async setAutoResume(enabled: boolean): Promise<SpendSnapshot> {
    this.assertOwner('spending/auto-resume')
    const gate = await this.runtime.ready
    gate.ledger.setAutoResume(enabled)
    await this.runtime.recovery.flush(gate)
    return this.get()
  }
  /**
   * Disable all windows while preserving their amounts and accounting records.
   * @returns Committed preferences and totals after eligible conversations resume.
   */
  @Remote
  async disableAll(): Promise<SpendSnapshot> {
    this.assertOwner('spending/disable-all')
    const gate = await this.runtime.ready
    gate.ledger.disableAll()
    await this.runtime.recovery.flush(gate)
    return this.get()
  }
  /**
   * Clear manual pause.
   * @returns Updated state; remaining limits still apply.
   */
  @Remote
  async resume(): Promise<SpendSnapshot> {
    this.assertOwner('spending/resume')
    const gate = await this.runtime.ready
    gate.ledger.resume()
    await this.runtime.recovery.flush(gate)
    return this.get()
  }
  /**
   * Clear completed statistics.
   * @param period - One rolling window; omission resets all completed statistics.
   * @returns Remaining active reservations and settings.
   */
  @Remote
  async reset(period?: SpendPeriod): Promise<SpendSnapshot> {
    this.assertOwner('spending/reset')
    const gate = await this.runtime.ready
    gate.ledger.reset(period)
    await this.runtime.recovery.flush(gate)
    return this.get()
  }
}

/**
 * Install admission before provider dispatch and retain the ledger through request teardown.
 * @param ctx - Root application scope.
 * @param config - Validated deployment settings.
 */
export async function apply(ctx: Context, config: Config): Promise<void> {
  let address: ((session: Session, kind: 'title' | 'search') => UsageAddress | undefined) | undefined
  ctx.inject(['sessionProjections'], async (scope) => {
    const sequence = z.number().int().min(-1)
    const request = z.object({ seq: sequence, time: z.number() })
    const billingEvents = new Set(['assistant/message', 'assistant/attempt', 'memory/extraction', 'input/prediction',
      'compaction/summary', 'session/title-llm-request', 'session/title', 'web/deepseek-search-llm-request'])
    const projection = await scope.sessionProjections.register({
      key: 'sessionSpendRevision', stateVersion: 2,
      stateSchema: z.object({ revision: sequence, title: request.optional(), search: request.optional() }),
      init: () => ({ revision: -1 }),
      apply: (previous, event) => {
        const type: string = event.type
        if (!billingEvents.has(type) && !(type === 'tool/result' && previous.search)) return previous
        return { ...previous, revision: event.seq,
          ...(type === 'session/title-llm-request' ? { title: { seq: event.seq, time: event.time } } : {}),
          ...(type === 'web/deepseek-search-llm-request' ? { search: { seq: event.seq, time: event.time } } : {}) }
      },
      wire: { viewSchema: sequence, view: value => value.revision, summary: true },
    })
    scope.effect(() => {
      address = (session, kind) => {
        const stamp = projection.stateOf(session)[kind]
        return stamp && { id: session.id, created: session.header.createdAt, ...stamp }
      }
      return () => { address = undefined }
    }, 'spend-limit: bind auxiliary request positions')
  })
  // The plugin handle is not the service instance; live marks reach streams through the registered service.
  let changes: SpendLimitRemote | undefined
  const mark = (sessionId?: SessionId): void => { changes?.markChanged(sessionId) }
  let closing = false
  const ready = SpendLedger.open(config.path)
    .then(ledger => new SpendGate(ledger, config.rates, config.pollMs, id => recovery.canCapture(id), () => { mark() }))
  void ready.catch((error: unknown) => { ctx.logger.error('spend-limit: ledger unavailable; paid requests remain blocked'); ctx.logger.error(error) })
  const recovery = new SpendRecovery((error) => {
    ctx.logger.error('spend-limit: paused conversation remains pending; recovery failed')
    ctx.logger.error(error)
  })
  let stopPolling: (() => void) | undefined
  void ready.then((gate) => {
    if (closing) return
    const timer = setInterval(() => { void recovery.flush(gate) }, config.pollMs)
    stopPolling = () => { clearInterval(timer) }
  }, () => { /* Initialization failure is reported above and blocks paid requests. */ })
  const service = ctx.plugin(SpendLimitRemote, { ready, recovery })
  const record = (gate: SpendGate, stamp: UsageAddress, data: AuxiliaryUsage): void => {
    try { gate.ledger.usage.record(stamp, data); mark(stamp.id) }
    catch (error) {
      // A missing receipt stays unpriced. Replaying a successful provider call could charge the user twice.
      ctx.logger.warn('spend-limit: could not save auxiliary usage', error)
    }
  }
  const stopStream = ctx.on('llm/stream', async function* (request, next) {
    const owner = auxiliaryTitle(request.purpose) && request.sessionId ? ctx.get('sessions')?.get(request.sessionId) : undefined
    const title = owner && address?.(owner, 'title')
    const gate = await ready
    if (closing) throw new Error('spend-limit: service is closing')
    if (!title) { yield* gate.stream(request, next); return }
    for await (const chunk of gate.stream(request, next)) {
      if (chunk.type === 'usage') {
        record(gate, title, { usage: chunk.usage, searches: 0, durationMs: Math.max(0, Date.now() - title.time) })
      }
      yield chunk
    }
  })
  const pendingSearches = new WeakMap<Session, UsageAddress[]>()
  const stopSearchEvents = ctx.on('session/event', (session, event) => {
    if (event.type !== 'web/deepseek-search-llm-request') return
    const queue = pendingSearches.get(session) ?? []
    queue.push({ id: session.id, created: session.header.createdAt, seq: event.seq, time: event.time })
    pendingSearches.set(session, queue)
  })
  const stopRowEvents = ctx.on('session/event', (session, event) => {
    if (rowEvents.has(event.type)) mark(session.id)
  })
  const stopSearch = ctx.on('web/deepseek-search-request', async (request, signal, next) => {
    const owner = ctx.get('agents')?.currentInitiator()?.session
    const search = (owner && pendingSearches.get(owner)?.shift()) ?? (owner && address?.(owner, 'search'))
    const gate = await ready
    if (closing) throw new Error('spend-limit: service is closing')
    return gate.call({ provider: 'deepseek-official', model: request.body.model, maxTokens: request.body.max_tokens, searches: request.body.tools[0].max_uses }, async () => {
      const value = await next()
      const parsed = usageSchema.safeParse(value.usage)
      const counters = parsed.success ? parsed.data : undefined
      const usage = counters && { inputTokens: counters.input_tokens, outputTokens: counters.output_tokens,
        cacheReadTokens: counters.cache_read_input_tokens ?? 0, cacheWriteTokens: counters.cache_creation_input_tokens ?? 0 }
      const searches = value.content?.filter(block => block.type === 'web_search_tool_result').length
      if (search) record(gate, search, { usage, searches: searches ?? 0, durationMs: Math.max(0, Date.now() - search.time) })
      return { value, ...(usage ? { usage } : {}), searches: searches ?? request.body.tools[0].max_uses }
    }, signal)
  })
  ctx.effect(() => async () => {
    closing = true
    stopPolling?.()
    stopStream(); stopSearch(); stopSearchEvents(); stopRowEvents()
    changes = undefined
    await recovery.close()
    // Failed initialization has already been reported; there is no owned handle to close.
    const gate = await ready.catch(() => undefined)
    await gate?.close()
    await service.dispose()
  }, 'spend-limit: admission and ledger')
  try { await service.await(); changes = ctx.get('spendLimit') }
  catch (error) {
    closing = true; stopPolling?.(); stopStream(); stopSearch(); stopSearchEvents(); stopRowEvents()
    await recovery.close()
    await (await ready.catch(() => undefined))?.close()
    throw error
  }
}
