/** Single-page DSHU introduction shared by Web and Desktop. */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { FISH_LOGO_PATH } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { WelcomeNoticeState, WelcomeNoticeStore } from './welcome-store.ts'
import { onboardingReadiness, type ModelsSettingsState } from './store.ts'
import type { en } from './locales.ts'
import { OnboardingModal } from './OnboardingModal.tsx'
import { playInk } from './ink-flow.ts'
import css from './WelcomeNotice.module.css'

/** The desktop icon at its native tile bounds, without the transparent launcher margin. */
function Emblem() {
  const tile = useId()
  return (
    <svg viewBox="31 31 962 962" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={tile} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1c202b" />
          <stop offset="1" stopColor="#080a0f" />
        </linearGradient>
      </defs>
      <rect x="32" y="32" width="960" height="960" rx="224" fill={`url(#${tile})`} stroke="#303644" strokeWidth="2" />
      <path d={FISH_LOGO_PATH} transform="translate(157 261) scale(32.5)" fill="#fff" />
    </svg>
  )
}

/** Fixed outlines avoid a delayed font swap or a different advance when the U develops. */
function Wordmark({ label }: { label: string }) {
  const metal = useId()
  const fill = `url(#${metal})`
  const last = 'M253 3h14v42c0 16 7 23 21 23s21-7 21-23V3h14v43c0 23-12 35-35 35s-35-12-35-35Z'
  return (
    <svg className={css.mark} viewBox="0 0 326 84" aria-hidden="true" aria-label={label} focusable="false">
      <defs>
        <linearGradient id={metal} x1="0" y1="0" x2=".13" y2="1">
          <stop stopColor="var(--brushed-top)" />
          <stop offset=".44" stopColor="var(--brushed-mid)" />
          <stop offset=".62" stopColor="var(--brushed-light)" />
          <stop offset="1" stopColor="var(--brushed-bottom)" />
        </linearGradient>
      </defs>
      <g fill={fill} fillRule="evenodd">
        <path d="M3 3h30C58 3 74 18 74 41.5S58 80 33 80H3Zm14 12.5v52h15.5C50 67.5 60 58 60 41.5S50 15.5 32.5 15.5Z" />
        <path d="M148 12.5 140 23c-7-6-14-9-23-9-9.5 0-15 3.5-15 9.5 0 6.4 6.8 8.7 19.2 11.4C140 39 150 44.2 150 58c0 14.8-12.1 23.4-30.6 23.4C106 81.4 94.4 77 85 68l8.5-10.2c8.1 7.5 16.3 11.2 26.8 11.2 10.1 0 15.7-3.9 15.7-10.2 0-6.2-5.7-8.5-18.8-11.5C99 43.1 88 38.7 88 24.2 88 10.4 99.4 1.6 117 1.6c12.5 0 22.6 3.7 31 10.9Z" />
        <path d="M165 3h14v31h42V3h14v77h-14V47h-42v33h-14Z" />
        <path className={css.echo} d={last} />
        <path className={css.letter} d={last} />
      </g>
    </svg>
  )
}

/** Registration-side dependencies of {@link WelcomeNotice}. */
export interface WelcomeNoticeInjected {
  hooks: {
    /** Durable acknowledgement state. */
    welcome: SnapshotStore<WelcomeNoticeState>
    /** Same signed-in routes and credential checks as the Models page. */
    models: SnapshotStore<ModelsSettingsState>
    /** Account status can be available before model discovery finishes. */
    signedIn: SnapshotStore<boolean>
  }
  /** @returns Completion of the shared provider and credential check. */
  loadModels(): Promise<void>
  /** @returns Whether an account dialog is available to handle the request. */
  showLogin(): boolean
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
  const { complete, controller, useWelcome, useModels, loadModels, showLogin, openSection, t } = props
  const canvas = useRef<HTMLCanvasElement>(null)
  const tile = useRef<HTMLDivElement>(null)
  const mark = t('welcomeMark')
  const state = useWelcome(snapshot => snapshot)
  const version = process.env.DSH_CLIENT_FORK_VERSION?.trim()
  const signedIn = props.useSignedIn(value => value)
  const models = useModels(snapshot => snapshot)
  const readiness = onboardingReadiness(models)
  const loginRequested = useRef(false)
  const [checkFailed, setCheckFailed] = useState(false)
  const checking = !signedIn && readiness.kind === 'loading' && !checkFailed
  const signIn = !signedIn && readiness.kind === 'credential-missing'
  const finished = useRef(false)
  const [entry, setEntry] = useState<'waiting' | 'saving' | 'entering' | 'closed'>('waiting')
  const entering = entry === 'entering'
  const finish = useCallback((): void => {
    if (finished.current) return
    finished.current = true
    setEntry('closed')
    controller.finishUpgrade()
    complete()
    if (loginRequested.current && !showLogin()) openSection('models')
  }, [complete, controller, openSection, showLogin])

  useEffect(() => {
    if (state.status === 'idle') void controller.load()
  }, [controller, state.status])

  useEffect(() => {
    if (entry === 'waiting' && !state.upgrade && state.acknowledged) finish()
  }, [entry, finish, state.acknowledged, state.upgrade])

  const visible = entry !== 'closed' && (entry !== 'waiting' || state.upgrade === true
    || (state.status !== 'idle' && state.status !== 'loading' && !state.acknowledged))
  useEffect(() => {
    if (!visible || signedIn || models.status !== 'idle') return
    void loadModels().catch(() => { setCheckFailed(true) })
  }, [visible, signedIn, models.status, loadModels])

  useLayoutEffect(() => {
    if (visible && canvas.current && tile.current) return playInk(canvas.current, tile.current)
  }, [visible])

  useEffect(() => {
    if (!state.upgrade) return
    const open = () => {
      if (!document.hidden) controller.startUpgrade()
    }
    document.addEventListener('visibilitychange', open)
    open()
    return () => { document.removeEventListener('visibilitychange', open) }
  }, [controller, state.upgrade])

  useEffect(() => {
    if (!entering) return
    const timeout = window.setTimeout(finish, 360)
    return () => { window.clearTimeout(timeout) }
  }, [entering, finish])

  if (!visible) return null

  const acknowledge = async (): Promise<void> => {
    if (entry !== 'waiting' || checking) return
    loginRequested.current = signIn
    setEntry('saving')
    if (!state.upgrade && state.error === null && !await controller.acknowledge()) {
      loginRequested.current = false
      setEntry('waiting')
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)').matches) setEntry('entering')
    else finish()
  }

  return (
    <OnboardingModal title={t('welcomeTitle')} focusTitle sceneClass={css.scene}>
      <div className={css.stage} data-entering={entering || undefined}>
        <div className={css.identity}>
          <div ref={tile} className={css.emblem} aria-hidden="true"><Emblem /></div>
          <Wordmark label={mark} />
          <p className={css.motto}>{t('welcomeBody')}</p>
          {version && (
            <div className={css.version}>
              <span className={css.versionPlate}>
                <span className={css.versionDot} aria-hidden="true" />
                <span className={css.versionText}>{version}</span>
              </span>
            </div>
          )}
        </div>
        <canvas ref={canvas} className={css.stream} aria-hidden="true" />
        <button className={css.enter} type="button" aria-busy={checking}
          disabled={checking || entry !== 'waiting' || state.status === 'saving'} onClick={() => { void acknowledge() }}>
          {t(signIn ? 'welcomeLogin' : 'welcomeContinue')}
        </button>
        {state.error === null ? null : <p className={css.error} role="alert">{t('welcomeError')}</p>}
      </div>
    </OnboardingModal>
  )
}
