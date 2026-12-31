// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendOrigin, SpendRequest } from '@deepseek-ai/dsh-spend-limit/types'
import { CostTimeline } from '../src/client/CostTimeline.tsx'
import type { Charge } from '../src/client/cost-report.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = makeTranslate(en)
const main = SessionId('main')
const side = SessionId('side')
const BASE = 1_700_000_000_000

const makeCharge = (
  seq: number,
  origin: SpendOrigin,
  over: Partial<SpendRequest> = {},
): Charge => ({
  sessionId: origin === 'main' ? main : side,
  billingId: main,
  origin,
  seq,
  time: BASE + seq * 10_000,
  kind: 'answer',
  turn: seq,
  step: 1,
  provider: 'official',
  model: 'deepseek-reasoner',
  input: 100,
  cacheRead: 200,
  cacheWrite: 0,
  output: 50,
  searches: 0,
  firstTokenMs: 300,
  durationMs: 1_500,
  parts: { input: 1_000, cacheRead: 1_000, cacheWrite: 0, output: 2_000, search: 0 },
  cost: 4_000,
  ...over,
})

it('renders empty state and ignores pointer drag when no charges exist in the tier', () => {
  const change = vi.fn()
  render(
    <CostTimeline
      rows={[]}
      tierSpan={{ from: BASE, to: BASE + 100_000 }}
      range={{ tier: 'all', start: 0, end: 100 }}
      change={change}
      t={t}
    />,
  )
  expect(screen.getByText(t('cost.widgetEmpty'))).toBeTruthy()
  const track = screen.getByRole('region', { name: t('cost.timeline') })
  fireEvent.pointerDown(track, { pointerId: 1, button: 0, clientX: 20 })
  fireEvent.pointerMove(track, { pointerId: 1, clientX: 80 })
  fireEvent.pointerUp(track, { pointerId: 1, clientX: 80 })
  expect(change).not.toHaveBeenCalled()
})

it('plots packed three-lane blocks with turn boundaries, shows hover details, brushes range, and resets via double-click or Escape', () => {
  const rows: Charge[] = [
    makeCharge(1, 'main', { time: BASE + 10_000, turn: 1, firstTokenMs: 250, durationMs: 1_200 }),
    makeCharge(2, 'side', {
      time: BASE + 25_000,
      turn: 1,
      durationMs: 500,
      model: null,
      provider: 'custom',
      input: null,
      cacheRead: null,
      cacheWrite: null,
      output: 80,
    }),
    makeCharge(3, 'btw', {
      time: BASE + 40_000,
      turn: 2,
      durationMs: null,
      firstTokenMs: null,
      output: null,
      input: null,
      cacheRead: null,
      cacheWrite: null,
      model: null,
      provider: null,
      cost: null,
      parts: null,
    }),
    makeCharge(4, 'main', { time: BASE + 60_000, turn: 2, kind: 'search', durationMs: 800, firstTokenMs: null }),
    makeCharge(5, 'main', { time: BASE + 75_000, turn: 3, kind: 'answer', durationMs: 1_400, firstTokenMs: 300 }),
    makeCharge(6, 'main', { time: BASE + 90_000, turn: null, kind: 'title', durationMs: 300, firstTokenMs: null }),
  ]
  const change = vi.fn()
  const view = render(
    <CostTimeline
      rows={rows}
      tierSpan={{ from: BASE, to: BASE + 100_000 }}
      range={{ tier: 'all', start: 0, end: 100 }}
      change={change}
      t={t}
    />,
  )
  expect(view.container.querySelectorAll('[data-lane="0"]')).toHaveLength(2)
  expect(view.container.querySelectorAll('[data-lane="1"]')).toHaveLength(2)
  expect(view.container.querySelectorAll('[data-lane="2"]')).toHaveLength(2)
  expect(view.container.querySelectorAll('[data-has-ttft="true"]')).toHaveLength(2)

  const track = screen.getByRole('region', { name: t('cost.timeline') })
  // Zero-width fallback before layout measurement.
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 0, 50))
  fireEvent.pointerMove(track, { pointerId: 1, clientX: 10 })
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 50))

  // Hover left span (main with TTFT and >1s duration).
  fireEvent.pointerMove(track, { pointerId: 1, clientX: 16 })
  expect(screen.getByRole('status').textContent).toContain('deepseek-reasoner')
  expect(screen.getByRole('status').textContent).toContain('1.2s')

  // Hover side span with partial token fields (only output reported, custom provider fallback).
  fireEvent.pointerMove(track, { pointerId: 1, clientX: 52 })
  expect(screen.getByRole('status').textContent).toContain('custom')
  expect(screen.getByRole('status').textContent).toContain('80')

  // Hover btw unpriced span with missing provider/model/tokens.
  fireEvent.pointerMove(track, { pointerId: 1, clientX: 80 })
  expect(screen.getByRole('status').textContent).toContain(t('cost.btw'))
  expect(screen.getByRole('status').textContent).toContain(t('cost.unpriced'))

  // Hover right-side span (>65% flips tooltip alignment to right edge) and short ms duration.
  fireEvent.pointerMove(track, { pointerId: 1, clientX: 192 })
  expect(screen.getByRole('status').textContent).toContain('300')
  expect(screen.getByRole('status').getAttribute('style')).toContain('right:')

  // Hover away clears tooltip.
  fireEvent.pointerLeave(track)
  expect(screen.queryByRole('status')).toBeNull()

  // Non-primary button does not start a brush drag; drag cancel does not commit.
  track.setPointerCapture = vi.fn()
  fireEvent.pointerDown(track, { pointerId: 2, button: 2, clientX: 20 })
  fireEvent.pointerDown(track, { pointerId: 3, button: 0, clientX: 20 })
  fireEvent.pointerMove(track, { pointerId: 3, clientX: 90 })
  fireEvent.pointerCancel(track, { pointerId: 3, clientX: 90 })
  expect(change).not.toHaveBeenCalled()

  // Click without dragging does not commit.
  fireEvent.pointerDown(track, { pointerId: 4, button: 0, clientX: 40 })
  fireEvent.pointerUp(track, { pointerId: 4, clientX: 40 })
  expect(change).not.toHaveBeenCalled()

  // Primary drag over packed spans commits the corresponding wall-clock range.
  fireEvent.pointerDown(track, { pointerId: 5, button: 0, clientX: 52 })
  fireEvent.pointerMove(track, { pointerId: 5, clientX: 120 })
  fireEvent.pointerUp(track, { pointerId: 5, clientX: 120 })
  expect(change).toHaveBeenCalledWith({ tier: 'all', start: 24, end: 60 })

  // Double-click and Escape are no-ops when full range is already active.
  change.mockClear()
  fireEvent.doubleClick(track)
  fireEvent.keyDown(track, { key: 'Escape' })
  expect(change).not.toHaveBeenCalled()

  // Narrowed range highlights inside spans, dims outside spans, and resets on double-click / Escape.
  view.rerender(
    <CostTimeline
      rows={rows}
      tierSpan={{ from: BASE, to: BASE + 100_000 }}
      range={{ tier: 'all', start: 20, end: 70 }}
      change={change}
      t={t}
    />,
  )
  expect(view.container.querySelectorAll('[data-selected="false"]').length).toBeGreaterThan(0)
  fireEvent.doubleClick(track)
  expect(change).toHaveBeenCalledWith({ tier: 'all', start: 0, end: 100 })
  change.mockClear()
  fireEvent.keyDown(track, { key: 'Escape' })
  expect(change).toHaveBeenCalledWith({ tier: 'all', start: 0, end: 100 })
  change.mockClear()
  fireEvent.keyDown(track, { key: 'Enter' })
  expect(change).not.toHaveBeenCalled()

  // Short session (< 6 requests) with no durations uses default weight and ignores trailing empty brush.
  view.rerender(
    <CostTimeline
      rows={[makeCharge(1, 'main', { time: BASE + 10_000, durationMs: null, firstTokenMs: null })]}
      tierSpan={{ from: BASE, to: BASE + 100_000 }}
      range={{ tier: 'all', start: 50, end: 80 }}
      change={change}
      t={t}
    />,
  )
  fireEvent.pointerDown(track, { pointerId: 6, button: 0, clientX: 160 })
  fireEvent.pointerMove(track, { pointerId: 6, clientX: 195 })
  fireEvent.pointerUp(track, { pointerId: 6, clientX: 195 })
  expect(change).not.toHaveBeenCalled()
})

it('announces the first read in place of the empty text', () => {
  const props = { rows: [], tierSpan: { from: BASE, to: BASE + 100_000 }, range: { tier: 'all' as const, start: 0, end: 100 }, change: vi.fn(), t }
  const view = render(<CostTimeline {...props} loading={t('cost.loadingRows', { count: 500 })} />)
  expect(screen.getByRole('status').textContent).toBe(t('cost.loadingRows', { count: 500 }))
  expect(screen.queryByText(t('cost.widgetEmpty'))).toBeNull()
  view.rerender(<CostTimeline {...props} />)
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.getByText(t('cost.widgetEmpty'))).toBeTruthy()
})

it('merges a long history into a bounded number of blocks while every request stays reachable', () => {
  const rows = Array.from({ length: 4_000 }, (_, index) => makeCharge(index + 1, index % 10 === 0 ? 'side' : 'main', { model: `model-${String(index)}` }))
  const span = { from: BASE, to: BASE + 40_010_000 }
  const change = vi.fn()
  const view = render(<CostTimeline rows={rows} tierSpan={span} range={{ tier: 'all', start: 0, end: 100 }} change={change} t={t} />)
  const blocks = view.container.querySelectorAll('[data-lane]')
  expect(blocks.length).toBeGreaterThan(360)
  expect(blocks.length).toBeLessThanOrEqual(360 * 3)
  const track = screen.getByRole('region', { name: t('cost.timeline') })
  track.setPointerCapture = vi.fn()
  vi.spyOn(track, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 4_000, 50))
  for (const position of [0, 1, 1_777, 3_999]) {
    fireEvent.pointerMove(track, { pointerId: 1, clientX: position + 0.5 })
    expect(screen.getByRole('status').textContent).toContain(`· model-${String(position)}·`)
  }
  // Pointer input draws over the blocks and leaves them in place.
  expect(view.container.querySelectorAll('[data-hovered]')).toHaveLength(1)
  fireEvent.pointerDown(track, { pointerId: 2, button: 0, clientX: 1_000 })
  fireEvent.pointerMove(track, { pointerId: 2, clientX: 2_000 })
  expect(view.container.querySelector('[data-brushing]')).toBeTruthy()
  expect(blocks[0]?.isConnected).toBe(true)
  fireEvent.pointerUp(track, { pointerId: 2, clientX: 2_000 })
  expect(change).toHaveBeenCalledWith({ tier: 'all', start: 24, end: 51 })
  view.rerender(<CostTimeline rows={rows} tierSpan={span} range={{ tier: 'all', start: 25, end: 50 }} change={change} t={t} />)
  const selected = view.container.querySelectorAll('[data-lane][data-selected="true"]:not([data-hovered])').length
  expect(selected / blocks.length).toBeCloseTo(0.25, 1)
})
