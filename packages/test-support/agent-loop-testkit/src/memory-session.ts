/** Synchronous, non-persistent sessions for tests of event delivery, retirement and publication vetoes. */
import { randomUUID } from 'node:crypto'
import { Context } from '@deepseek-ai/cordis'
import { buildSessionHeader, checkSessionLog, SessionId, SessionSeq } from '@deepseek-ai/dsh-session'
import type {
  Session as SessionView, SessionHeader, SessionHeaderMeta, SessionEvent, SessionLogOffset, SessionMessageProjection,
  SessionSeedEventState,
} from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session/context'
import { ArraySessionData, buildForkCreation } from '@deepseek-ai/dsh-session-data'
import { Session } from '@deepseek-ai/dsh-session-store'
import { MemorySessionDataService } from './session-data.ts'

/** Owns test logs created without an installed provider. */
const detachedData = new MemorySessionDataService(new Context())

/** Borrowed log for an in-memory fixture, or an adopted log with an explicit event ownership mode. */
export interface MemoryLogOptions {
  readonly seed?: readonly SessionEvent[]
  readonly meta?: SessionHeaderMeta | SessionHeader
  readonly inheritedEventCount?: SessionLogOffset
  readonly eventState?: SessionSeedEventState
}

/**
 * Replay a log with no Store, lifecycle notifications or durable writes.
 * @param id - Fixture identity.
 * @param events - Borrowed events copied before construction.
 * @param header - Optional complete header.
 * @param inherited - Length of the inherited prefix.
 * @param projections - Message interpreters for the fixture.
 * @returns An independent Session over a private log.
 */
export function detachedSession(
  id: SessionId, events?: readonly SessionEvent[], header?: SessionHeader, inherited?: SessionLogOffset,
  projections: readonly SessionMessageProjection[] = [],
): Session {
  const log = checkSessionLog(id, header, events, inherited, 'snapshot')
  return Session.fromData(new ArraySessionData(log, detachedData), { mode: 'create', projections })
}

/**
 * Adopt a validated fixture without attaching it to a Store.
 * @param id - Expected identity.
 * @param events - Events with the stated ownership.
 * @param header - Header supplied by the reader.
 * @param inherited - Exact inherited prefix.
 * @param state - Aliasing state of the decoded events.
 * @returns A detached Session in restore mode.
 */
export function restoredSession(
  id: SessionId, events: readonly SessionEvent[], header: SessionHeader, inherited: SessionLogOffset, state: SessionSeedEventState,
): Session {
  const log = checkSessionLog(id, header, events, inherited, state)
  return Session.fromData(new ArraySessionData(log, detachedData), { mode: 'restore' })
}

/**
 * Prepare an unpublished, memory-only Session with the Store's actual interpreters.
 * @param ctx - Test context owning the Session Store.
 * @param id - Fixture identity.
 * @param options - Log and metadata.
 * @returns A Session for the test to enter and announce.
 */
export function prepareMemorySession(ctx: Context, id: SessionId, options: MemoryLogOptions = {}): SessionView {
  const header = options.meta && 'version' in options.meta ? options.meta : buildSessionHeader(id, options.meta)
  const log = checkSessionLog(id, header, options.seed, options.inheritedEventCount, options.eventState ?? 'snapshot')
  const data = new ArraySessionData(log, ctx.get('sessionData') ?? detachedData)
  return ctx.sessions.prepare(data, { mode: options.eventState ? 'restore' : 'create' })
}

/**
 * Publish an in-memory test log, with synchronous rollback on a creation veto.
 * @param ctx - Fiber that retains the Session until disposal.
 * @param id - Fixture identity, generated for tests with no external references.
 * @param options - Log and metadata.
 * @returns The announced Session. Tests of durable ownership use createLiveSession with a persistence provider.
 */
export function publishMemorySession(ctx: Context, id = SessionId(randomUUID()), options: MemoryLogOptions = {}): SessionView {
  const session = prepareMemorySession(ctx, id, options)
  const detach = ctx.effect(() => ctx.sessions.enter(session))
  try {
    ctx.sessions.announce(session)
  } catch (error) {
    void detach().catch((failure: unknown) => { ctx.logger.warn('Memory Session cleanup failed', failure) })
    throw error
  }
  return session
}

/**
 * Publish a memory-only child with the normal fork rules.
 * @param ctx - Test context owning the child.
 * @param source - Session with at least one event.
 * @param at - Inclusive cut, defaulting to the latest event.
 * @param id - Child identity.
 * @returns The announced child.
 */
export function forkMemorySession(ctx: Context, source: SessionView, at?: SessionSeq, id = SessionId(randomUUID())): SessionView {
  const { header, options } = buildForkCreation(source.readonlyView(), id, { at: at ?? SessionSeq(source.seq - 1) })
  return publishMemorySession(ctx, id, { meta: header, ...options })
}
