/** Index-window arithmetic shared by the two-handle balance range. @module */

/** Inclusive sample-index window; `end` is at least `start`. */
export interface RangeWindow {
  /** First visible sample index. */
  readonly start: number
  /** Last visible sample index. */
  readonly end: number
}

/**
 * Shift a window by an index delta while keeping its width and the sample bounds.
 * @param window - current inclusive window.
 * @param lastIndex - last selectable sample index.
 * @param delta - requested start-index movement before clamping.
 * @returns the shifted window.
 */
export function shiftRangeWindow(window: RangeWindow, lastIndex: number, delta: number): RangeWindow {
  const width = Math.max(0, window.end - window.start)
  const maxStart = Math.max(0, lastIndex - width)
  const start = Math.min(Math.max(0, window.start + Math.round(delta)), maxStart)
  return { start, end: start + width }
}
