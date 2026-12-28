/** Long-press pointer and keyboard ordering of the three specialized mode cards, with GPU slot glides and spring settle. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type {
  CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent, RefObject,
} from 'react'
import {
  isSpecialModeId, normalizeModeOrder, shiftSpecialMode, sortSpecialModes,
  type SpecialModeId,
} from '@deepseek-ai/dsh-agent-preset-registry/mode-order'

/** Hold duration before a press lifts a card into drag mode. */
export const LONG_PRESS_MS = 200
/** Maximum pointer drift allowed while waiting for a long press to lift. */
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
  element: HTMLElement
  id: SpecialModeId
  pointerId: number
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
  slots: readonly SlotRect[]
  initialSlotById: ReadonlyMap<string, number>
  specialSlots: readonly number[]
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

function computeTargetSlotMap(
  frozenRows: readonly { readonly id: string }[],
  specialOrder: readonly SpecialModeId[],
): Map<string, number> {
  const ordered = sortSpecialModes(frozenRows, specialOrder)
  return new Map(ordered.map((row, index) => [row.id, index]))
}

function formatDragTransform(dx: number, dy: number, scale: number, tilt: number): string {
  const rx = Math.round(dx * 100) / 100
  const ry = Math.round(dy * 100) / 100
  const rs = Math.round(scale * 10000) / 10000
  const rt = Math.round(tilt * 100) / 100
  return `translate3d(${String(rx)}px, ${String(ry)}px, 0) scale(${String(rs)}) rotate(${String(rt)}deg)`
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
  const [pressingId, setPressingId] = useState<SpecialModeId | null>(null)
  const [dragTick, setDragTick] = useState(0)
  const [settledOrder, setSettledOrder] = useState<SpecialModeId[] | null>(null)
  const [saving, setSavingState] = useState(false)
  const [failed, setFailed] = useState(false)

  const listRef = useRef<HTMLUListElement | null>(null)
  const pendingRef = useRef<PendingPress | null>(null)
  const sessionRef = useRef<DragSession<T> | null>(null)
  const suppressClickRef = useRef(false)
  const savingRef = useRef(false)
  const enabledRef = useRef(enabled)
  const orderRef = useRef(order)
  const basisRef = useRef<SpecialModeId[] | null>(null)
  const queuedOrderRef = useRef<SpecialModeId[] | null>(null)
  const rowsRef = useRef(rows)
  const saveOrderRef = useRef(saveOrder)
  const prevRectsRef = useRef(new Map<HTMLElement, { x: number; y: number }>())
  const animationsRef = useRef(new Map<HTMLElement, Animation>())
  const focusCardRef = useRef<string | null>(null)
  const skipNextFlipRef = useRef(false)

  const bumpDragView = (): void => { setDragTick(value => value + 1) }

  useEffect(() => {
    enabledRef.current = enabled
    if (orderRef.current !== order && !savingRef.current) basisRef.current = null
    orderRef.current = order
    rowsRef.current = rows
    saveOrderRef.current = saveOrder
  })

  const clearPending = (): void => {
    const pending = pendingRef.current
    if (pending === null) return
    window.clearTimeout(pending.timer)
    pendingRef.current = null
    setPressingId(null)
  }

  const commitOrder = (next: SpecialModeId[]): void => {
    const current = basisRef.current ?? normalizeModeOrder(orderRef.current)
    if (sameSpecialOrder(current, next)) return
    basisRef.current = next
    queuedOrderRef.current = next
    setSettledOrder(next)
    if (savingRef.current) return
    savingRef.current = true
    setSavingState(true)
    void (async () => {
      let lastAccepted = true
      while (queuedOrderRef.current !== null) {
        const batch = queuedOrderRef.current
        queuedOrderRef.current = null
        setFailed(false)
        try { lastAccepted = await saveOrderRef.current(batch) }
        catch (_error) { lastAccepted = false }
      }
      savingRef.current = false
      setSavingState(false)
      if (!lastAccepted) {
        setFailed(true)
        basisRef.current = null
        setSettledOrder(null)
      }
    })()
  }
  const commitRef = useRef(commitOrder)
  useEffect(() => { commitRef.current = commitOrder })

  const finalizeSession = (commit: boolean): void => {
    const session = sessionRef.current
    if (session === null) return
    if (session.rafId !== null) window.cancelAnimationFrame(session.rafId)
    if (session.settleTimer !== null) window.clearTimeout(session.settleTimer)
    session.element.style.transform = ''
    const nextOrder = commit ? session.previewOrder : session.startOrder
    sessionRef.current = null
    skipNextFlipRef.current = true
    bumpDragView()
    if (commit) commitRef.current(nextOrder)
  }
  const finalizeRef = useRef(finalizeSession)
  useEffect(() => { finalizeRef.current = finalizeSession })

  const updatePointerGeometry = (session: DragSession<T>): boolean => {
    const list = listRef.current
    if (list === null) return false
    const initSlotIndex = session.initialSlotById.get(session.id)
    const initSlot = initSlotIndex === undefined ? undefined : session.slots[initSlotIndex]
    if (initSlot === undefined) return false

    const listRect = list.getBoundingClientRect()
    const dx = session.pointerX - session.grabX - (listRect.left + initSlot.left)
    const dy = session.pointerY - session.grabY - (listRect.top + initSlot.top)
    const vx = dx - session.lastDx
    session.lastDx = dx
    session.dx = dx
    session.dy = dy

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

    // Weighted probe (60% lifted card center + 40% pointer) matches mobile launcher hit feel.
    const cardCenterX = initSlot.left + dx + initSlot.width / 2
    const cardCenterY = initSlot.top + dy + initSlot.height / 2
    const pointerLocalX = session.pointerX - listRect.left
    const pointerLocalY = session.pointerY - listRect.top
    const hx = cardCenterX * 0.6 + pointerLocalX * 0.4
    const hy = cardCenterY * 0.6 + pointerLocalY * 0.4

    let nextForbiddenId: string | null = null
    let nextPreviewOrder = session.previewOrder
    for (let index = 0; index < session.slots.length; index += 1) {
      const slotRow = session.frozenRows[index]
      const slot = session.slots[index]
      if (slotRow === undefined || slot === undefined || isSpecialModeId(slotRow.id)) continue
      if (pointInSlot(hx, hy, slot, 0)) {
        nextForbiddenId = slotRow.id
        break
      }
    }

    if (nextForbiddenId !== null) {
      nextPreviewOrder = session.startOrder
    } else {
      for (let specialIdx = 0; specialIdx < session.specialSlots.length; specialIdx += 1) {
        const slotIndex = session.specialSlots[specialIdx]
        const slot = slotIndex === undefined ? undefined : session.slots[slotIndex]
        if (slot !== undefined && pointInSlot(hx, hy, slot, HIT_GAP_PAD_PX)) {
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
      if (sessionRef.current !== session || session.phase !== 'dragging') return
      const keepAnimating = updatePointerGeometry(session)
      if (keepAnimating) scheduleFrame(session)
    })
  }
  const scheduleFrameRef = useRef(scheduleFrame)
  useEffect(() => { scheduleFrameRef.current = scheduleFrame })

  const liftPending = (pending: PendingPress): void => {
    if (pendingRef.current !== pending) return
    pendingRef.current = null
    setPressingId(null)
    if (!enabledRef.current || savingRef.current || sessionRef.current !== null) return
    const list = listRef.current
    if (list === null) return

    const startOrder = basisRef.current ?? normalizeModeOrder(orderRef.current)
    const frozenRows = sortSpecialModes(rowsRef.current, startOrder)
    const listRect = list.getBoundingClientRect()
    const cardElements = Array.from(list.querySelectorAll<HTMLElement>(':scope > [data-agent-preset-id]'))
    const slots: SlotRect[] = cardElements.map((card) => {
      const rect = card.getBoundingClientRect()
      return {
        left: rect.left - listRect.left,
        top: rect.top - listRect.top,
        width: rect.width,
        height: rect.height,
      }
    })
    const initialSlotById = new Map<string, number>()
    const specialSlots: number[] = []
    for (const [index, row] of frozenRows.entries()) {
      initialSlotById.set(row.id, index)
      if (isSpecialModeId(row.id)) specialSlots.push(index)
    }

    const session: DragSession<T> = {
      phase: 'dragging',
      element: pending.element,
      id: pending.id,
      pointerId: pending.pointerId,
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
      slots,
      initialSlotById,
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
    const onPointerMove = (event: globalThis.PointerEvent): void => {
      const pending = pendingRef.current
      if (pending !== null && event.pointerId === pending.pointerId) {
        pending.pointerX = event.clientX
        pending.pointerY = event.clientY
        if (!enabledRef.current || savingRef.current
          || Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) > HOLD_CANCEL_PX) {
          clearPending()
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
      if (session.rafId !== null) {
        window.cancelAnimationFrame(session.rafId)
        session.rafId = null
      }
      try {
        if (session.element.hasPointerCapture(event.pointerId)) session.element.releasePointerCapture(event.pointerId)
      } catch (_error) { /* Capture may already be gone after browser cancellation. */ }

      suppressClickRef.current = true
      window.setTimeout(() => { suppressClickRef.current = false }, 0)

      const commit = event.type === 'pointerup' && session.forbiddenId === null
      const finalOrder = commit ? session.previewOrder : session.startOrder
      session.previewOrder = finalOrder
      session.forbiddenId = null

      const initIdx = session.initialSlotById.get(session.id)
      const targetMap = computeTargetSlotMap(session.frozenRows, finalOrder)
      const finalIdx = targetMap.get(session.id)
      const initSlot = initIdx === undefined ? undefined : session.slots[initIdx]
      const finalSlot = finalIdx === undefined ? undefined : session.slots[finalIdx]

      if (reducedMotion() || initSlot === undefined || finalSlot === undefined) {
        finalizeRef.current(commit)
        return
      }

      session.phase = 'settling'
      session.dx = finalSlot.left - initSlot.left
      session.dy = finalSlot.top - initSlot.top
      session.scale = 1
      session.tilt = 0
      bumpDragView()
      session.element.style.transform = formatDragTransform(session.dx, session.dy, 1, 0)
      session.settleTimer = window.setTimeout(() => {
        finalizeRef.current(commit)
      }, SETTLE_MS)
    }

    window.addEventListener('pointermove', onPointerMove, { passive: false })
    window.addEventListener('pointerup', onPointerEnd)
    window.addEventListener('pointercancel', onPointerEnd)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerEnd)
      window.removeEventListener('pointercancel', onPointerEnd)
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
  const effectiveOrder = session?.previewOrder ?? settledOrder ?? undefined
  const displayRows = session !== null
    ? session.frozenRows
    : (effectiveOrder === undefined ? [...rows] : sortSpecialModes(rows, effectiveOrder))

  if (session === null && settledOrder !== null && sameIds(rows, displayRows)) {
    setSettledOrder(null)
  }

  const liveSpecialOrder: readonly SpecialModeId[] = session !== null
    ? session.previewOrder
    : displayRows.map(row => row.id).filter(isSpecialModeId)

  const targetSlotById = session === null
    ? null
    : computeTargetSlotMap(session.frozenRows, session.previewOrder)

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
    const elements = Array.from(list.querySelectorAll<HTMLElement>(':scope > [data-agent-preset-id]'))
    const previous = prevRectsRef.current
    const nextRects = new Map<HTMLElement, { x: number; y: number }>()
    const motion = !reducedMotion() && !skipNextFlipRef.current && sessionRef.current === null
    skipNextFlipRef.current = false
    for (const element of elements) {
      const rect = element.getBoundingClientRect()
      nextRects.set(element, { x: rect.left, y: rect.top })
      const before = previous.get(element)
      if (before === undefined || !motion || typeof element.animate !== 'function') continue
      const dx = before.x - rect.left
      const dy = before.y - rect.top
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
    const id = focusCardRef.current
    if (id === null) return
    focusCardRef.current = null
    const target = listRef.current?.querySelector<HTMLElement>(`[data-agent-preset-id="${id}"] [data-mode-card-body]`)
    target?.focus()
  })

  let dropSlot: ModeCardDropSlot | null = null
  if (session !== null && targetSlotById !== null) {
    const slotIdx = targetSlotById.get(session.id)
    const rect = slotIdx === undefined ? undefined : session.slots[slotIdx]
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
        event.preventDefault()
        event.stopPropagation()
      },
      onContextMenuCapture: (event: ReactMouseEvent<HTMLElement>) => {
        if (pendingRef.current === null && sessionRef.current === null) return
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
        const initIdx = session.initialSlotById.get(row.id)
        const targetIdx = targetSlotById.get(row.id)
        const initSlot = initIdx === undefined ? undefined : session.slots[initIdx]
        const targetSlot = targetIdx === undefined ? undefined : session.slots[targetIdx]
        if (initSlot !== undefined && targetSlot !== undefined) {
          style = {
            transform: `translate3d(${String(targetSlot.left - initSlot.left)}px, ${String(targetSlot.top - initSlot.top)}px, 0)`,
          }
        }
      }
      const reorderable = enabled && !saving && isSpecialModeId(row.id)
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
              if (event.button !== 0 || pendingRef.current !== null || !isReorderOrigin(event.target)) return
              if (sessionRef.current !== null) {
                if (sessionRef.current.phase === 'settling') finalizeRef.current(true)
                else return
              }
              const rect = event.currentTarget.getBoundingClientRect()
              const pending: PendingPress = {
                element: event.currentTarget,
                id: row.id as SpecialModeId,
                pointerId: event.pointerId,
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
              setPressingId(pending.id)
            }
            : undefined,
          onKeyDown: enabled && isSpecialModeId(row.id)
            ? (event: ReactKeyboardEvent<HTMLElement>) => {
              if (!isReorderOrigin(event.target) || sessionRef.current !== null) return
              if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                event.preventDefault()
                focusCardRef.current = row.id
                commitOrder(shiftSpecialMode(basisRef.current ?? orderRef.current, row.id, -1))
              } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                event.preventDefault()
                focusCardRef.current = row.id
                commitOrder(shiftSpecialMode(basisRef.current ?? orderRef.current, row.id, 1))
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
