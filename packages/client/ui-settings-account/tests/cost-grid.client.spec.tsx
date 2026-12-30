// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { CostWidgetPlacement } from '@deepseek-ai/dsh-costs/types'
import { CostGrid, type CostGridProps } from '../src/client/CostGrid.tsx'
import type { CostLayoutState } from '../src/client/cost-layout.ts'
import { en } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const t = makeTranslate(en)
const byModel: CostWidgetPlacement = { id: 'by-model', size: 'M' }
const unpriced: CostWidgetPlacement = { id: 'unpriced', size: 'S' }
const heatmap: CostWidgetPlacement = { id: 'cost-heatmap', size: 'L' }
const widgets = [byModel, unpriced, heatmap]

/** Slot rectangles the drag hit test reads; jsdom reports every element as empty. */
const RECTS: Readonly<Record<string, { x: number; y: number; width: number; height: number }>> = {
  'by-model': { x: 0, y: 0, width: 200, height: 100 },
  unpriced: { x: 200, y: 0, width: 100, height: 100 },
  'cost-heatmap': { x: 0, y: 100, width: 300, height: 100 },
}

function stubRects(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function stub(this: Element) {
    const id = this instanceof HTMLElement ? this.dataset.widgetId : undefined
    const rect = id === undefined ? undefined : RECTS[id]
    return rect === undefined ? DOMRect.fromRect() : DOMRect.fromRect(rect)
  })
}

function layoutOf(over: Partial<CostLayoutState> = {}): CostLayoutState {
  return { preset: 'custom', widgets, range: { tier: '7', start: 0, end: 100 }, ...over }
}

function setup(over: Partial<CostGridProps> = {}) {
  const change = vi.fn()
  const preset = vi.fn()
  const discard = vi.fn()
  const view = render(<CostGrid layout={layoutOf()} render={placement => <span>body:{placement.id}</span>}
    failed={false} editable change={change} preset={preset} discard={discard} t={t} {...over} />)
  const frame = (id: string): HTMLElement => {
    const found = view.container.querySelector<HTMLElement>(`[data-widget-id='${id}']`)
    if (found === null) throw new Error(`missing frame ${id}`)
    return found
  }
  return { change, preset, discard, view, frame }
}

it('renders one frame per placement with its body', () => {
  const { frame } = setup()
  expect(screen.getAllByRole('article')).toHaveLength(3)
  expect(within(frame('by-model')).getByText('body:by-model')).toBeTruthy()
  expect(within(frame('by-model')).getByRole('heading', { name: t('cost.widget.by-model') })).toBeTruthy()
})

it('switches presets and shows the custom state', () => {
  const { preset } = setup({ layout: layoutOf({ preset: 'overview' }) })
  expect(screen.getByRole('button', { name: t('cost.presetOverview') }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: t('cost.presetTime') }))
  expect(preset).toHaveBeenCalledWith('time')
})

it('marks a custom layout and presses no preset', () => {
  setup()
  expect(screen.getByText(t('cost.presetCustom'))).toBeTruthy()
  for (const key of ['cost.presetOverview', 'cost.presetModels', 'cost.presetTime', 'cost.presetSessions', 'cost.presetMix']) {
    expect(screen.getByRole('button', { name: t(key) }).getAttribute('aria-pressed')).toBe('false')
  }
})

it('lists every widget by category and adds the ones not placed', () => {
  const { change } = setup()
  fireEvent.click(screen.getByRole('button', { name: t('cost.libraryOpen') }))
  const library = within(screen.getByRole('group', { name: t('cost.library') }))
  expect(library.getAllByRole('listitem')).toHaveLength(25)
  expect(library.getAllByText(t('cost.libraryAdded'))).toHaveLength(3)
  expect(library.getAllByRole('button', { name: t('cost.addWidget') })).toHaveLength(22)
  const item = library.getByText(t('cost.widget.latency')).closest('li')
  if (item === null) throw new Error('missing library item')
  fireEvent.click(within(item).getByRole('button', { name: t('cost.addWidget') }))
  expect(change).toHaveBeenCalledWith([...widgets, { id: 'latency', size: 'S' }])
})

it('removes one widget and resizes another within its supported tiers', () => {
  const { change, frame } = setup()
  fireEvent.click(within(frame('by-model')).getByRole('button', { name: t('cost.removeWidget') }))
  expect(change).toHaveBeenLastCalledWith([unpriced, heatmap])
  const small = within(frame('unpriced'))
  expect(small.queryByRole('button', { name: t('cost.sizeL') })).toBeNull()
  fireEvent.click(small.getByRole('button', { name: t('cost.sizeM') }))
  expect(change).toHaveBeenLastCalledWith([byModel, { id: 'unpriced', size: 'M' }, heatmap])
})

it('moves a widget with the arrow keys and announces the new position', () => {
  const { change, frame } = setup()
  const handle = within(frame('unpriced')).getByRole('button', { name: t('cost.moveWidget', { name: t('cost.widget.unpriced') }) })
  fireEvent.keyDown(handle, { key: 'ArrowRight' })
  expect(change).toHaveBeenCalledWith([byModel, heatmap, unpriced])
  expect(screen.getByText(t('cost.movedWidget', { name: t('cost.widget.unpriced'), index: 3, total: 3 }))).toBeTruthy()
})

it('reorders after a pointer drag past the threshold', () => {
  stubRects()
  const { change, frame } = setup()
  const header = frame('by-model').querySelector('header')
  if (header === null) throw new Error('missing frame header')
  fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 50, clientY: 20 })
  fireEvent.pointerMove(window, { pointerId: 1, clientX: 52, clientY: 21 })
  fireEvent.pointerUp(window, { pointerId: 1, clientX: 52, clientY: 21 })
  expect(change).not.toHaveBeenCalled()
  fireEvent.pointerDown(header, { button: 0, pointerId: 2, clientX: 50, clientY: 20 })
  fireEvent.pointerMove(window, { pointerId: 2, clientX: 280, clientY: 50 })
  fireEvent.pointerUp(window, { pointerId: 2, clientX: 280, clientY: 50 })
  expect(change).toHaveBeenCalledWith([unpriced, byModel, heatmap])
})

it('keeps the draft notice and discards on demand', () => {
  const { discard } = setup({ failed: true })
  expect(screen.getByRole('alert').textContent).toContain(t('cost.layoutConflict'))
  fireEvent.click(screen.getByRole('button', { name: t('cost.layoutDiscard') }))
  expect(discard).toHaveBeenCalled()
})

it('renders read-only when the layout cannot be edited', () => {
  const { change, frame } = setup({ editable: false })
  const handle = within(frame('by-model')).getByRole('button', { name: t('cost.moveWidget', { name: t('cost.widget.by-model') }) })
  expect(handle.hasAttribute('disabled')).toBe(true)
  expect(within(frame('by-model')).getByRole('button', { name: t('cost.removeWidget') }).hasAttribute('disabled')).toBe(true)
  fireEvent.keyDown(handle, { key: 'ArrowRight' })
  expect(change).not.toHaveBeenCalled()
})

it('offers the library when nothing is placed', () => {
  setup({ layout: layoutOf({ widgets: [] }) })
  expect(screen.getByText(t('cost.gridEmpty'))).toBeTruthy()
  expect(screen.queryByRole('group', { name: t('cost.library') })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: t('cost.addWidget') }))
  expect(screen.getByRole('group', { name: t('cost.library') })).toBeTruthy()
})

it('hides card edit chrome behind an edit toggle on compact touch sheets', () => {
  stubRects()
  const originalMatchMedia = window.matchMedia
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('pointer: coarse'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  try {
    const { change, frame, view } = setup()
    const grid = view.container.querySelector<HTMLElement>('[data-editing]')!
    expect(grid.dataset.editing).toBe('false')
    const header = frame('by-model').querySelector('header')!
    fireEvent.pointerDown(header, { button: 0, pointerId: 3, clientX: 50, clientY: 20 })
    fireEvent.pointerMove(window, { pointerId: 3, clientX: 280, clientY: 50 })
    fireEvent.pointerUp(window, { pointerId: 3, clientX: 280, clientY: 50 })
    expect(change).not.toHaveBeenCalled()

    const editButton = screen.getByRole('button', { name: t('cost.editLayout') })
    fireEvent.click(editButton)
    expect(grid.dataset.editing).toBe('true')
    expect(screen.getByRole('button', { name: t('cost.doneEditing') })).toBeTruthy()
  } finally {
    vi.stubGlobal('matchMedia', originalMatchMedia)
  }
})
