/** Long-press pointer and keyboard ordering of the three specialized mode cards, with GPU slot glides and spring settle. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type {
  CSSProperties, DragEvent as ReactDragEvent, KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject,
} from 'react'
import {
  isSpecialModeId, normalizeModeOrder, shiftSpecialMode, sortSpecialModes,
  type SpecialModeId,
} from '@deepseek-ai/dsh-agent-preset-registry/mode-order'

/** Hold duration before a touch press (or stationary mouse press) lifts a card into drag mode. */
export const LONG_PRESS_MS = 420
/** Pointer travel on mouse or pen that immediately lifts a card into drag mode. */
export const MOUSE_DRAG_PX = 6
/** Maximum touch drift allowed while waiting for a long press to lift, preserving page scroll. */
export const HOLD_CANCEL_PX = 10
/** Sibling slot-glide and landing settle timing. */
const GLIDE_MS = 280
const SETTLE_MS = 240
const GLIDE_EASING = 'cubic-bezier(0.22, 1.08, 0.36, 1)'
const LIFT_SCALE = 1.038
const FORBIDDEN_SCALE = 1.012
const PRESS_SCALE = 0.982
const MAX_TILT_DEG = 2.6
const HIT_GAP_PAD_PX = 6
/** Inner inset on forbidden slots so diagonal drags between adjacent cards do not clip Default's corner. */
const FORBIDDEN_INSET_PX = 10

/** Options for {@link useModeCardOrder}. */
export interface ModeCardOrderOptions<T extends { readonly id: string }> {
  /** Built-in group rows in the authoritative roster order. */
  rows: readonly T[]
  /** Persisted three-mode order from the settings form. */
  order: readonly string[] | undefined
  /** Whether reordering may write to settings. */
  enabled: boolean
  /** Persists one permutation of the three specialized ids; resolves to Host acceptance. */
  saveOrder: (order: SpecialModeId[]) => Promise<boolean>
}

interface SlotRect {
  left: number
  top: number
  width: number
  height: number
}

interface PendingPress {
  element: HTMLElement
  id: SpecialModeId
  pointerId: number
  isTouch: boolean
  startX: number
  startY: number
  grabX: number
  grabY: number
  pointerX: number
  pointerY: number
  timer: number
}

interface DragSession<T extends { readonly id: string }> {
  phase: 'dragging' | 'settling'
  pendingCommit: boolean
  element: HTMLElement
  id: SpecialModeId
  pointerId: number
  isTouch: boolean
  grabX: number
  grabY: number
  pointerX: number
  pointerY: number
  dx: number
  dy: number
  lastDx: number
  smoothVx: number
  scale: number
  tilt: number
  frozenRows: readonly T[]
  originSlot: SlotRect
  slots: readonly SlotRect[]
  initialSlots: ReadonlyMap<string, SlotRect>
  forbiddenSlots: readonly { id: string; rect: SlotRect }[]
  specialSlots: readonly SlotRect[]
  startOrder: SpecialModeId[]
  previewOrder: SpecialModeId[]
  forbiddenId: string | null
  rafId: number | null
  settleTimer: number | null
}

/** Position and styling of the recessed landing placeholder shown while dragging. */
export interface ModeCardDropSlot {
  /** Mode id whose hue tints the placeholder border. */
  id: SpecialModeId
  /** Whether the placeholder is hidden because the pointer hovers a forbidden slot. */
  hidden: boolean
  /** Inline geometry placing the slot at the target cell. */
  style: CSSProperties
}

/** View bindings for one rendered mode card. */
export interface ModeCardOrderBinding {
  /** Whether this card starts a long-press drag and accepts keyboard reordering. */
  reorderable: boolean
  /** Whether a long-press hold is currently charging on this card. */
  pressing: boolean
  /** Whether this card is lifted and following the pointer. */
  dragging: boolean
  /** Whether the lifted card is currently hovering a forbidden drop slot such as Default. */
  overForbidden: boolean
  /** Whether this card is gliding from its lifted position into its landing slot. */
  settling: boolean
  /** Whether this sibling card should animate GPU slot offsets during an active drag. */
  shifting: boolean
  /** Whether an active drag is hovering this non-sortable card as a forbidden target. */
  forbidden: boolean
  /** Live 1-based position across the four main cards during preview and idle states. */
  position: number | undefined
  /** Inline transform for sibling glides or drop settling. */
  style: CSSProperties | undefined
  /** Pointer-down handler attached to the card item. */
  onPointerDown: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined
  /** Keyboard handler attached to the card item for arrow-key reordering. */
  onKeyDown: ((event: ReactKeyboardEvent<HTMLElement>) => void) | undefined
}

/** Result of {@link useModeCardOrder}. */
export interface ModeCardOrderResult<T extends { readonly id: string }> {
  /** Ref attached to the built-in group's `<ul>` element. */
  listRef: RefObject<HTMLUListElement | null>
  /** Props handlers for the `<ul>` element. */
  listHandlers: {
    onClickCapture: (event: ReactMouseEvent<HTMLElement>) => void
    onContextMenuCapture: (event: ReactMouseEvent<HTMLElement>) => void
    onDragStart: (event: ReactDragEvent<HTMLElement>) => void
  }
  /** Rows in display order, paired with per-card interaction bindings. */
  items: readonly { row: T; order: ModeCardOrderBinding }[]
  /** Live specialized-mode order reflected across cards and configuration tabs. */
  liveSpecialOrder: readonly SpecialModeId[]
  /** Recessed target-slot placeholder shown beneath the lifted card. */
  dropSlot: ModeCardDropSlot | null
  /** Whether a settings write is in flight. */
  saving: boolean
  /** Whether the last settings write failed. */
  failed: boolean
}

function sameIds<T extends { readonly id: string }>(left: readonly T[], right: readonly T[]): boolean {
  return left.map(row => row.id).join('\u0000') === right.map(row => row.id).join('\u0000')
}

function sameSpecialOrder(left: readonly SpecialModeId[], right: readonly SpecialModeId[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index])
}

function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function isReorderOrigin(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true
  const button = target.closest('button')
  return button === null || button.hasAttribute('data-mode-card-body')
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function pointInSlot(x: number, y: number, slot: SlotRect, pad: number): boolean {
  return x >= slot.left - pad && x <= slot.left + slot.width + pad
    && y >= slot.top - pad && y <= slot.top + slot.height + pad
}

function moveSpecialToIndex(order: readonly SpecialModeId[], id: SpecialModeId, targetIndex: number): SpecialModeId[] {
  const rest = order.filter(item => item !== id)
  const clamped = clamp(targetIndex, 0, rest.length)
  rest.splice(clamped, 0, id)
  return rest
}

function computeTargetSlots(
  frozenRows: readonly { readonly id: string }[],
  slots: readonly SlotRect[],
  specialOrder: readonly SpecialModeId[],
): Map<string, SlotRect> {
  const ordered = sortSpecialModes(frozenRows, specialOrder)
  const map = new Map<string, SlotRect>()
  for (const [index, row] of ordered.entries()) {
    const slot = slots[index]
    /* v8 ignore next -- slots are measured 1-to-1 with frozenRows when dragging starts. */
    if (slot !== undefined) map.set(row.id, slot)
  }
  return map
}

function formatDragTransform(dx: number, dy: number, scale: number, tilt: number): string {
  const rx = Math.round(dx * 100) / 100
  const ry = Math.round(dy * 100) / 100
  const rs = Math.round(scale * 10000) / 10000
  const rt = Math.round(tilt * 100) / 100
  return `translate3d(${String(rx)}px, ${String(ry)}px, 0) scale(${String(rs)}) rotate(${String(rt)}deg)`
}

function measureUnscaledSlot(card: HTMLElement, list: HTMLElement, listRect: DOMRect): SlotRect {
  if (card.offsetParent === list && card.offsetWidth > 0 && card.offsetHeight > 0) {
    return {
      left: card.offsetLeft,
      top: card.offsetTop,
      width: card.offsetWidth,
      height: card.offsetHeight,
    }
  }
  const rect = card.getBoundingClientRect()
  return {
    left: rect.left - listRect.left,
    top: rect.top - listRect.top,
    width: rect.width,
    height: rect.height,
  }
}

/**
 * Drives long-press pointer and keyboard reordering of specialized mode cards.
 * During a pointer drag the DOM order stays frozen while sibling cards glide via
 * GPU transforms between pre-captured grid slots, avoiding layout thrash and
 * mid-animation hit-test jitter. Hovering a non-sortable card such as `standard`
 * marks it forbidden and reverts the preview; releasing smoothly settles into
 * the landing slot before committing.
 * @param options - Built-in group rows, persisted order, write gate, and settings writer.
 * @returns Display rows, per-card bindings, drop placeholder, list ref/handlers, and save state.
 */
export function useModeCardOrder<T extends { readonly id: string }>(
  options: ModeCardOrderOptions<T>,
): ModeCardOrderResult<T> {
  const { rows, order, enabled, saveOrder } = options
  const normalizedOrder = normalizeModeOrder(order)
  const [pressingId, setPressingId] = useState<SpecialModeId | null>(null)
  const [dragTick, setDragTick] = useState(0)
  const [settledOrder, setSettledOrder] = useState<SpecialModeId[] | null>(null)
  const [saving, setSavingState] = useState(false)
  const [failed, setFailed] = useState(false)

  const listRef = useRef<HTMLUListElement | null>(null)
  const mountedRef = useRef(true)
  const pendingRef = useRef<PendingPress | null>(null)
  const sessionRef = useRef<DragSession<T> | null>(null)
  const suppressClickRef = useRef(false)
  const suppressClickTimerRef = useRef<number | null>(null)
  const savingRef = useRef(false)
  const enabledRef = useRef(enabled)
  const prevOrderRef = useRef<SpecialModeId[]>(normalizedOrder)
  const orderRef = useRef(order)
  const basisRef = useRef<SpecialModeId[] | null>(null)
  const queuedOrderRef = useRef<SpecialModeId[] | null>(null)
  const rowsRef = useRef(rows)
  const saveOrderRef = useRef(saveOrder)
  const prevRectsRef = useRef(new Map<HTMLElement, { x: number; y: number }>())
  const animationsRef = useRef(new Map<HTMLElement, Animation>())
  const focusCardRef = useRef<string | null>(null)
  const skipNextFlipRef = useRef(false)
  const staleTransformRef = useRef<HTMLElement | null>(null)

  const bumpDragView = (): void => { setDragTick(value => value + 1) }

  const clearSuppressClick = (): void => {
    if (suppressClickTimerRef.current !== null) {
      window.clearTimeout(suppressClickTimerRef.current)
      suppressClickTimerRef.current = null
    }
    suppressClickRef.current = false
  }

  useEffect(() => {
    enabledRef.current = enabled
    orderRef.current = order
    rowsRef.current = rows
    saveOrderRef.current = saveOrder
    const orderChangedExternally = !sameSpecialOrder(prevOrderRef.current, normalizedOrder)
    prevOrderRef.current = normalizedOrder
    if (!savingRef.current) {
      if (orderChangedExternally) {
        basisRef.current = null
        if (settledOrder !== null) setSettledOrder(null)
      } else if (
        sessionRef.current === null
        && settledOrder !== null
        && sameIds(rows, sortSpecialModes(rows, settledOrder))
      ) {
        basisRef.current = null
        setSettledOrder(null)
      }
    }
  })

  const clearPending = (): void => {
    const pending = pendingRef.current
    if (pending === null) return
    window.clearTimeout(pending.timer)
    pendingRef.current = null
    setPressingId(null)
  }

  const commitOrder = (next: SpecialModeId[]): boolean => {
    const current = basisRef.current ?? normalizeModeOrder(orderRef.current)
    if (sameSpecialOrder(current, next)) return false
    basisRef.current = next
    queuedOrderRef.current = next
    setSettledOrder(next)
    if (savingRef.current) return true
    savingRef.current = true
    setSavingState(true)
    void (async () => {
      let lastAccepted = true
      while (mountedRef.current && queuedOrderRef.current !== null) {
        const batch = queuedOrderRef.current
        queuedOrderRef.current = null
        setFailed(false)
        try { lastAccepted = await saveOrderRef.current(batch) }
        catch (_error) { lastAccepted = false }
      }
      savingRef.current = false
      if (!mountedRef.current) return
      setSavingState(false)
      if (!lastAccepted) {
        setFailed(true)
        basisRef.current = null
        setSettledOrder(null)
      }
    })()
    return true
  }
  const commitRef = useRef(commitOrder)
  useEffect(() => { commitRef.current = commitOrder })

  const finalizeSession = (session: DragSession<T>, commit: boolean): void => {
    if (session.settleTimer !== null) window.clearTimeout(session.settleTimer)
    const nextOrder = commit ? session.previewOrder : session.startOrder
    staleTransformRef.current = session.element
    sessionRef.current = null
    if (!sameSpecialOrder(session.startOrder, nextOrder)) skipNextFlipRef.current = true
    bumpDragView()
    if (commit) commitRef.current(nextOrder)
  }
  const finalizeRef = useRef(finalizeSession)
  useEffect(() => { finalizeRef.current = finalizeSession })

  const updatePointerGeometry = (session: DragSession<T>): boolean => {
    const list = listRef.current
    if (list === null) return false
    const initSlot = session.originSlot

    const listRect = list.getBoundingClientRect()
    const dx = session.pointerX - session.grabX - (listRect.left + initSlot.left)
    const dy = session.pointerY - session.grabY - (listRect.top + initSlot.top)
    const vx = dx - session.lastDx
    session.lastDx = dx
    session.dx = dx
    session.dy = dy

    // Mouse/pen tracks cursor tightly (75% pointer + 25% card center); touch weights card center (60/40).
    const cardCenterX = initSlot.left + dx + initSlot.width / 2
    const cardCenterY = initSlot.top + dy + initSlot.height / 2
    const pointerLocalX = session.pointerX - listRect.left
    const pointerLocalY = session.pointerY - listRect.top
    const pointerWeight = session.isTouch ? 0.4 : 0.75
    const cardWeight = 1 - pointerWeight
    const hx = cardCenterX * cardWeight + pointerLocalX * pointerWeight
    const hy = cardCenterY * cardWeight + pointerLocalY * pointerWeight

    let nextForbiddenId: string | null = null
    let nextPreviewOrder = session.previewOrder
    for (const candidate of session.forbiddenSlots) {
      if (pointInSlot(hx, hy, candidate.rect, -FORBIDDEN_INSET_PX)) {
        nextForbiddenId = candidate.id
        break
      }
    }

    if (nextForbiddenId !== null) {
      nextPreviewOrder = session.startOrder
    } else {
      for (const [specialIdx, slot] of session.specialSlots.entries()) {
        if (pointInSlot(hx, hy, slot, HIT_GAP_PAD_PX)) {
          const currentSpecialIdx = session.previewOrder.indexOf(session.id)
          if (specialIdx !== currentSpecialIdx) {
            nextPreviewOrder = moveSpecialToIndex(session.previewOrder, session.id, specialIdx)
          }
          break
        }
      }
    }

    const viewChanged = nextForbiddenId !== session.forbiddenId
      || !sameSpecialOrder(nextPreviewOrder, session.previewOrder)
    session.forbiddenId = nextForbiddenId
    session.previewOrder = nextPreviewOrder

    const motion = !reducedMotion()
    session.smoothVx = session.smoothVx * 0.72 + vx * 0.28
    const targetScale = session.forbiddenId === null ? LIFT_SCALE : FORBIDDEN_SCALE
    const targetTilt = motion && session.forbiddenId === null
      ? clamp(session.smoothVx * 0.16, -MAX_TILT_DEG, MAX_TILT_DEG)
      : 0
    if (motion) {
      session.scale += (targetScale - session.scale) * 0.28
      session.tilt += (targetTilt - session.tilt) * 0.25
    } else {
      session.scale = targetScale
      session.tilt = 0
    }

    session.element.style.transform = formatDragTransform(session.dx, session.dy, session.scale, session.tilt)
    if (viewChanged) bumpDragView()
    return motion && (Math.abs(session.scale - targetScale) > 0.001 || Math.abs(session.tilt - targetTilt) > 0.05)
  }

  const scheduleFrame = (session: DragSession<T>): void => {
    if (session.rafId !== null) return
    const raf = typeof window.requestAnimationFrame === 'function' ? window.requestAnimationFrame : undefined
    if (raf === undefined) {
      updatePointerGeometry(session)
      return
    }
    session.rafId = raf(() => {
      session.rafId = null
      /* v8 ignore next -- cancelled frames only fire if the host ignores cancelAnimationFrame. */
      if (sessionRef.current !== session || session.phase !== 'dragging') return
      const keepAnimating = updatePointerGeometry(session)
      if (keepAnimating) scheduleFrame(session)
    })
  }
  const scheduleFrameRef = useRef(scheduleFrame)
  useEffect(() => { scheduleFrameRef.current = scheduleFrame })

  const liftPending = (pending: PendingPress): void => {
    /* v8 ignore next -- clearPending cancels pending.timer before replacing pendingRef. */
    if (pendingRef.current !== pending) return
    pendingRef.current = null
    setPressingId(null)
    if (!enabledRef.current || savingRef.current || sessionRef.current !== null) return
    const list = listRef.current
    if (list === null) return

    const startOrder = basisRef.current ?? normalizeModeOrder(orderRef.current)
    const frozenRows = sortSpecialModes(rowsRef.current, startOrder)
    const listRect = list.getBoundingClientRect()
    const cardById = new Map<string, HTMLElement>()
    for (const card of list.querySelectorAll<HTMLElement>(':scope > [data-agent-preset-id]')) {
      const cardId = card.getAttribute('data-agent-preset-id')
      /* v8 ignore next -- selector requires the data-agent-preset-id attribute. */
      if (cardId !== null) cardById.set(cardId, card)
    }
    const slots: SlotRect[] = []
    const initialSlots = new Map<string, SlotRect>()
    const forbiddenSlots: { id: string; rect: SlotRect }[] = []
    const specialSlots: SlotRect[] = []
    for (const row of frozenRows) {
      const card = cardById.get(row.id)
      /* v8 ignore next -- every rendered built-in row mounts an item in listRef. */
      const slot = card === undefined
        ? { left: 0, top: 0, width: 0, height: 0 }
        : measureUnscaledSlot(card, list, listRect)
      slots.push(slot)
      initialSlots.set(row.id, slot)
      if (isSpecialModeId(row.id)) specialSlots.push(slot)
      else forbiddenSlots.push({ id: row.id, rect: slot })
    }
    /* v8 ignore next -- the pressed specialized card is always part of frozenRows. */
    const originSlot = initialSlots.get(pending.id) ?? { left: 0, top: 0, width: 0, height: 0 }

    const session: DragSession<T> = {
      phase: 'dragging',
      pendingCommit: false,
      element: pending.element,
      id: pending.id,
      pointerId: pending.pointerId,
      isTouch: pending.isTouch,
      grabX: pending.grabX,
      grabY: pending.grabY,
      pointerX: pending.pointerX,
      pointerY: pending.pointerY,
      dx: 0,
      dy: 0,
      lastDx: 0,
      smoothVx: 0,
      scale: reducedMotion() ? LIFT_SCALE : PRESS_SCALE,
      tilt: 0,
      frozenRows,
      originSlot,
      slots,
      initialSlots,
      forbiddenSlots,
      specialSlots,
      startOrder,
      previewOrder: startOrder,
      forbiddenId: null,
      rafId: null,
      settleTimer: null,
    }
    sessionRef.current = session
    try { pending.element.setPointerCapture(pending.pointerId) }
    catch (_error) { /* Window listeners still track the drag without capture. */ }
    try { if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(12) }
    catch (_error) { /* Haptics are optional and unavailable on desktop browsers. */ }
    bumpDragView()
    if (updatePointerGeometry(session)) scheduleFrameRef.current(session)
  }
  const liftRef = useRef(liftPending)
  useEffect(() => { liftRef.current = liftPending })

  useEffect(() => {
    mountedRef.current = true

    const finishDrag = (session: DragSession<T>, commit: boolean, suppressClick: boolean): void => {
      if (session.rafId !== null) {
        window.cancelAnimationFrame(session.rafId)
        session.rafId = null
      }
      try {
        if (session.element.hasPointerCapture(session.pointerId)) {
          session.element.releasePointerCapture(session.pointerId)
        }
      } catch (_error) { /* Capture may already be gone after browser cancellation. */ }

      if (suppressClick) {
        clearSuppressClick()
        suppressClickRef.current = true
        suppressClickTimerRef.current = window.setTimeout(() => {
          suppressClickTimerRef.current = null
          suppressClickRef.current = false
        }, 0)
      }

      const finalOrder = commit ? session.previewOrder : session.startOrder
      session.pendingCommit = commit
      session.previewOrder = finalOrder
      session.forbiddenId = null

      if (reducedMotion()) {
        finalizeRef.current(session, commit)
        return
      }
      const targetSlots = computeTargetSlots(session.frozenRows, session.slots, finalOrder)
      const finalSlot = targetSlots.get(session.id)
      /* v8 ignore next -- the dragged specialized card is always in frozenRows. */
      if (finalSlot === undefined) { finalizeRef.current(session, commit); return }

      session.phase = 'settling'
      session.dx = finalSlot.left - session.originSlot.left
      session.dy = finalSlot.top - session.originSlot.top
      session.scale = 1
      session.tilt = 0
      bumpDragView()
      session.settleTimer = window.setTimeout(() => {
        finalizeRef.current(session, session.pendingCommit)
      }, SETTLE_MS)
    }

    const onPointerMove = (event: globalThis.PointerEvent): void => {
      const pending = pendingRef.current
      if (pending !== null && event.pointerId === pending.pointerId) {
        pending.pointerX = event.clientX
        pending.pointerY = event.clientY
        if (!enabledRef.current || savingRef.current) {
          clearPending()
          return
        }
        const travel = Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY)
        if (pending.isTouch) {
          if (travel > HOLD_CANCEL_PX) clearPending()
        } else if (travel >= MOUSE_DRAG_PX) {
          window.clearTimeout(pending.timer)
          liftRef.current(pending)
        }
        return
      }
      const session = sessionRef.current
      if (session === null || session.phase !== 'dragging' || event.pointerId !== session.pointerId) return
      event.preventDefault()
      session.pointerX = event.clientX
      session.pointerY = event.clientY
      if (typeof window.requestAnimationFrame === 'function') scheduleFrameRef.current(session)
      else updatePointerGeometry(session)
    }

    const onPointerEnd = (event: globalThis.PointerEvent): void => {
      if (pendingRef.current?.pointerId === event.pointerId) {
        clearPending()
        return
      }
      const session = sessionRef.current
      if (session === null || session.phase !== 'dragging' || event.pointerId !== session.pointerId) return
      const commit = event.type === 'pointerup' && enabledRef.current && session.forbiddenId === null
      finishDrag(session, commit, true)
    }

    const onTouchMove = (event: TouchEvent): void => {
      if (sessionRef.current?.phase === 'dragging') event.preventDefault()
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (pendingRef.current !== null) {
        event.preventDefault()
        event.stopPropagation()
        clearPending()
      } else if (sessionRef.current?.phase === 'dragging') {
        event.preventDefault()
        event.stopPropagation()
        finishDrag(sessionRef.current, false, false)
      }
    }

    const onWindowBlur = (): void => {
      clearPending()
      if (sessionRef.current?.phase === 'dragging') finishDrag(sessionRef.current, false, false)
    }

    window.addEventListener('pointermove', onPointerMove, { passive: false })
    window.addEventListener('pointerup', onPointerEnd)
    window.addEventListener('pointercancel', onPointerEnd)
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      mountedRef.current = false
      queuedOrderRef.current = null
      clearSuppressClick()
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerEnd)
      window.removeEventListener('pointercancel', onPointerEnd)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('blur', onWindowBlur)
      const pending = pendingRef.current
      if (pending !== null) {
        window.clearTimeout(pending.timer)
        pendingRef.current = null
      }
      const session = sessionRef.current
      if (session !== null) {
        if (session.rafId !== null) window.cancelAnimationFrame(session.rafId)
        if (session.settleTimer !== null) window.clearTimeout(session.settleTimer)
        session.element.style.transform = ''
        sessionRef.current = null
      }
      for (const animation of animationsRef.current.values()) animation.cancel()
      animationsRef.current.clear()
    }
  }, [])

  // Reference dragTick so React reads current session view after explicit state transitions.
  void dragTick
  const session = sessionRef.current
  const effectiveOrder = session?.previewOrder
    ?? settledOrder
    ?? (order !== undefined && order.length > 0 ? normalizedOrder : undefined)
  const displayRows = session !== null
    ? session.frozenRows
    : (effectiveOrder === undefined ? [...rows] : sortSpecialModes(rows, effectiveOrder))

  const liveSpecialOrder: readonly SpecialModeId[] = session !== null
    ? session.previewOrder
    : displayRows.map(row => row.id).filter(isSpecialModeId)

  const targetSlotById = session === null
    ? null
    : computeTargetSlots(session.frozenRows, session.slots, session.previewOrder)

  const liveMainRows = session === null
    ? displayRows
    : sortSpecialModes(session.frozenRows, session.previewOrder)
  const mainPositions = new Map(liveMainRows
    .map(row => row.id)
    .filter(id => id === 'standard' || isSpecialModeId(id))
    .map((id, index): [string, number] => [id, index + 1]))

  // Keyboard-driven FLIP glides (pointer drags use continuous GPU slot transforms instead).
  const orderKey = displayRows.map(row => row.id).join('\u0000')
  useLayoutEffect(() => {
    const list = listRef.current
    if (list === null) return
    const listRect = list.getBoundingClientRect()
    const elements = Array.from(list.querySelectorAll<HTMLElement>(':scope > [data-agent-preset-id]'))
    const previous = prevRectsRef.current
    const nextRects = new Map<HTMLElement, { x: number; y: number }>()
    const motion = !reducedMotion() && !skipNextFlipRef.current && sessionRef.current === null
    skipNextFlipRef.current = false
    for (const element of elements) {
      const rect = element.getBoundingClientRect()
      const x = rect.left - listRect.left
      const y = rect.top - listRect.top
      nextRects.set(element, { x, y })
      const before = previous.get(element)
      if (before === undefined || !motion || typeof element.animate !== 'function') continue
      const dx = before.x - x
      const dy = before.y - y
      if (dx === 0 && dy === 0) continue
      animationsRef.current.get(element)?.cancel()
      const animation = element.animate([
        { transform: `translate3d(${String(dx)}px, ${String(dy)}px, 0)` },
        { transform: 'translate3d(0, 0, 0)' },
      ], { duration: GLIDE_MS, easing: GLIDE_EASING })
      animationsRef.current.set(element, animation)
      animation.onfinish = () => {
        animationsRef.current.delete(element)
        animation.cancel()
      }
    }
    prevRectsRef.current = nextRects
  }, [orderKey])

  useLayoutEffect(() => {
    const active = sessionRef.current
    if (active?.phase === 'settling') {
      active.element.style.transform = formatDragTransform(active.dx, active.dy, active.scale, active.tilt)
    } else if (staleTransformRef.current !== null) {
      staleTransformRef.current.style.transform = ''
      staleTransformRef.current = null
    }
  }, [dragTick])

  useLayoutEffect(() => {
    const id = focusCardRef.current
    if (id === null) return
    focusCardRef.current = null
    const target = listRef.current?.querySelector<HTMLElement>(`[data-agent-preset-id="${id}"] [data-mode-card-body]`)
    target?.focus()
  }, [orderKey])

  let dropSlot: ModeCardDropSlot | null = null
  if (session !== null && targetSlotById !== null) {
    const rect = targetSlotById.get(session.id)
    /* v8 ignore next -- the dragged specialized card always resolves to a target slot. */
    if (rect !== undefined) {
      dropSlot = {
        id: session.id,
        hidden: session.forbiddenId !== null || session.phase === 'settling',
        style: {
          width: `${String(rect.width)}px`,
          height: `${String(rect.height)}px`,
          transform: `translate3d(${String(rect.left)}px, ${String(rect.top)}px, 0)`,
        },
      }
    }
  }

  return {
    listRef,
    listHandlers: {
      onClickCapture: (event: ReactMouseEvent<HTMLElement>) => {
        if (!suppressClickRef.current) return
        clearSuppressClick()
        event.preventDefault()
        event.stopPropagation()
      },
      onContextMenuCapture: (event: ReactMouseEvent<HTMLElement>) => {
        if (pendingRef.current === null && sessionRef.current === null) return
        event.preventDefault()
      },
      onDragStart: (event: ReactDragEvent<HTMLElement>) => {
        event.preventDefault()
      },
    },
    items: displayRows.map((row) => {
      const isDragged = session !== null && session.id === row.id
      const dragging = isDragged && session.phase === 'dragging'
      const settling = isDragged && session.phase === 'settling'
      const shifting = session !== null && !isDragged && isSpecialModeId(row.id)
      let style: CSSProperties | undefined
      if (isDragged) {
        style = { transform: formatDragTransform(session.dx, session.dy, session.scale, session.tilt) }
      } else if (shifting && targetSlotById !== null) {
        const initSlot = session.initialSlots.get(row.id)
        const targetSlot = targetSlotById.get(row.id)
        /* v8 ignore next -- every shifting row belongs to frozenRows and has both initial and target slots. */
        if (initSlot !== undefined && targetSlot !== undefined) {
          style = {
            transform: `translate3d(${String(targetSlot.left - initSlot.left)}px, ${String(targetSlot.top - initSlot.top)}px, 0)`,
          }
        }
      }
      const reorderable = enabled && isSpecialModeId(row.id)
      return {
        row,
        order: {
          reorderable,
          pressing: pressingId === row.id,
          dragging,
          overForbidden: dragging && session.forbiddenId !== null,
          settling,
          shifting,
          forbidden: session?.phase === 'dragging' && session.forbiddenId === row.id,
          position: mainPositions.get(row.id),
          style,
          onPointerDown: reorderable
            ? (event: ReactPointerEvent<HTMLElement>) => {
              if (event.button !== 0 || savingRef.current || pendingRef.current !== null || !isReorderOrigin(event.target)) return
              clearSuppressClick()
              if (sessionRef.current !== null) {
                if (sessionRef.current.phase === 'settling') {
                  finalizeRef.current(sessionRef.current, sessionRef.current.pendingCommit)
                }
                return
              }
              const rect = event.currentTarget.getBoundingClientRect()
              const isTouch = event.pointerType === 'touch'
              const pending: PendingPress = {
                element: event.currentTarget,
                id: row.id as SpecialModeId,
                pointerId: event.pointerId,
                isTouch,
                startX: event.clientX,
                startY: event.clientY,
                grabX: event.clientX - rect.left,
                grabY: event.clientY - rect.top,
                pointerX: event.clientX,
                pointerY: event.clientY,
                timer: 0,
              }
              pending.timer = window.setTimeout(() => { liftRef.current(pending) }, LONG_PRESS_MS)
              pendingRef.current = pending
              if (isTouch) setPressingId(pending.id)
            }
            : undefined,
          onKeyDown: enabled && isSpecialModeId(row.id)
            ? (event: ReactKeyboardEvent<HTMLElement>) => {
              if (!isReorderOrigin(event.target) || sessionRef.current !== null) return
              if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                event.preventDefault()
                if (commitOrder(shiftSpecialMode(basisRef.current ?? orderRef.current, row.id, -1))) {
                  focusCardRef.current = row.id
                }
              } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                event.preventDefault()
                if (commitOrder(shiftSpecialMode(basisRef.current ?? orderRef.current, row.id, 1))) {
                  focusCardRef.current = row.id
                }
              }
            }
            : undefined,
        },
      }
    }),
    liveSpecialOrder,
    dropSlot,
    saving,
    failed,
  }
}
