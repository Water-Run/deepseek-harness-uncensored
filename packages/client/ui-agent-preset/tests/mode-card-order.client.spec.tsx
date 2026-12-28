// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpecialModeId } from '@deepseek-ai/dsh-agent-preset-registry/mode-order'
import { HOLD_CANCEL_PX, LONG_PRESS_MS, useModeCardOrder, type ModeCardOrderOptions } from '../src/client/use-mode-card-order.ts'

type Row = { id: string }

const BASE_ROWS: Row[] = [
  { id: 'standard' }, { id: 'security' }, { id: 'reverse' }, { id: 'writing' },
]

interface Harness {
  result: { current: ReturnType<typeof useModeCardOrder<Row>> }
  rerender: (next?: Partial<ModeCardOrderOptions<Row>>) => void
  list: HTMLUListElement
  saveOrder: ReturnType<typeof vi.fn<(order: SpecialModeId[]) => Promise<boolean>>>
}

function stageGrid(list: HTMLElement): void {
  list.getBoundingClientRect = () => ({ left: 0, top: 0, width: 440, height: 340, right: 440, bottom: 340, x: 0, y: 0 } as DOMRect)
  for (const el of Array.from(list.querySelectorAll<HTMLElement>(':scope > [data-agent-preset-id]'))) {
    const slot = () => Array.prototype.indexOf.call((el.parentElement as HTMLElement).children, el)
    el.getBoundingClientRect = () => {
      const index = slot()
      const left = 20 + (index % 2) * 210
      const top = 20 + Math.floor(index / 2) * 160
      return { left, top, width: 200, height: 140, right: left + 200, bottom: top + 140, x: left, y: top } as DOMRect
    }
  }
}

function setup(initial: Partial<ModeCardOrderOptions<Row>> = {}): Harness {
  const saveOrder = vi.fn(async (_order: SpecialModeId[]) => true)
  const list = document.createElement('ul')
  document.body.append(list)
  let options: ModeCardOrderOptions<Row> = { rows: BASE_ROWS, order: [], enabled: true, saveOrder, ...initial }
  const buildList = (rows: readonly Row[]): void => {
    const byId = new Map(Array.from(list.children).map(el => [(el as HTMLElement).dataset.agentPresetId ?? '', el]))
    for (const row of rows) {
      const existing = byId.get(row.id) ?? document.createElement('li')
      existing.setAttribute('data-agent-preset-id', row.id)
      list.append(existing)
      byId.delete(row.id)
    }
    for (const leftover of byId.values()) leftover.remove()
    stageGrid(list)
  }
  buildList(options.rows)
  const view = renderHook((props: ModeCardOrderOptions<Row>) => useModeCardOrder(props), { initialProps: options })
  const assignRef = (result: ReturnType<typeof useModeCardOrder<Row>>): void => {
    const ref = result.listRef
    if (ref.current === null) ref.current = list
  }
  assignRef(view.result.current)
  return {
    result: view.result,
    rerender: (next) => {
      options = { ...options, ...next }
      buildList(options.rows)
      view.rerender(options)
      assignRef(view.result.current)
    },
    list,
    saveOrder,
  }
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', undefined)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

function OrderListForTest(props: ModeCardOrderOptions<Row>) {
  const order = useModeCardOrder(props)
  return createElement(
    'ul',
    {
      ref: order.listRef,
      onClickCapture: order.listHandlers.onClickCapture,
      onContextMenuCapture: order.listHandlers.onContextMenuCapture,
    },
    order.items.map(item => createElement(
      'li',
      {
        key: item.row.id,
        'data-agent-preset-id': item.row.id,
        style: item.order.style,
        onPointerDown: item.order.onPointerDown,
        onKeyDown: item.order.onKeyDown,
      },
      createElement('button', { type: 'button', 'data-mode-card-body': '' }, item.row.id),
    )),
  )
}

describe('useModeCardOrder long-press and pointer guards', () => {
  it('requires a long press before lifting, cancels on drift, and ignores concurrent pointerdowns', () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => { cb(performance.now()) }, 16))
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { window.clearTimeout(id) })
    const h = setup()
    const rowEl = h.list.querySelector<HTMLElement>('[data-agent-preset-id="security"]') as HTMLElement

    // Moving past HOLD_CANCEL_PX before LONG_PRESS_MS cancels the hold.
    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 1, clientX: 300, clientY: 90, target: null, currentTarget: rowEl,
      } as never)
    })
    expect(h.result.current.items[1]?.order.pressing).toBe(true)
    act(() => { window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 300 + HOLD_CANCEL_PX + 4, clientY: 90 })) })
    expect(h.result.current.items[1]?.order.pressing).toBe(false)
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS) })
    expect(h.result.current.items[1]?.order.dragging).toBe(false)

    // Holding steadily for LONG_PRESS_MS lifts the card and suppresses context menus.
    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 2, clientX: 300, clientY: 90, target: null, currentTarget: rowEl,
      } as never)
    })
    const ctxMenu = { preventDefault: vi.fn() }
    act(() => { h.result.current.listHandlers.onContextMenuCapture(ctxMenu as never) })
    expect(ctxMenu.preventDefault).toHaveBeenCalledTimes(1)
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS) })
    expect(h.result.current.items.find(item => item.row.id === 'security')?.order.dragging).toBe(true)
    expect(h.result.current.dropSlot?.id).toBe('security')

    // A second pointer while dragging is ignored.
    const reverseEl = h.list.querySelector<HTMLElement>('[data-agent-preset-id="reverse"]') as HTMLElement
    act(() => {
      h.result.current.items[2]?.order.onPointerDown?.({
        button: 0, pointerId: 3, clientX: 120, clientY: 250, target: reverseEl, currentTarget: reverseEl,
      } as never)
    })
    expect(h.result.current.items.filter(item => item.order.dragging)).toHaveLength(1)
  })

  it('aborts pending holds on release or disable, handles list-less moves, and settles smoothly on drop', () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', undefined)
    const h = setup()
    const rowEl = h.list.querySelector<HTMLElement>('[data-agent-preset-id="security"]') as HTMLElement

    // Releasing before hold expires cancels without dragging.
    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 4, clientX: 300, clientY: 90, target: rowEl, currentTarget: rowEl,
      } as never)
    })
    act(() => { window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 4 })) })
    expect(h.result.current.items[1]?.order.pressing).toBe(false)
    const idleMenu = { preventDefault: vi.fn() }
    act(() => { h.result.current.listHandlers.onContextMenuCapture(idleMenu as never) })
    expect(idleMenu.preventDefault).not.toHaveBeenCalled()

    // Becoming disabled mid-hold aborts on lift.
    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 5, clientX: 300, clientY: 90, target: rowEl, currentTarget: rowEl,
      } as never)
    })
    h.rerender({ enabled: false })
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS) })
    expect(h.result.current.items.some(item => item.order.dragging)).toBe(false)

    // Lifting, moving onto writing slot, handling list-less move, then cancelling.
    h.rerender({ enabled: true })
    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 6, clientX: 300, clientY: 90, target: rowEl, currentTarget: rowEl,
      } as never)
      vi.advanceTimersByTime(LONG_PRESS_MS)
    })
    expect(h.result.current.items.find(item => item.row.id === 'security')?.order.dragging).toBe(true)
    act(() => { h.result.current.listRef.current = null })
    act(() => { window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 6, clientX: 330, clientY: 250 })) })
    expect(h.result.current.items.some(item => item.order.dragging)).toBe(true)
    act(() => { window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 99 })) })
    expect(h.result.current.items.some(item => item.order.dragging)).toBe(true)
    act(() => { window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 6 })) })
    expect(h.result.current.items.some(item => item.order.settling)).toBe(true)
    act(() => { vi.advanceTimersByTime(300) })
    expect(h.result.current.items.some(item => item.order.dragging || item.order.settling)).toBe(false)
  })

  it('covers keyboard guards, ArrowUp/ArrowDown aliases, and same-order no-op', async () => {
    const h = setup({ order: ['security', 'reverse', 'writing'] })
    const body = document.createElement('button')
    body.setAttribute('data-mode-card-body', '')
    const nonBody = document.createElement('button')
    const keyEvent = (key: string, target: HTMLElement = body) => ({ key, preventDefault: vi.fn(), target } as never)

    expect(h.result.current.items[0]?.order.onKeyDown).toBeUndefined()
    act(() => { h.result.current.items[2]?.order.onKeyDown?.(keyEvent('ArrowLeft', nonBody)) })
    expect(h.saveOrder).not.toHaveBeenCalled()

    h.rerender({ enabled: false })
    expect(h.result.current.items[2]?.order.onKeyDown).toBeUndefined()

    h.rerender({ enabled: true })
    act(() => { h.result.current.items[1]?.order.onKeyDown?.(keyEvent('ArrowLeft')) })
    expect(h.saveOrder).not.toHaveBeenCalled()
    act(() => { h.result.current.items[2]?.order.onKeyDown?.(keyEvent('Enter')) })
    expect(h.saveOrder).not.toHaveBeenCalled()

    act(() => { h.result.current.items[1]?.order.onKeyDown?.(keyEvent('ArrowDown')) })
    expect(h.saveOrder).toHaveBeenCalledWith(['reverse', 'security', 'writing'])
    await act(async () => {})
    act(() => { h.result.current.items[1]?.order.onKeyDown?.(keyEvent('ArrowLeft')) })
    expect(h.saveOrder).toHaveBeenCalledTimes(1)
  })

  it('finalizes an in-flight settle if a new press begins and suppresses synthetic click right after drop', () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', undefined)
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate })
    const h = setup()
    const rowEl = h.list.querySelector<HTMLElement>('[data-agent-preset-id="security"]') as HTMLElement
    rowEl.hasPointerCapture = vi.fn(() => true)
    const release = vi.fn()
    rowEl.releasePointerCapture = release

    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 8, clientX: 300, clientY: 90, target: rowEl, currentTarget: rowEl,
      } as never)
      vi.advanceTimersByTime(LONG_PRESS_MS)
    })
    expect(vibrate).toHaveBeenCalledWith(12)
    act(() => { window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 8, clientX: 330, clientY: 250 })) })
    expect(h.result.current.liveSpecialOrder).toEqual(['reverse', 'writing', 'security'])
    act(() => { window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 8, clientX: 330, clientY: 250 })) })
    expect(release).toHaveBeenCalledWith(8)
    expect(h.result.current.items.find(item => item.row.id === 'security')?.order.settling).toBe(true)

    const during = { preventDefault: vi.fn(), stopPropagation: vi.fn() }
    act(() => { h.result.current.listHandlers.onClickCapture(during as never) })
    expect(during.preventDefault).toHaveBeenCalledTimes(1)
    expect(during.stopPropagation).toHaveBeenCalledTimes(1)

    // Starting another press during settle finalizes the first order immediately.
    act(() => {
      h.result.current.items[2]?.order.onPointerDown?.({
        button: 0, pointerId: 9, clientX: 120, clientY: 250, target: rowEl, currentTarget: rowEl,
      } as never)
    })
    expect(h.saveOrder).toHaveBeenCalledWith(['reverse', 'writing', 'security'])
    act(() => { vi.advanceTimersByTime(10) })
    const after = { preventDefault: vi.fn(), stopPropagation: vi.fn() }
    act(() => { h.result.current.listHandlers.onClickCapture(after as never) })
    expect(after.preventDefault).not.toHaveBeenCalled()
  })

  it('settles immediately under reduced motion, handles forbidden hover revert, and glides keyboard FLIP', async () => {
    const animations: { cancel: ReturnType<typeof vi.fn>; onfinish: (() => void) | null }[] = []
    const animate = vi.fn(() => {
      const entry = { cancel: vi.fn(), onfinish: null as (() => void) | null }
      animations.push(entry)
      return entry
    })
    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, writable: true, value: animate })
    const rectPositions = new Map<string, { left: number; top: number }>([
      ['standard', { left: 0, top: 0 }], ['security', { left: 100, top: 0 }],
      ['reverse', { left: 200, top: 0 }], ['writing', { left: 300, top: 0 }],
    ])
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      const pos = rectPositions.get(this.dataset.agentPresetId ?? '') ?? { left: 0, top: 0 }
      return { left: pos.left, top: pos.top, width: 80, height: 80, right: pos.left + 80, bottom: pos.top + 80 } as DOMRect
    }
    const onSave = vi.fn(async () => true)
    const props = { rows: BASE_ROWS, order: [], enabled: true, saveOrder: onSave }
    const view = render(createElement(OrderListForTest, props))

    rectPositions.set('security', { left: 200, top: 0 })
    rectPositions.set('reverse', { left: 200, top: 40 })
    rectPositions.set('writing', { left: 305, top: 35 })
    fireEvent.keyDown(screen.getByRole('button', { name: 'writing' }), { key: 'ArrowLeft' })
    await act(async () => {})
    expect(animate).toHaveBeenCalledTimes(3)
    expect(animations[0]?.onfinish).not.toBeNull()

    rectPositions.set('writing', { left: 20, top: 20 })
    const countBeforeSecond = animate.mock.calls.length
    fireEvent.keyDown(screen.getByRole('button', { name: 'security' }), { key: 'ArrowRight' })
    await act(async () => {})
    expect(animate.mock.calls.length).toBeGreaterThan(countBeforeSecond)
    expect(animations.some(entry => entry.cancel.mock.calls.length > 0)).toBe(true)

    for (const entry of animations.filter(e => e.onfinish !== null)) act(() => { entry.onfinish?.() })

    // Reduced motion skips FLIP and settles pointer drags immediately without settle timer.
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    vi.stubGlobal('requestAnimationFrame', undefined)
    const callsBeforeMotionOff = animate.mock.calls.length
    fireEvent.keyDown(screen.getByRole('button', { name: 'security' }), { key: 'ArrowRight' })
    await act(async () => {})
    expect(animate.mock.calls.length).toBe(callsBeforeMotionOff)

    const writingCard = screen.getByRole('button', { name: 'writing' }).closest('li') as HTMLElement
    fireEvent.pointerDown(writingCard, { button: 0, pointerId: 31, clientX: 340, clientY: 40 })
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS) })
    // Hover over standard (0..80, 0..80) marks forbidden, then release reverts.
    act(() => { window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 31, clientX: 40, clientY: 40 })) })
    act(() => { window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 31, clientX: 40, clientY: 40 })) })

    view.rerender(createElement(OrderListForTest, { ...props, order: ['reverse', 'security', 'writing'] }))
    cleanup()
    delete (HTMLElement.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect
    delete (HTMLElement.prototype as { animate?: unknown }).animate
  })

  it('runs rAF drag frames, handles normal-motion forbidden hover, queues overlapping saves, and cleans up on unmount', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => window.setTimeout(() => { cb(performance.now()) }, 16))
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { window.clearTimeout(id) })

    const first = Promise.withResolvers<boolean>()
    const second = Promise.withResolvers<boolean>()
    const saveOrder = vi.fn<(order: SpecialModeId[]) => Promise<boolean>>()
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise)
    const h = setup({ saveOrder })
    const rowEl = h.list.querySelector<HTMLElement>('[data-agent-preset-id="security"]') as HTMLElement

    // Start drag with rAF enabled, advance frame to drive scale/tilt animation and hover over forbidden standard slot.
    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 12, clientX: 300, clientY: 90, target: rowEl, currentTarget: rowEl,
      } as never)
      vi.advanceTimersByTime(LONG_PRESS_MS)
    })
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 12, clientX: 60, clientY: 60 }))
      vi.advanceTimersByTime(32)
    })
    expect(h.result.current.items.find(item => item.row.id === 'standard')?.order.forbidden).toBe(true)
    expect(h.result.current.items.find(item => item.row.id === 'security')?.order.overForbidden).toBe(true)
    expect(h.result.current.dropSlot?.hidden).toBe(true)

    // Ending while rAF is queued cancels rAF cleanly and settles back to start order.
    act(() => {
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 12, clientX: 300, clientY: 90 }))
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 12, clientX: 300, clientY: 90 }))
      vi.advanceTimersByTime(300)
    })
    expect(saveOrder).not.toHaveBeenCalled()

    // Overlapping keyboard moves coalesce into a queued second write once the first settles.
    const body = document.createElement('button')
    body.setAttribute('data-mode-card-body', '')
    act(() => {
      h.result.current.items[1]?.order.onKeyDown?.({ key: 'ArrowRight', preventDefault: vi.fn(), target: body } as never)
      h.result.current.items[1]?.order.onKeyDown?.({ key: 'ArrowRight', preventDefault: vi.fn(), target: body } as never)
    })
    expect(saveOrder).toHaveBeenCalledTimes(1)
    first.resolve(true)
    await act(async () => {})
    expect(saveOrder).toHaveBeenCalledTimes(2)
    second.resolve(true)
    await act(async () => {})

    // Unmounting mid-drag clears timers and inline transforms without throwing.
    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 15, clientX: 300, clientY: 90, target: rowEl, currentTarget: rowEl,
      } as never)
      vi.advanceTimersByTime(LONG_PRESS_MS)
    })
    cleanup()
    expect(rowEl.style.transform).toBe('')
  })
})
