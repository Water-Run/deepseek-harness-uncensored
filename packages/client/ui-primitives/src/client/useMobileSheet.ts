/** Reactive mobile-sheet viewport matching and touch swipe-down dismissal. */
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import type { RefObject, TouchEvent as ReactTouchEvent } from 'react'

/** Phone portrait and narrow touch panes (tablets stay above 600px in both orientations). */
export const MOBILE_PHONE_QUERY = '(pointer: coarse) and (max-width: 600px)'

/**
 * Viewports where portaled pickers present as bottom sheets: narrow touch phones
 * and short landscape phones. Wide tablets (> 600px wide and > 480px tall) and
 * fine-pointer desktop screens retain anchored popovers, updating live on resize
 * or orientation change.
 */
export const MOBILE_SHEET_QUERY = '(pointer: coarse) and (max-width: 600px), (pointer: coarse) and (max-height: 480px)'

/**
 * Viewports where full-page feature dialogs (About, Settings, Costs, editors, guides)
 * expand edge-to-edge because desktop floating modals with outer margins cannot fit
 * comfortably: narrow viewports (at most 600px), plus touch-capable screens (including
 * tablets with an attached keyboard or trackpad) at most 960px wide or 820px tall.
 */
export const FULLPAGE_MODAL_QUERY =
  '(max-width: 600px), (any-pointer: coarse) and (max-width: 960px), (any-pointer: coarse) and (max-height: 820px)'

const DISMISS_DISTANCE_PX = 72
const DISMISS_FLICK_DISTANCE_PX = 24
const DISMISS_VELOCITY_PX_PER_MS = 0.45

/**
 * Subscribe to a CSS media query and re-render whenever the answer changes.
 * Returns `false` when disabled or when `window.matchMedia` is unavailable (SSR or minimal test DOM).
 * @param query - CSS media query string.
 * @param enabled - when false, skips registering a MediaQueryList listener and returns false.
 * @returns whether the query currently matches.
 */
export function useMediaMatch(query: string, enabled = true): boolean {
  const subscribe = useCallback((listener: () => void) => {
    if (!enabled || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
    const list = window.matchMedia(query)
    if (typeof list.addEventListener === 'function') {
      list.addEventListener('change', listener)
      return () => { list.removeEventListener('change', listener) }
    }
    return () => {}
  }, [query, enabled])
  const getSnapshot = useCallback((): boolean => {
    if (!enabled || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia(query).matches
  }, [query, enabled])
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}

function isDesktopShell(): boolean {
  return typeof document !== 'undefined' && (
    document.documentElement.hasAttribute('data-windows-titlebar')
    || document.documentElement.hasAttribute('data-platform')
  )
}

/**
 * Whether portaled menus and pickers should present as mobile bottom sheets.
 * Reacts live to device rotation and split-screen resize. Guards against
 * primary fine-pointer environments, native desktop shells, and catch-all
 * `matchMedia` stubs that answer true for every query.
 * @param enabled - when false, skips media-query subscription and returns false.
 * @returns true on narrow or short-landscape touch screens; false on tablets and desktop.
 */
export function useMobileSheet(enabled = true): boolean {
  const sheetViewport = useMediaMatch(MOBILE_SHEET_QUERY, enabled)
  const finePointer = useMediaMatch('(pointer: fine)', enabled)
  return !isDesktopShell() && sheetViewport && !finePointer
}

/**
 * Whether the active surface is a touch-primary mobile or tablet viewport
 * outside a native desktop shell. Used for touch-only composer shortcuts so
 * desktop windows and mouse-driven browsers stay free of extra action rows.
 * @param enabled - when false, skips media-query subscription and returns false.
 * @returns true on touch-primary non-desktop viewports; false on desktop.
 */
export function useTouchMobile(enabled = true): boolean {
  const coarsePointer = useMediaMatch('(pointer: coarse)', enabled)
  const finePointer = useMediaMatch('(pointer: fine)', enabled)
  return !isDesktopShell() && coarsePointer && !finePointer
}

/**
 * Whether the viewport width is phone/split-screen narrow (at most 600 CSS px).
 * Reacts live to device rotation and window resizing. Guards against catch-all
 * `matchMedia` test stubs by verifying the complementary `(min-width: 601px)` query is false.
 * @returns true when viewport width is at most 600px; false on tablets and desktop.
 */
export function useNarrowViewport(): boolean {
  const narrow = useMediaMatch('(max-width: 600px)')
  const wide = useMediaMatch('(min-width: 601px)')
  return narrow && !wide
}

/**
 * Whether full-screen mobile navigation (edge-to-edge pages with a top-left back control)
 * applies: phone portrait (<= 600px) and short-landscape touch screens (<= 480px height),
 * excluding desktop native window shells and tablets (> 600px wide and > 480px tall).
 * @returns true when mobile full-screen sub-page navigation is active.
 */
export function useMobileFullscreen(): boolean {
  const narrow = useNarrowViewport()
  const sheet = useMobileSheet()
  return !isDesktopShell() && (narrow || sheet)
}

/**
 * Whether full-page feature dialogs should fill the viewport edge-to-edge instead of
 * rendering inside a padded floating dialog box. Applies on phones, tablets whose viewport
 * cannot comfortably frame desktop modals (<= 960px wide or <= 820px tall with touch input),
 * and narrow browser panes; excludes desktop native window shells and large monitors.
 * @returns true when full-page modal presentation applies.
 */
export function useFullPageModal(): boolean {
  const narrow = useNarrowViewport()
  const fullPage = useMediaMatch(FULLPAGE_MODAL_QUERY)
  const largeViewport = useMediaMatch('(min-width: 961px) and (min-height: 821px)')
  return !isDesktopShell() && (narrow || (fullPage && !largeViewport))
}

/** Touch gesture handlers bound to a bottom sheet's drag chrome. */
export interface SheetSwipeHandlers {
  readonly onTouchStart: (event: ReactTouchEvent<HTMLElement>) => void
  readonly onTouchMove: (event: ReactTouchEvent<HTMLElement>) => void
  readonly onTouchEnd: () => void
  readonly onTouchCancel: () => void
}

/**
 * Whether any element between the touch target and the sheet root is scrolled away from the top.
 * When true, vertical downward swipes belong to inner scrolling rather than sheet dismissal.
 */
function hasScrolledContainer(target: EventTarget | null, boundary: HTMLElement | null): boolean {
  let node = target instanceof Element ? target : null
  while (node !== null && node !== boundary) {
    if (node.scrollTop > 0) return true
    node = node.parentElement
  }
  return boundary !== null && boundary.scrollTop > 0
}

/** Whether a touch target owns its own pointer/input drag gesture. */
function isSheetDragExcluded(target: EventTarget | null): boolean {
  return target instanceof Element
    && target.closest('input, textarea, select, [contenteditable="true"], [data-no-sheet-drag]') !== null
}

/**
 * Provide smooth downward touch drag-to-dismiss on a bottom sheet.
 * May be bound to either dedicated drag chrome (`[data-sheet-drag]`) or the
 * sheet container itself: handle/header touches always drag, while body touches
 * drag only when inner scroll regions sit at the top (`scrollTop === 0`).
 * Translates the sheet element directly during tracking and springs back when
 * released short of the dismiss threshold.
 * @param options - sheet gesture configuration (`enabled`, `onClose`, `sheetRef`).
 * @returns touch handlers to spread onto the sheet root or drag chrome.
 */
export function useSheetSwipeDismiss(options: {
  enabled: boolean
  onClose: () => void
  sheetRef: RefObject<HTMLElement | null>
}): SheetSwipeHandlers {
  const { enabled, onClose, sheetRef } = options
  const drag = useRef<{
    startX: number
    startY: number
    startTime: number
    deltaY: number
    active: boolean
    onHandle: boolean
  } | null>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const element = sheetRef.current
    if (enabled) {
      element?.style.removeProperty('--dsh-sheet-exit-y')
      return
    }
    drag.current = null
    if (element !== null) {
      element.style.removeProperty('transform')
      element.style.removeProperty('transition')
    }
  }, [enabled, sheetRef])

  const onTouchStart = useCallback((event: ReactTouchEvent<HTMLElement>): void => {
    if (!enabled || event.touches.length !== 1) return
    const touch = event.touches[0]
    if (touch === undefined) return
    const onHandle = event.target instanceof Element && event.target.closest('[data-sheet-drag]') !== null
    if (!onHandle && (isSheetDragExcluded(event.target) || hasScrolledContainer(event.target, sheetRef.current))) {
      drag.current = null
      return
    }
    drag.current = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      deltaY: 0,
      active: false,
      onHandle,
    }
  }, [enabled, sheetRef])

  const onTouchMove = useCallback((event: ReactTouchEvent<HTMLElement>): void => {
    const current = drag.current
    if (!enabled || current === null || event.touches.length !== 1) return
    const touch = event.touches[0]
    if (touch === undefined) return
    const dy = touch.clientY - current.startY
    const dx = Math.abs(touch.clientX - current.startX)
    if (!current.active) {
      if (!current.onHandle && hasScrolledContainer(event.target, sheetRef.current)) {
        drag.current = null
        return
      }
      if (dy <= 6 || dy < dx) return
      current.active = true
    }
    const clamped = Math.max(0, dy)
    current.deltaY = clamped
    const element = sheetRef.current
    if (element !== null) {
      element.style.transition = 'none'
      element.style.transform = `translateY(${String(clamped)}px)`
    }
  }, [enabled, sheetRef])

  const finish = useCallback((cancelled: boolean): void => {
    const current = drag.current
    if (current === null) return
    const { active, deltaY, startTime } = current
    drag.current = null
    if (!active) return
    const element = sheetRef.current
    const elapsed = Math.max(1, Date.now() - startTime)
    const velocity = deltaY / elapsed
    const shouldDismiss = !cancelled && (
      deltaY >= DISMISS_DISTANCE_PX
      || (deltaY >= DISMISS_FLICK_DISTANCE_PX && velocity >= DISMISS_VELOCITY_PX_PER_MS)
    )
    if (shouldDismiss) {
      if (element !== null) {
        element.style.setProperty('--dsh-sheet-exit-y', `${String(deltaY)}px`)
        element.style.removeProperty('transition')
        element.style.removeProperty('transform')
      }
      closeRef.current()
      return
    }
    if (element !== null) {
      element.style.transition = 'transform var(--dsh-duration-medium1, 250ms) var(--dsh-ease-emphasized-decelerate, cubic-bezier(0.05, 0.7, 0.1, 1))'
      element.style.transform = 'translateY(0px)'
      window.setTimeout(() => {
        if (drag.current === null && sheetRef.current === element) {
          element.style.removeProperty('transition')
          element.style.removeProperty('transform')
        }
      }, 270)
    }
  }, [sheetRef])

  const onTouchEnd = useCallback((): void => { finish(false) }, [finish])
  const onTouchCancel = useCallback((): void => { finish(true) }, [finish])

  return { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel }
}
