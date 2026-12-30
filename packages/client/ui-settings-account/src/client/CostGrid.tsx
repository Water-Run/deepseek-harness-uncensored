/** The cost panel's widget grid: preset switching, a pointer- and keyboard-sortable grid of widget frames, and the library panel. */
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import type { CostWidgetPlacement } from '@deepseek-ai/dsh-costs/types'
import { useMobileSheet } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { CostSegments } from './CostSegments.tsx'
import type { CostLayoutState } from './cost-layout.ts'
import { addPlacement, movePlacement, removePlacement, resizePlacement, samePlacements } from './cost-layout.ts'
import {
  COST_PRESETS, COST_WIDGETS, COST_WIDGET_CATEGORIES, costWidget, isCostPresetId, type CostPresetId, type CostWidgetSize,
} from './cost-widgets.ts'
import css from './CostGrid.module.css'

/** Props of {@link CostGrid}. */
export interface CostGridProps {
  /** Layout to render: placements in display order and the preset it follows. */
  layout: CostLayoutState
  /** Renders one widget's body; the panel supplies the chart. */
  render: (placement: CostWidgetPlacement) => ReactNode
  /** Whether the Host refused the last layout write. */
  failed: boolean
  /** Whether the layout can be edited. */
  editable: boolean
  /** Replaces the placement list (reorder, remove, resize, add). */
  change: (widgets: readonly CostWidgetPlacement[]) => void
  /** Follows one named preset. */
  preset: (id: CostPresetId) => void
  /** Drops the local draft after a refused write. */
  discard: () => void
  /** Locale-bound translate function of the account namespace. */
  t: PropsLocale<'settings.account'>['t']
}

type T = PropsLocale<'settings.account'>['t']

/** Pointer travel, in pixels, before a press becomes a drag. */
const DRAG_THRESHOLD_PX = 6
/** Duration of the glide that returns a frame to its slot. */
const GLIDE_MS = 260
/** Easing of the glide. */
const GLIDE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)'

/** Locale keys of the named presets, keyed by preset id. */
const PRESET_LABEL_KEYS = {
  overview: 'cost.presetOverview',
  models: 'cost.presetModels',
  time: 'cost.presetTime',
  sessions: 'cost.presetSessions',
  mix: 'cost.presetMix',
} as const

interface PendingPress {
  id: string
  pointerId: number
  startX: number
  startY: number
  grabX: number
  grabY: number
  element: HTMLElement
}

interface ActiveDrag {
  id: string
  pointerId: number
  grabX: number
  grabY: number
  dx: number
  dy: number
  order: readonly CostWidgetPlacement[]
}

/** The drag in flight, read through a call so control-flow narrowing does not hide the empty case. */
function currentDrag(ref: { current: ActiveDrag | null }): ActiveDrag | null {
  return ref.current
}

function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** A press on the header starts a drag unless it landed on a control other than the handle. */
function startsDrag(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true
  const button = target.closest('button')
  return button === null || button.hasAttribute('data-reorder-handle')
}

interface FrameProps {
  placement: CostWidgetPlacement
  dragging: boolean
  offset: { dx: number; dy: number } | undefined
  editable: boolean
  render: (placement: CostWidgetPlacement) => ReactNode
  t: T
  onPress: (event: ReactPointerEvent<HTMLElement>, id: string) => void
  onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, id: string) => void
  onResize: (id: string, size: CostWidgetSize) => void
  onRemove: (id: string) => void
}

const WidgetFrame = memo(function WidgetFrame({
  placement, dragging, offset, editable, render, t, onPress, onKeyDown, onResize, onRemove,
}: FrameProps) {
  const meta = costWidget(placement.id)
  const name = meta === undefined ? placement.id : t(`cost.widget.${meta.id}`)
  const style: CSSProperties | undefined = offset === undefined
    ? undefined
    : { transform: `translate3d(${String(offset.dx)}px, ${String(offset.dy)}px, 0)` }
  return (
    <article className={css.frame} data-widget-id={placement.id} data-size={placement.size}
      data-dragging={dragging || undefined} style={style}>
      <header className={css.frameHead} onPointerDown={(event) => { onPress(event, placement.id) }}>
        <button type="button" className={css.handle} data-reorder-handle="" disabled={!editable}
          aria-label={t('cost.moveWidget', { name })} onKeyDown={(event) => { onKeyDown(event, placement.id) }}>
          <span className={css.grip} aria-hidden="true" />
        </button>
        <h3 className={css.frameTitle}>{name}</h3>
        <div className={css.frameActions} role="group" aria-label={t('cost.widgetOptions')}>
          {(meta?.sizes ?? []).map(size => (
            <button key={size} type="button" className={css.sizeButton} aria-pressed={size === placement.size}
              disabled={!editable} onClick={() => { onResize(placement.id, size) }}>{t(`cost.size${size}`)}</button>
          ))}
          <button type="button" className={css.remove} aria-label={t('cost.removeWidget')} disabled={!editable}
            onClick={() => { onRemove(placement.id) }}>×</button>
        </div>
      </header>
      <div className={css.frameBody}>{render(placement)}</div>
    </article>
  )
})

/**
 * Render the widget grid with its preset switcher, library panel and layout-write feedback.
 * @param props - Layout, body renderer, edit gate, write callbacks and the locale function.
 * @returns The grid, its controls and a polite live region announcing keyboard moves.
 */
export function CostGrid({ layout, render, failed, editable, change, preset, discard, t }: CostGridProps) {
  const gridRef = useRef<HTMLDivElement>(null)
  const compactTouch = useMobileSheet()
  const [library, setLibrary] = useState(false)
  const [editing, setEditing] = useState(false)
  const showEditChrome = !compactTouch || editing || library
  const [drag, setDrag] = useState<ActiveDrag | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const dragRef = useRef<ActiveDrag | null>(null)
  const pendingRef = useRef<PendingPress | null>(null)
  const suppressClickRef = useRef(false)
  const focusHandleRef = useRef<HTMLButtonElement | null>(null)
  const prevRectsRef = useRef(new Map<HTMLElement, { x: number; y: number }>())
  const animationsRef = useRef(new Map<HTMLElement, Animation>())
  const order = drag?.order ?? layout.widgets

  const announce = useCallback((id: string, next: readonly CostWidgetPlacement[]): void => {
    const index = next.findIndex(widget => widget.id === id)
    const meta = costWidget(id)
    const name = meta === undefined ? id : t(`cost.widget.${meta.id}`)
    setAnnouncement(t('cost.movedWidget', { name, index: index + 1, total: next.length }))
  }, [t])

  const commit = useCallback((next: readonly CostWidgetPlacement[]): void => {
    if (samePlacements(next, layout.widgets)) return
    change(next)
  }, [change, layout.widgets])

  const commitRef = useRef(commit)
  const widgetsRef = useRef(layout.widgets)
  useEffect(() => {
    commitRef.current = commit
    widgetsRef.current = layout.widgets
  })

  useEffect(() => {
    const onMove = (event: globalThis.PointerEvent): void => {
      const pending = pendingRef.current
      if (dragRef.current === null) {
        if (pending === null || event.pointerId !== pending.pointerId) return
        if (Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) < DRAG_THRESHOLD_PX) return
        const initial: ActiveDrag = {
          id: pending.id, pointerId: pending.pointerId, grabX: pending.grabX, grabY: pending.grabY,
          dx: 0, dy: 0, order: widgetsRef.current,
        }
        dragRef.current = initial
        setDrag(initial)
        try { pending.element.setPointerCapture(event.pointerId) }
        catch (_error) { /* Window listeners still track the drag without capture. */ }
      }
      const active = currentDrag(dragRef)
      const grid = gridRef.current
      if (active === null || event.pointerId !== active.pointerId || grid === null) return
      event.preventDefault()
      const frames = Array.from(grid.querySelectorAll<HTMLElement>(':scope > [data-widget-id]'))
      const hit = frames.find((frame) => {
        const rect = frame.getBoundingClientRect()
        return event.clientX >= rect.left && event.clientX <= rect.right
          && event.clientY >= rect.top && event.clientY <= rect.bottom
      })
      let next = active.order
      const hitId = hit?.dataset.widgetId
      if (hit !== undefined && hitId !== undefined && hitId !== active.id) {
        const rect = hit.getBoundingClientRect()
        const offsetX = event.clientX - (rect.left + rect.width / 2)
        const offsetY = event.clientY - (rect.top + rect.height / 2)
        const after = Math.abs(offsetX) >= Math.abs(offsetY) ? offsetX >= 0 : offsetY >= 0
        const rest = next.filter(widget => widget.id !== active.id)
        const target = rest.findIndex(widget => widget.id === hitId)
        next = movePlacement(next, active.id, target + (after ? 1 : 0))
      }
      const dragged = frames.find(frame => frame.dataset.widgetId === active.id)
      const slot = dragged?.getBoundingClientRect()
      const moved: ActiveDrag = {
        ...active,
        order: next,
        dx: event.clientX - active.grabX - (slot?.left ?? event.clientX - active.grabX),
        dy: event.clientY - active.grabY - (slot?.top ?? event.clientY - active.grabY),
      }
      dragRef.current = moved
      setDrag(moved)
    }
    const onEnd = (event: globalThis.PointerEvent): void => {
      if (pendingRef.current?.pointerId === event.pointerId) pendingRef.current = null
      const active = currentDrag(dragRef)
      if (active === null || event.pointerId !== active.pointerId) return
      suppressClickRef.current = true
      window.setTimeout(() => { suppressClickRef.current = false }, 0)
      dragRef.current = null
      setDrag(null)
      if (event.type !== 'pointerup') return
      announce(active.id, active.order)
      commitRef.current(active.order)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      for (const animation of animationsRef.current.values()) animation.cancel()
      animationsRef.current.clear()
    }
  }, [announce])

  const orderKey = order.map(widget => `${widget.id}:${widget.size}`).join('\u0000')
  useLayoutEffect(() => {
    const grid = gridRef.current
    if (grid === null) return
    const frames = Array.from(grid.querySelectorAll<HTMLElement>(':scope > [data-widget-id]'))
    const previous = prevRectsRef.current
    const next = new Map<HTMLElement, { x: number; y: number }>()
    const motion = !reducedMotion()
    for (const frame of frames) {
      const rect = frame.getBoundingClientRect()
      next.set(frame, { x: rect.left, y: rect.top })
      const before = previous.get(frame)
      if (before === undefined || !motion || typeof frame.animate !== 'function') continue
      if (frame.dataset.widgetId === currentDrag(dragRef)?.id) continue
      const dx = before.x - rect.left
      const dy = before.y - rect.top
      if (dx === 0 && dy === 0) continue
      animationsRef.current.get(frame)?.cancel()
      const animation = frame.animate([
        { transform: `translate(${String(dx)}px, ${String(dy)}px)` },
        { transform: 'translate(0, 0)' },
      ], { duration: GLIDE_MS, easing: GLIDE_EASING })
      animationsRef.current.set(frame, animation)
      animation.onfinish = () => {
        animationsRef.current.delete(frame)
        animation.cancel()
      }
    }
    prevRectsRef.current = next
  }, [orderKey])

  useLayoutEffect(() => {
    const handle = focusHandleRef.current
    if (handle === null) return
    focusHandleRef.current = null
    handle.focus()
  })

  const onPress = useCallback((event: ReactPointerEvent<HTMLElement>, id: string): void => {
    if (!editable || !showEditChrome || event.button !== 0 || dragRef.current !== null || pendingRef.current !== null) return
    if (!startsDrag(event.target)) return
    const frame = event.currentTarget.closest<HTMLElement>('[data-widget-id]') ?? event.currentTarget
    const rect = frame.getBoundingClientRect()
    pendingRef.current = {
      id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      grabX: event.clientX - rect.left, grabY: event.clientY - rect.top, element: frame,
    }
  }, [editable, showEditChrome])

  const onKeyDown = useCallback((event: ReactKeyboardEvent<HTMLButtonElement>, id: string): void => {
    if (!editable) return
    const delta = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1
      : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0
    if (delta === 0) return
    event.preventDefault()
    const current = order.findIndex(widget => widget.id === id)
    const toIndex = Math.min(Math.max(0, current + delta), order.length - 1)
    if (current < 0 || toIndex === current) return
    focusHandleRef.current = event.currentTarget
    const next = movePlacement(order, id, toIndex)
    announce(id, next)
    change(next)
  }, [announce, change, editable, order])

  const onResize = useCallback((id: string, size: CostWidgetSize): void => {
    commit(resizePlacement(order, id, size))
  }, [commit, order])

  const onRemove = useCallback((id: string): void => {
    commit(removePlacement(order, id))
  }, [commit, order])

  const onAdd = useCallback((id: string): void => {
    commit(addPlacement(order, id))
  }, [commit, order])

  const presetOptions = COST_PRESETS.map(entry => ({ value: entry.id as string, label: t(PRESET_LABEL_KEYS[entry.id]) }))
  return (
    <div className={css.root}>
      <div className={css.head}>
        <CostSegments value={layout.preset === 'custom' ? '' : layout.preset} options={presetOptions} label={t('cost.preset')}
          onChange={(next) => { if (isCostPresetId(next) && next !== 'custom') preset(next) }} />
        {layout.preset === 'custom' && <span className={css.custom}>{t('cost.presetCustom')}</span>}
        <div className={css.headControls}>
          {compactTouch && editable && (
            <button type="button" className={css.editToggle} aria-pressed={editing}
              onClick={() => { setEditing(active => !active) }}>
              {t(editing ? 'cost.doneEditing' : 'cost.editLayout')}
            </button>
          )}
          <button type="button" className={css.libraryToggle} aria-expanded={library}
            onClick={() => { setLibrary(open => !open) }}>{t(library ? 'cost.libraryClose' : 'cost.libraryOpen')}</button>
        </div>
      </div>
      {failed && <div role="alert" className={css.conflict}>
        <span>{t('cost.layoutConflict')}</span>
        <button type="button" onClick={discard}>{t('cost.layoutDiscard')}</button>
      </div>}
      {library && <div className={css.library} role="group" aria-label={t('cost.library')}>
        {COST_WIDGET_CATEGORIES.map(category => (
          <section key={category} className={css.libraryGroup}>
            <h4>{t(`cost.category.${category}`)}</h4>
            <ul>
              {COST_WIDGETS.filter(widget => widget.category === category).map((widget) => {
                const added = order.some(placement => placement.id === widget.id)
                return <li key={widget.id}>
                  <span>{t(`cost.widget.${widget.id}`)}</span>
                  {added
                    ? <span className={css.added}>{t('cost.libraryAdded')}</span>
                    : <button type="button" disabled={!editable} onClick={() => { onAdd(widget.id) }}>{t('cost.addWidget')}</button>}
                </li>
              })}
            </ul>
          </section>
        ))}
      </div>}
      {order.length === 0 && <p className={css.empty}>
        <span>{t('cost.gridEmpty')}</span>
        <button type="button" onClick={() => { setLibrary(true) }}>{t('cost.addWidget')}</button>
      </p>}
      <div className={css.grid} data-editing={showEditChrome ? 'true' : 'false'} ref={gridRef} onClickCapture={(event) => {
        if (!suppressClickRef.current) return
        event.preventDefault()
        event.stopPropagation()
      }}>
        {order.map(placement => (
          <WidgetFrame key={placement.id} placement={placement} dragging={drag?.id === placement.id}
            offset={drag?.id === placement.id ? { dx: drag.dx, dy: drag.dy } : undefined}
            editable={editable} render={render} t={t} onPress={onPress} onKeyDown={onKeyDown}
            onResize={onResize} onRemove={onRemove} />
        ))}
      </div>
      <span className={css.announcement} aria-live="polite">{announcement}</span>
    </div>
  )
}
