/** Runtime-only first-entry acknowledgement for new Security conversations. */
import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { brandString } from '@deepseek-ai/dsh-brand'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  SecurityEntryChallenge, SecurityEntryChallengeId, SecurityEntryLocale,
} from './types.ts'

/** Reading interval required before any acknowledgement. */
export const SECURITY_ENTRY_WAIT_MS = 10_000
/** Maximum time between opening a challenge and consuming it. */
export const SECURITY_ENTRY_CHALLENGE_LIFETIME_MS = 300_000

const DECLARATIONS: Readonly<Record<SecurityEntryLocale, string>> = Object.freeze({
  zh: '我确认已获得授权，并将严格遵守授权范围',
  en: 'I am authorized to perform these actions and will stay within the agreed scope',
})

/**
 * Declaration the Host accepts for one locale.
 * @param locale - Language requested by the confirmation dialog.
 * @returns Exact statement the client must display and the Host must receive.
 */
export function securityEntryDeclaration(locale: SecurityEntryLocale): string { return DECLARATIONS[locale] }

interface PendingChallenge {
  readonly id: SecurityEntryChallengeId
  readonly sessionId: SessionId | null
  readonly started: number
  readonly waitMs: number
  readonly declaration: string
}

/** Runtime acknowledgement, before deployment policy is applied. */
export interface SecurityEntryPermissionState {
  /** Whether this Host lifetime already acknowledged the first entry. */
  readonly acknowledged: boolean
}

/**
 * One Host-lifetime acknowledgement and at most one pending challenge.
 *
 * The clock is monotonic so a client cannot shorten the reading interval by
 * changing system time. Every challenge is single-use and bound to one session
 * and one declaration.
 */
export class SecurityEntryPermission {
  private acknowledged = false
  private challenge: PendingChallenge | undefined

  /**
   * @param now - Monotonic clock used for the reading interval and challenge lifetime.
   */
  constructor(private readonly now: () => number = () => performance.now()) {}

  /**
   * Read the current acknowledgement without consuming a pending challenge.
   * @returns Acknowledgement for this Host lifetime.
   */
  read(): SecurityEntryPermissionState {
    return { acknowledged: this.acknowledged }
  }

  /**
   * Open one challenge for a new main conversation, or before a session exists on Hero (`null`).
   * @param sessionId - New conversation the challenge belongs to, or null when confirming from a sessionless Hero.
   * @param locale - Language of the declaration the Host will accept.
   * @param waitMs - Reading duration this deployment requires; zero when no confirmation is asked for.
   * @returns Challenge with the required authorization declaration.
   */
  begin(sessionId: SessionId | null, locale: SecurityEntryLocale, waitMs: number = SECURITY_ENTRY_WAIT_MS): SecurityEntryChallenge {
    const id = brandString<SecurityEntryChallengeId>(randomUUID())
    const declaration = securityEntryDeclaration(locale)
    this.challenge = { id, sessionId, started: this.now(), waitMs, declaration }
    return { id, waitMs, declaration }
  }

  /**
   * Consume the challenge after the reading interval and a matching declaration.
   * @param sessionId - Conversation the caller is confirming, or null for a sessionless Hero challenge.
   * @param id - Challenge issued by begin.
   * @param declaration - Typed authorization declaration.
   * @returns Acknowledged runtime state.
   * @throws RemoteError `security-entry/consumed` when this Host already acknowledged the launch.
   * @throws RemoteError `security-entry/confirmation` when the challenge is absent or expired.
   * @throws RemoteError `security-entry/session` when the challenge belongs to another conversation.
   * @throws RemoteError `security-entry/wait` before the reading interval elapsed.
   * @throws RemoteError `security-entry/declaration` when the NFKC-normalized statement does not match.
   */
  confirm(sessionId: SessionId | null, id: SecurityEntryChallengeId, declaration: string): SecurityEntryPermissionState {
    if (this.acknowledged) {
      throw new RemoteError('security-entry/consumed', 'The security-mode notice is already confirmed for this launch.', { acknowledged: true })
    }
    const challenge = this.challenge
    if (challenge === undefined || challenge.id !== id) {
      throw new RemoteError('security-entry/confirmation', 'Open the confirmation again.', { remainingMs: 0 })
    }
    const elapsed = this.now() - challenge.started
    if (elapsed > SECURITY_ENTRY_CHALLENGE_LIFETIME_MS) {
      this.challenge = undefined
      throw new RemoteError('security-entry/confirmation', 'The confirmation expired. Open it again.', { remainingMs: 0 })
    }
    if (challenge.sessionId !== sessionId) {
      throw new RemoteError('security-entry/session', 'This confirmation belongs to another conversation.', { sessionId: challenge.sessionId ?? brandString<SessionId>('') })
    }
    if (elapsed < challenge.waitMs) {
      throw new RemoteError('security-entry/wait', 'Wait for the confirmation countdown.', { remainingMs: Math.ceil(challenge.waitMs - elapsed) })
    }
    if (declaration.normalize('NFKC').trim() !== challenge.declaration.normalize('NFKC')) {
      throw new RemoteError('security-entry/declaration', 'Type the declaration exactly as shown.', { declaration: challenge.declaration })
    }
    this.challenge = undefined
    this.acknowledged = true
    return this.read()
  }

  /**
   * Drop one pending challenge without granting the acknowledgement.
   * @param id - Challenge to cancel; an absent or replaced identity is ignored.
   * @returns Current runtime state.
   */
  cancel(id: SecurityEntryChallengeId): SecurityEntryPermissionState {
    if (this.challenge?.id === id) this.challenge = undefined
    return this.read()
  }

  /** Drop a pending challenge when the confirmation preference changes. */
  invalidate(): void { this.challenge = undefined }
}
