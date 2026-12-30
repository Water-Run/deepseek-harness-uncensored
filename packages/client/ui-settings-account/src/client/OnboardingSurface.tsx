/** Body-level introduction with shared background interaction ownership. */
import { IconLoadingOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { acquireOverlayInert } from './overlay-inert.ts'
import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import css from './OnboardingSurface.module.css'

/**
 * Centered full-stage loading indicator used while desktop onboarding reads initial settings.
 * @param props.label - Localized loading status text.
 * @returns Centered spinner and status copy inside the onboarding stage.
 */
export function OnboardingLoading({ label }: { label: string }) {
  return (
    <div className={css.loading} role="status">
      <IconLoadingOutlineRegular size={20} className={css.loadingSpinner} />
      <span>{label}</span>
    </div>
  )
}

/**
 * Render an onboarding stage, which its owner places in the application
 * document's body portal, and keep the application root inert while mounted. Completion reveals the root beneath a fading stage;
 * native titlebar controls, dialogs, and account pages remain above the stage.
 * @param props.children - the step's page content, centered on the stage.
 * @param props.exiting - reveal the application while the owner retains the stage for its 180ms exit.
 * @returns the overlay tree.
 */
export function OnboardingSurface({ children, exiting = false }: { children: ReactNode; exiting?: boolean }) {
  const rootState = useRef<{ element: HTMLElement; opacity: string } | null>(null)
  useLayoutEffect(() => {
    const appRoot = document.getElementById('root')
    if (appRoot === null) return
    const releaseInert = acquireOverlayInert(appRoot)
    const previousOpacity = appRoot.style.opacity
    rootState.current = { element: appRoot, opacity: previousOpacity }
    appRoot.style.opacity = '0'
    return () => {
      releaseInert()
      appRoot.style.opacity = previousOpacity
      rootState.current = null
    }
  }, [])
  useLayoutEffect(() => {
    const root = rootState.current
    if (root !== null) root.element.style.opacity = exiting ? root.opacity : '0'
  }, [exiting])

  return (
    <div className={css.onboardingOverlay} data-exiting={exiting || undefined} role="presentation">
      <div className={css.dragBand} data-window-drag aria-hidden="true" />
      <div className={css.onboardingStage} data-window-drag-controls>{children}</div>
    </div>
  )
}
