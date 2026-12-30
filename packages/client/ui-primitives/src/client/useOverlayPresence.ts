/** Briefly retains dismissed overlay paint after its interaction and focus ownership ends. */
import { useEffect, useState } from 'react'

/** Material Design 3 exit durations (ms) shared by overlay hooks and stylesheets. */
export const OVERLAY_EXIT_MS = Object.freeze({
  tooltip: 100,
  hoverCard: 120,
  menu: 150,
  dialog: 150,
  sheet: 200,
  fullscreen: 200,
})

/**
 * Keep an overlay mounted for its exit transition; reopening cancels pending removal.
 * @param open - Whether the overlay owns input and focus.
 * @param exitMs - Exit animation duration in milliseconds (defaults to Material 3 short3: 150ms).
 * @returns Whether its visual tree is still present. Closed trees must be inert and aria-hidden.
 */
export function useOverlayPresence(open: boolean, exitMs: number = OVERLAY_EXIT_MS.dialog): boolean {
  const [retained, setRetained] = useState(open)
  useEffect(() => {
    if (open) { setRetained(true); return }
    if (!retained) return
    if (typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setRetained(false); return }
    const timer = window.setTimeout(() => { setRetained(false) }, exitMs)
    return () => { window.clearTimeout(timer) }
  }, [open, retained, exitMs])
  return open || retained
}
