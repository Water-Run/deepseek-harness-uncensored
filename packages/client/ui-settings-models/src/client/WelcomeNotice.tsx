/** Single-page DSHU introduction shared by Web and Desktop. */

import { useCallback, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { WelcomeNoticeState, WelcomeNoticeStore } from './welcome-store.ts'
import type { en } from './locales.ts'
import { OnboardingModal } from './OnboardingModal.tsx'
import css from './WelcomeNotice.module.css'

/** Contours of two opposing ink fronts, drawn from the outside of the viewport. */
function InkWaves() {
  return <svg className={css.waves} viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    {Array.from({ length: 52 }, (_, index) => {
      const depth = index / 51
      const bend = depth * depth
      return <path key={index}
        d={`M -50 ${517 + bend * 284} C 205 ${116 + depth * 380} 375 ${383 + bend * 144} 582 ${433 + depth * 28}
          S 924 ${460 + depth * 79} 1138 ${430 + bend * 112}
          S 1410 ${204 - depth * 176} 1650 ${403 - bend * 240}`}
        opacity={0.52 - depth * 0.46} />
    })}
  </svg>
}

/** Registration-side dependencies of {@link WelcomeNotice}. */
export interface WelcomeNoticeInjected {
  hooks: {
    /** Durable acknowledgement state. */
    welcome: SnapshotStore<WelcomeNoticeState>
  }
  /** Welcome acknowledgement controller. */
  controller: WelcomeNoticeStore
  /** Onboarding copy. */
  t: (key: keyof typeof en) => string
}

/** Coordinator owner props plus this step's injected face. */
export type WelcomeNoticeProps =
  PropsRuntime<'settings.onboarding'> & InjectFace<WelcomeNoticeInjected>

/**
 * Render the current notice until its exact copy version is acknowledged.
 * @param props - settings-shell owner state and welcome dependencies.
 * @returns the welcome modal or null while the step decides not to show.
 */
export function WelcomeNotice(props: WelcomeNoticeProps): ReactNode {
  const { complete, controller, useWelcome, t } = props
  const state = useWelcome(snapshot => snapshot)
  const finished = useRef(false)
  const finish = useCallback((): void => {
    if (finished.current) return
    finished.current = true
    complete()
  }, [complete])

  useEffect(() => {
    if (state.status === 'idle') void controller.load()
  }, [controller, state.status])

  useEffect(() => {
    if (state.acknowledged) finish()
  }, [finish, state.acknowledged])

  if (state.status === 'idle' || state.status === 'loading' || state.acknowledged) return null

  const acknowledge = async (): Promise<void> => {
    if (state.error !== null || await controller.acknowledge()) finish()
  }

  return (
    <OnboardingModal title={t('welcomeTitle')} focusTitle sceneClass={css.scene}>
      <div className={css.ink} aria-hidden="true"><InkWaves /></div>
      <div className={css.stage}>
        <div className={css.identity}>
          <div className={css.emblem} aria-hidden="true" />
          <div className={css.mark} aria-hidden="true">{t('welcomeMark')}</div>
          <div className={css.name} aria-hidden="true">{t('welcomeTitle')}</div>
          <p className={css.motto}>{t('welcomeBody')}</p>
        </div>
        <button className={css.enter} type="button" disabled={state.status === 'saving'} onClick={() => { void acknowledge() }}>
          {t('welcomeContinue')}
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
            <path d="M4 12h15m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {state.error === null ? null : <p className={css.error} role="alert">{t('welcomeError')}</p>}
      </div>
    </OnboardingModal>
  )
}
