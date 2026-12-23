/** Shared inert ownership for overlapping application overlays across independently bundled plugins. */

const OVERLAY_INERT_KEY = Symbol.for('deepseek-harness.overlayInert')

interface OverlayInertState {
  count: number
  previous: boolean
}

type OverlayInertRegistry = WeakMap<HTMLElement, OverlayInertState>

function overlayInertOwners(): OverlayInertRegistry {
  const host = globalThis as { [OVERLAY_INERT_KEY]?: OverlayInertRegistry }
  let owners = host[OVERLAY_INERT_KEY]
  if (owners === undefined) {
    owners = new WeakMap<HTMLElement, OverlayInertState>()
    host[OVERLAY_INERT_KEY] = owners
  }
  return owners
}

/**
 * Disable background interaction until every active overlay releases the element.
 * @param element - background element covered by an overlay.
 * @returns an idempotent release restoring the original inert state after the last owner.
 */
export function acquireOverlayInert(element: HTMLElement): () => void {
  const owners = overlayInertOwners()
  const state = owners.get(element) ?? { count: 0, previous: element.inert }
  state.count++
  owners.set(element, state)
  element.inert = true
  let released = false
  return () => {
    if (released) return
    released = true
    if (--state.count === 0) {
      element.inert = state.previous
      owners.delete(element)
    }
  }
}
