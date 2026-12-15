/** Single-page DSHU introduction shared by Web and Desktop. */

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { FishLogo } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { WelcomeNoticeState, WelcomeNoticeStore } from './welcome-store.ts'
import type { en } from './locales.ts'
import { OnboardingModal } from './OnboardingModal.tsx'
import { playInk } from './ink-flow.ts'
import css from './WelcomeNotice.module.css'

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
  const canvas = useRef<HTMLCanvasElement>(null)
  const tile = useRef<HTMLDivElement>(null)
  const mark = t('welcomeMark')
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

  const visible = state.status !== 'idle' && state.status !== 'loading' && !state.acknowledged
  useLayoutEffect(() => {
    if (visible && canvas.current && tile.current) return playInk(canvas.current, tile.current)
  }, [visible])

  if (!visible) return null

  const acknowledge = async (): Promise<void> => {
    if (state.error !== null || await controller.acknowledge()) finish()
  }

  return (
    <OnboardingModal title={t('welcomeTitle')} focusTitle sceneClass={css.scene}>
      <div className={css.stage}>
        <div className={css.identity}>
          <div ref={tile} className={css.emblem} aria-hidden="true"><FishLogo /></div>
          <div className={css.mark} aria-hidden="true">{mark.slice(0, -1)}<span>{mark.slice(-1)}</span></div>
          <p className={css.motto}>{t('welcomeBody')}</p>
        </div>
        <canvas ref={canvas} className={css.stream} aria-hidden="true" />
        <button className={css.enter} type="button" disabled={state.status === 'saving'} onClick={() => { void acknowledge() }}>
          {t('welcomeContinue')}
        </button>
        {state.error === null ? null : <p className={css.error} role="alert">{t('welcomeError')}</p>}
      </div>
    </OnboardingModal>
  )
}
