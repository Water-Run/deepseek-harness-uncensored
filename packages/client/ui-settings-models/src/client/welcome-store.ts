/**
 * Welcome-notice state derived from the welcome settings scope: the notice
 * follows the Host section and records its acknowledgement through it.
 */

import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import {
  WELCOME_NOTICE_ACK_FIELD, WELCOME_NOTICE_VERSION,
} from '../onboarding-copy.ts'

/** State rendered by the welcome step. */
export interface WelcomeNoticeState {
  status: 'idle' | 'loading' | 'ready' | 'saving' | 'error'
  acknowledged: boolean
  /** A returning desktop user can skip the film or let it close on its own. */
  upgrade?: boolean
  error: string | null
}

/** The welcome section as the notice reads it. */
export type WelcomeSection = Record<string, unknown>

/**
 * Accept any object section verbatim; a malformed durable value reads as an
 * empty section, so the notice treats it as unacknowledged instead of leaving
 * the scope stuck on its previous value.
 * @param section - the wire section value.
 * @returns the section object, or an empty one for non-object values.
 */
export function decodeWelcomeSection(section: unknown): WelcomeSection {
  return typeof section === 'object' && section !== null && !Array.isArray(section)
    ? section as WelcomeSection
    : {}
}

/* v8 ignore next 3 -- closed-union default only defends future source widening */
function assertNever(_value: never): never {
  throw new Error('unexpected welcome settings status')
}

/** Coordinates the durable Host acknowledgement. */
export class WelcomeNoticeStore {
  /** uSES-safe state source shared by the registered welcome step. */
  readonly store: SnapshotStore<WelcomeNoticeState> = createSnapshotStore<WelcomeNoticeState>({
    status: 'idle', acknowledged: false, error: null,
  })

  private saving = false
  private playing = false
  private readonly release: string | undefined
  private following: (() => void) | undefined

  constructor(
    private readonly scope: ConfigForm<WelcomeSection>,
    private readonly previousDesktop?: ConfigForm<WelcomeSection>,
    private readonly installation?: string,
  ) {
    this.release = previousDesktop ? process.env.DSH_CLIENT_FORK_VERSION : undefined
  }

  private get marker(): string {
    if (!this.release) return WELCOME_NOTICE_VERSION
    return 'dshu/' + this.release + (this.installation ? '/' + this.installation : '')
  }

  /** Record a visible upgrade once, even when the window reloads before the last frame. */
  startUpgrade(): void {
    if (this.playing || !this.store.getSnapshot().upgrade) return
    this.playing = true
    void this.acknowledge()
  }

  /** Release the visible film without writing user preferences a second time. */
  finishUpgrade(): void {
    if (!this.playing) return
    this.playing = false
    this.store.update((state) => { delete state.upgrade })
  }

  /**
   * Begin following the bound scope (idempotent) and publish its current answer.
   * @returns settlement after the current answer is published.
   */
  load(): Promise<void> {
    if (!this.following) {
      const refresh = () => { this.derive() }
      const unsubscribe = this.scope.subscribe(refresh)
      const stopPrevious = this.previousDesktop?.subscribe(refresh)
      this.following = () => { unsubscribe(); stopPrevious?.() }
    }
    this.derive()
    return Promise.resolve()
  }

  /**
   * Persist this copy version through the scope. Success is judged against the
   * state the write left behind, so a refused or failed write reports false
   * after its recovery read settles.
   * @returns true when the Host holds the acknowledgement.
   */
  async acknowledge(): Promise<boolean> {
    this.saving = true
    this.store.update((state) => { state.status = 'saving'; state.error = null })
    try {
      await this.scope.set(WELCOME_NOTICE_ACK_FIELD, this.marker)
    } finally {
      this.saving = false
    }
    this.derive()
    const { acknowledged } = this.store.getSnapshot()
    if (!acknowledged) {
      this.store.update((state) => {
        state.status = 'error'
        state.error = 'the acknowledgement did not persist'
      })
    }
    return acknowledged
  }

  /** Stop following the scope. */
  dispose(): void {
    this.following?.()
    this.following = undefined
  }

  private derive(): void {
    if (this.saving) return
    const scope = this.scope.getSnapshot()
    switch (scope.status) {
      case 'loading':
        this.store.update((state) => { state.status = 'loading'; state.error = null })
        return
      case 'unavailable':
        this.store.update((state) => {
          state.status = 'error'
          state.acknowledged = false
          state.error = 'welcome acknowledgement settings are unavailable'
        })
        return
      case 'ready': {
        const version = scope.value?.[WELCOME_NOTICE_ACK_FIELD]
        const previous = version === undefined ? this.previousDesktop?.getSnapshot() : undefined
        if (previous?.status === 'loading') {
          this.store.update((state) => { state.status = 'loading'; state.error = null })
          return
        }
        const legacy = previous?.status === 'ready' && previous.value?.step === 'done'
        const acknowledged = version === this.marker || (!this.release && legacy)
        const sameInstallation = !this.installation || (typeof version === 'string' && version.endsWith('/' + this.installation))
        const returning = sameInstallation && (legacy || (typeof version === 'string' && version.length > 0))
        const upgrade = this.playing || (this.release && returning && !acknowledged)
        this.store.update((state) => {
          state.status = 'ready'
          state.acknowledged = acknowledged
          if (upgrade) state.upgrade = true
          else delete state.upgrade
          state.error = null
        })
        return
      }
      /* v8 ignore next -- every current settings scope status is handled above */
      default: return assertNever(scope.status)
    }
  }
}
