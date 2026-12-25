/** SVG arc geometry and heat-cell fill helpers for cost panel charts. @module */

/** Side length of the square SVG view box shared by ring and pie charts. */
export const ARC_VIEWBOX_SIZE = 120

/** Inner radius of a multi-segment ring chart in view-box units. */
export const RING_INNER_RADIUS = 34

const CENTER = ARC_VIEWBOX_SIZE / 2
const OUTER = 56
const TAU = Math.PI * 2

function polar(radius: number, turn: number): string {
  const angle = turn * TAU - TAU / 4
  return `${String(CENTER + radius * Math.cos(angle))} ${String(CENTER + radius * Math.sin(angle))}`
}

function wedge(from: number, to: number, inner: number): string {
  const arc = (radius: number, sweep: 0 | 1): string => `A${String(radius)} ${String(radius)} 0 0 ${String(sweep)} `
  const body = `M${polar(OUTER, from)}${arc(OUTER, 1)}${polar(OUTER, to)}`
  const back = inner === 0 ? `L${polar(0, to)}` : `L${polar(inner, to)}${arc(inner, 0)}${polar(inner, from)}`
  return `${body}${back}Z`
}

/**
 * Build an SVG path for one ring or pie segment, split into wedges of at most half a turn so full circles render.
 * @param from - Start of the segment as a clockwise fraction of one turn from twelve o'clock.
 * @param to - End of the segment as a clockwise fraction of one turn from twelve o'clock.
 * @param inner - Inner radius in view-box units; zero draws a pie wedge closed at the center.
 * @returns Closed SVG path data for the segment.
 */
export function segmentPath(from: number, to: number, inner: number): string {
  const wedges = Math.max(1, Math.ceil((to - from) / 0.5 - 1e-9))
  const step = (to - from) / wedges
  let path = ''
  for (let index = 0; index < wedges; index++) path += wedge(from + index * step, from + (index + 1) * step, inner)
  return path
}

/**
 * Compute a CSS color-mix fill between the card surface and the primary cost series color.
 * @param ratio - Cell value divided by the maximum cell value in the grid, clamped to `[0, 1]`.
 * @returns CSS `color-mix(...)` background value.
 */
export function heatCellTint(ratio: number): string {
  const share = Math.min(1, Math.max(0, ratio)) * 100
  return `color-mix(in srgb, var(--cost-0) ${String(Math.round(share))}%, var(--dsw-alias-bg-layer-2))`
}
