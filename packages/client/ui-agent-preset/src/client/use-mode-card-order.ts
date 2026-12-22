/** Pointer and keyboard ordering of the three specialized mode cards, with FLIP glides and a fixed-slot preview. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import {
  isSpecialModeId, normalizeModeOrder, reorderSpecialMode, shiftSpecialMode, sortSpecialModes,
  type SpecialModeId,
} from '@deepseek-ai/dsh-agent-preset-registry/mode-order'

const DRAG_THRESHOLD_PX = 6
const GLIDE_MS = 260
const GLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)'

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

interface ActiveDrag {
  element: HTMLElement
  id: SpecialModeId
  pointerId: number
  grabX: number
  grabY: number
  dx: number
  dy: number
  specialOrder: SpecialModeId[]
  forbiddenId: string | null
}

interface PendingPress {
  element: HTMLElement
  id: SpecialModeId
  pointerId: number
  startX: number
  startY: number
  grabX: number
  grabY: number
}

/** View bindings for one rendered mode card. */
export interface ModeCardOrderBinding {
  /** Whether this card starts a drag and offers keyboard reordering. */
  reorderable: boolean
  /** Whether this card is the active pointer drag source. */
  dragging: boolean
  /** Whether an active drag is hovering this non-sortable card as a forbidden target. */
  forbidden: boolean
  /** Inline pointer-follow transform on the active drag source. */
  style: CSSProperties | undefined
  /** Pointer-down handler attached to the card item. */
  onPointerDown: ((event: ReactPointerEvent<HTMLElement>) => void) | undefined
}

/** Result of {@link useModeCardOrder}. */
export interface ModeCardOrderResult<T extends { readonly id: string }> {
  /** Ref attached to the built-in group's `<ul>` element. */
  listRef: RefObject<HTMLUListElement | null>
  /** Props handlers for the `<ul>` element. */
  listHandlers: { onClickCapture: (event: ReactMouseEvent<HTMLElement>) => void }
  /** Rows in display order, paired with per-card interaction bindings. */
  items: readonly { row: T; order: ModeCardOrderBinding }[]
  /** Whether a settings write is in flight. */
  saving: boolean
  /** Whether the last settings write failed. */
  failed: boolean
  /** Keyboard handler for a card's reorder handle button. */
  onHandleKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, id: string) => void
}

function sameIds<T extends { readonly id: string }>(left: readonly T[], right: readonly T[]): boolean {
  return left.map(row => row.id).join('\u0000') === right.map(row => row.id).join('\u0000')
}

function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function isReorderOrigin(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true
  const button = target.closest('button')
  if (button === null) return true
  return button.hasAttribute('data-mode-card-body') || button.hasAttribute('data-reorder-handle')
}

/**
 * Drives specialized mode-card reordering. DOM slots of other presets never move:
 * previews and saved results permute only specialized slots, and pointer drops
 * over a non-sortable card such as `standard` revert to the saved order.
 * @param options - Built-in group rows, persisted order, write gate, and settings writer.
 * @returns Display rows, per-card bindings, list ref/handlers, and keyboard/save state.
 */
export function useModeCardOrder<T extends { readonly id: string }>(
  options: ModeCardOrderOptions<T>,
): ModeCardOrderResult<T> {
  const { rows, order, enabled, saveOrder } = options
  const [active, setActiveState] = useState<ActiveDrag | null>(null)
  const [settledOrder, setSettledOrder] = useState<SpecialModeId[] | null>(null)
  const [saving, setSavingState] = useState(false)
  const [failed, setFailed] = useState(false)
  const listRef = useRef<HTMLUListElement | null>(null)
  const activeRef = useRef<ActiveDrag | null>(null)
  const pendingRef = useRef<PendingPress | null>(null)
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
  const focusHandleRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    enabledRef.current = enabled
    if (orderRef.current !== order && !savingRef.current) basisRef.current = null
    orderRef.current = order
    rowsRef.current = rows
    saveOrderRef.current = saveOrder
  })

  const setActive = (next: ActiveDrag | null): void => {
    activeRef.current = next
    setActiveState(next)
  }

  const commitOrder = (next: SpecialModeId[]): void => {
    const current = basisRef.current ?? normalizeModeOrder(orderRef.current)
    if (current.every((id, index) => id === next[index])) return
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

  useEffect(() => {
    const onPointerMove = (event: globalThis.PointerEvent): void => {
      const pending = pendingRef.current
      if (activeRef.current === null) {
        if (pending === null || event.pointerId !== pending.pointerId || !enabledRef.current || savingRef.current) return
        if (Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) < DRAG_THRESHOLD_PX) return
        const initial: ActiveDrag = {
          element: pending.element, id: pending.id, pointerId: pending.pointerId, grabX: pending.grabX, grabY: pending.grabY,
          dx: 0, dy: 0, specialOrder: basisRef.current ?? normalizeModeOrder(orderRef.current), forbiddenId: null,
        }
        setActive(initial)
        try { pending.element.setPointerCapture(event.pointerId) }
        catch (_error) { /* Window listeners still track the drag without capture. */ }
      }
      const current = activeRef.current
      if (current === null || event.pointerId !== current.pointerId) return
      event.preventDefault()
      const list = listRef.current
      if (list === null) return
      const cards = Array.from(list.querySelectorAll<HTMLElement>(':scope > [data-agent-preset-id]'))
      const hit = cards.find((card) => {
        const rect = card.getBoundingClientRect()
        return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom
      })
      let forbiddenId: string | null = null
      let specialOrder = current.specialOrder
      if (hit !== undefined) {
        const hitId = hit.dataset.agentPresetId as string
        if (!isSpecialModeId(hitId)) forbiddenId = hitId
        else if (hitId !== current.id) {
          const rect = hit.getBoundingClientRect()
          const offsetX = event.clientX - (rect.left + rect.width / 2)
          const offsetY = event.clientY - (rect.top + rect.height / 2)
          const placement = Math.abs(offsetX) >= Math.abs(offsetY)
            ? (offsetX < 0 ? 'before' : 'after')
            : (offsetY < 0 ? 'before' : 'after')
          specialOrder = reorderSpecialMode(specialOrder, current.id, hitId, placement)
        }
      }
      const previewRows = sortSpecialModes(rowsRef.current, specialOrder)
      const slotIndex = previewRows.findIndex(row => row.id === current.id)
      const slotElement = cards[slotIndex]
      const listRect = list.getBoundingClientRect()
      const slotLeft = slotElement === undefined ? event.clientX - current.grabX : listRect.left + list.clientLeft + slotElement.offsetLeft
      const slotTop = slotElement === undefined ? event.clientY - current.grabY : listRect.top + list.clientTop + slotElement.offsetTop
      setActive({
        ...current,
        dx: event.clientX - current.grabX - slotLeft,
        dy: event.clientY - current.grabY - slotTop,
        specialOrder,
        forbiddenId,
      })
    }
    const onPointerEnd = (event: globalThis.PointerEvent): void => {
      if (pendingRef.current?.pointerId === event.pointerId) pendingRef.current = null
      const current = activeRef.current
      if (current === null || event.pointerId !== current.pointerId) return
      try {
        if (current.element.hasPointerCapture(event.pointerId)) current.element.releasePointerCapture(event.pointerId)
      } catch (_error) { /* Capture may already be gone after browser cancellation. */ }
      suppressClickRef.current = true
      window.setTimeout(() => { suppressClickRef.current = false }, 0)
      const nextOrder = current.specialOrder
      const commit = event.type === 'pointerup' && current.forbiddenId === null
      setActive(null)
      if (commit) commitRef.current(nextOrder)
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerEnd)
    window.addEventListener('pointercancel', onPointerEnd)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerEnd)
      window.removeEventListener('pointercancel', onPointerEnd)
      for (const animation of animationsRef.current.values()) animation.cancel()
      animationsRef.current.clear()
    }
  }, [])

  const effectiveOrder = active?.specialOrder ?? settledOrder ?? undefined
  const displayRows = effectiveOrder === undefined ? [...rows] : sortSpecialModes(rows, effectiveOrder)
  const activeId = active?.id
  const activeOffset = active === null ? undefined : { dx: active.dx, dy: active.dy }
  if (active === null && settledOrder !== null && sameIds(rows, displayRows)) {
    setSettledOrder(null)
  }

  const orderKey = `${displayRows.map(row => row.id).join('\u0000')}|${active?.id ?? ''}`
  useLayoutEffect(() => {
    const list = listRef.current
    if (list === null) return
    const elements = Array.from(list.querySelectorAll<HTMLElement>(':scope > [data-agent-preset-id]'))
    const previous = prevRectsRef.current
    const nextRects = new Map<HTMLElement, { x: number; y: number }>()
    const motion = !reducedMotion()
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
        { transform: `translate(${String(dx)}px, ${String(dy)}px)` },
        { transform: 'translate(0, 0)' },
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
    const handle = focusHandleRef.current
    if (handle === null) return
    focusHandleRef.current = null
    handle.focus()
  })

  return {
    listRef,
    listHandlers: {
      onClickCapture: (event: ReactMouseEvent<HTMLElement>) => {
        if (!suppressClickRef.current) return
        event.preventDefault()
        event.stopPropagation()
      },
    },
    items: displayRows.map(row => ({
      row,
      order: {
        reorderable: enabled && !saving && isSpecialModeId(row.id),
        dragging: activeId === row.id,
        forbidden: active?.forbiddenId === row.id,
        style: activeId === row.id && activeOffset !== undefined
          ? { transform: `translate3d(${String(activeOffset.dx)}px, ${String(activeOffset.dy)}px, 0)` }
          : undefined,
        onPointerDown: enabled && !saving && isSpecialModeId(row.id)
          ? (event: ReactPointerEvent<HTMLElement>) => {
            if (event.button !== 0 || activeRef.current !== null || !isReorderOrigin(event.target)) return
            const rect = event.currentTarget.getBoundingClientRect()
            pendingRef.current = {
              element: event.currentTarget,
              id: row.id as SpecialModeId,
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              grabX: event.clientX - rect.left,
              grabY: event.clientY - rect.top,
            }
          }
          : undefined,
      },
    })),
    saving,
    failed,
    onHandleKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, id: string) => {
      if (!enabled || !isSpecialModeId(id)) return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        event.preventDefault()
        focusHandleRef.current = event.currentTarget
        commitOrder(shiftSpecialMode(basisRef.current ?? orderRef.current, id, -1))
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        event.preventDefault()
        focusHandleRef.current = event.currentTarget
        commitOrder(shiftSpecialMode(basisRef.current ?? orderRef.current, id, 1))
      }
    },
  }
}
