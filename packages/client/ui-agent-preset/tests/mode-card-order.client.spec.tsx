// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { createElement, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SpecialModeId } from '@deepseek-ai/dsh-agent-preset-registry/mode-order'
import { useModeCardOrder, type ModeCardOrderOptions } from '../src/client/use-mode-card-order.ts'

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
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})


function OrderListForTest(props: ModeCardOrderOptions<Row>) {
  const order = useModeCardOrder(props)
  return createElement('ul', { ref: order.listRef, onClickCapture: order.listHandlers.onClickCapture },
    order.items.map((item) => {
      return createElement('li', { key: item.row.id, 'data-agent-preset-id': item.row.id, style: item.order.style },
        createElement('button', { type: 'button', onKeyDown: (e: ReactKeyboardEvent<HTMLButtonElement>) => { order.onHandleKeyDown(e, item.row.id) } }, item.row.id))
    }))
}

describe('useModeCardOrder handler guards', () => {
  it('handles non-Element targets, non-sortable pointerdowns, and concurrent pointerdowns', () => {
    const h = setup()
    const rowEl = h.list.querySelector<HTMLElement>('[data-agent-preset-id="security"]') as HTMLElement
    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 1, clientX: 10, clientY: 10, target: null, currentTarget: rowEl,
      } as never)
    })
    act(() => { window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 30, clientY: 30 })) })
    expect(h.result.current.items.find(item => item.row.id === 'security')?.order.dragging).toBe(true)

    const reverseEl = h.list.querySelector<HTMLElement>('[data-agent-preset-id="reverse"]') as HTMLElement
    act(() => {
      h.result.current.items[2]?.order.onPointerDown?.({
        button: 0, pointerId: 2, clientX: 300, clientY: 10, target: reverseEl, currentTarget: reverseEl,
      } as never)
    })
    act(() => { window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, clientX: 350, clientY: 10 })) })
    expect(h.result.current.items.filter(item => item.order.dragging)).toHaveLength(1)
  })

  it('aborts a pending press when disabled mid-press and ignores list-less active moves', () => {
    const h = setup()
    const rowEl = h.list.querySelector<HTMLElement>('[data-agent-preset-id="security"]') as HTMLElement
    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 4, clientX: 10, clientY: 10, target: rowEl, currentTarget: rowEl,
      } as never)
    })
    h.rerender({ enabled: false })
    act(() => { window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 4, clientX: 200, clientY: 10 })) })
    expect(h.result.current.items.some(item => item.order.dragging)).toBe(false)

    h.rerender({ enabled: true })
    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 5, clientX: 10, clientY: 10, target: rowEl, currentTarget: rowEl,
      } as never)
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 5, clientX: 30, clientY: 10 }))
    })
    act(() => { h.result.current.listRef.current = null })
    act(() => { window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 5, clientX: 60, clientY: 10 })) })
    expect(h.result.current.items.some(item => item.order.dragging)).toBe(true)
    act(() => { window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 99 })) })
    expect(h.result.current.items.some(item => item.order.dragging)).toBe(true)
    act(() => { window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 5 })) })
    expect(h.result.current.items.some(item => item.order.dragging)).toBe(false)
  })

  it('covers keyboard guards, other keys, ArrowUp/ArrowDown aliases, and same-order no-op', async () => {
    const h = setup({ order: ['security', 'reverse', 'writing'] })
    const keyEvent = (key: string) => ({ key, preventDefault: vi.fn(), currentTarget: document.createElement('button') } as never)
    act(() => { h.result.current.onHandleKeyDown(keyEvent('ArrowLeft'), 'standard') })
    expect(h.saveOrder).not.toHaveBeenCalled()

    h.rerender({ enabled: false })
    act(() => { h.result.current.onHandleKeyDown(keyEvent('ArrowLeft'), 'reverse') })
    expect(h.saveOrder).not.toHaveBeenCalled()

    h.rerender({ enabled: true })
    act(() => { h.result.current.onHandleKeyDown(keyEvent('ArrowLeft'), 'security') })
    expect(h.saveOrder).not.toHaveBeenCalled()
    act(() => { h.result.current.onHandleKeyDown(keyEvent('Enter'), 'reverse') })
    expect(h.saveOrder).not.toHaveBeenCalled()

    act(() => { h.result.current.onHandleKeyDown(keyEvent('ArrowDown'), 'security') })
    expect(h.saveOrder).toHaveBeenCalledWith(['reverse', 'security', 'writing'])
    await act(async () => {})
    act(() => { h.result.current.onHandleKeyDown(keyEvent('ArrowLeft'), 'reverse') })
    expect(h.saveOrder).toHaveBeenCalledTimes(1)
  })

  it('handles slot-less active rows and suppresses clicks only until the reset timeout', () => {
    vi.useFakeTimers()
    try {
      const h = setup()
      const rowEl = h.list.querySelector<HTMLElement>('[data-agent-preset-id="security"]') as HTMLElement
      act(() => {
        h.result.current.items[1]?.order.onPointerDown?.({
          button: 0, pointerId: 8, clientX: 10, clientY: 10, target: rowEl, currentTarget: rowEl,
        } as never)
        window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 8, clientX: 40, clientY: 10 }))
      })
      h.rerender({ rows: BASE_ROWS.filter(row => row.id !== 'security') })
      act(() => { window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 8, clientX: 60, clientY: 10 })) })
      expect(h.result.current.items).toHaveLength(3)
      act(() => { window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 8, clientX: 60, clientY: 10 })) })

      const during = { preventDefault: vi.fn(), stopPropagation: vi.fn() }
      act(() => { h.result.current.listHandlers.onClickCapture(during as never) })
      expect(during.preventDefault).toHaveBeenCalledTimes(1)
      expect(during.stopPropagation).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(10)
      const after = { preventDefault: vi.fn(), stopPropagation: vi.fn() }
      act(() => { h.result.current.listHandlers.onClickCapture(after as never) })
      expect(after.preventDefault).not.toHaveBeenCalled()
      expect(after.stopPropagation).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('glides moved cards on FLIP, cancels superseded animations, cleans up, and honors reduced motion', async () => {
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

    const liveWithCallback = animations.filter(entry => entry.onfinish !== null)
    for (const entry of liveWithCallback) act(() => { entry.onfinish?.() })

    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    rectPositions.set('security', { left: 350, top: 100 })
    const callsBeforeMotionOff = animate.mock.calls.length
    fireEvent.keyDown(screen.getByRole('button', { name: 'security' }), { key: 'ArrowRight' })
    await act(async () => {})
    expect(animate.mock.calls.length).toBe(callsBeforeMotionOff)

    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    rectPositions.set('security', { left: 370, top: 120 })
    const callsBeforeNoAnimate = animate.mock.calls.length
    delete (HTMLElement.prototype as { animate?: unknown }).animate
    fireEvent.keyDown(screen.getByRole('button', { name: 'security' }), { key: 'ArrowLeft' })
    await act(async () => {})
    expect(animate.mock.calls.length).toBe(callsBeforeNoAnimate)

    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, writable: true, value: animate })
    rectPositions.set('security', { left: 390, top: 140 })
    fireEvent.keyDown(screen.getByRole('button', { name: 'security' }), { key: 'ArrowRight' })
    await act(async () => {})
    view.rerender(createElement(OrderListForTest, { ...props, order: ['reverse', 'security', 'writing'] }))
    cleanup()
    expect(animations.some(entry => entry.cancel.mock.calls.length > 0)).toBe(true)
    delete (HTMLElement.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect
    delete (HTMLElement.prototype as { animate?: unknown }).animate
  })
})

describe('placement geometry and capture release', () => {
  it('resolves before/after on both axes and releases a held pointer capture', () => {
    const h = setup()
    const sourceEl = h.list.querySelector<HTMLElement>('[data-agent-preset-id="security"]') as HTMLElement
    for (const card of Array.from(h.list.querySelectorAll<HTMLElement>('li'))) {
      card.getBoundingClientRect = () => {
        const id = card.dataset.agentPresetId
        const left = id === 'security' ? 50 : id === 'writing' ? 200 : 500
        const top = id === 'writing' ? 200 : 50
        return { left, top, width: 100, height: 100, right: left + 100, bottom: top + 100 } as DOMRect
      }
    }
    sourceEl.hasPointerCapture = vi.fn(() => true)
    const release = vi.fn()
    sourceEl.releasePointerCapture = release

    act(() => {
      h.result.current.items[1]?.order.onPointerDown?.({
        button: 0, pointerId: 21, clientX: 100, clientY: 100, target: sourceEl, currentTarget: sourceEl,
      } as never)
      window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 21, clientX: 120, clientY: 100 }))
    })
    for (const [clientX, clientY] of [[205, 250], [295, 250], [250, 205], [250, 295]] as const) {
      act(() => { window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 21, clientX, clientY })) })
    }
    act(() => { window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 21, clientX: 250, clientY: 295 })) })
    expect(release).toHaveBeenCalledWith(21)
  })
})
