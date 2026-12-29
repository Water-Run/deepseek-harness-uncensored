// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { CostRange, fullRange } from '../src/client/CostRange.tsx'
import { CostSegments } from '../src/client/CostSegments.tsx'
import { CostTimeBar } from '../src/client/CostTimeBar.tsx'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = makeTranslate(en)
const NOW = Date.UTC(2026, 11, 24, 12, 0, 0)
const FULL = { tier: '7', start: 0, end: 100 }

it('offers every tier to the account and keeps only the narrowed tiers in a conversation', () => {
  const change = vi.fn()
  const account = render(<CostTimeBar range={FULL} session={false} now={NOW} change={change} t={t} />)
  expect(screen.getByRole('button', { name: t('balance.15') })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: t('balance.30') }))
  expect(change).toHaveBeenCalledWith({ tier: '30', start: 0, end: 100 })
  account.unmount()
  render(<CostTimeBar range={{ tier: '15', start: 0, end: 100 }} session now={NOW} change={change} t={t} />)
  expect(screen.queryByRole('button', { name: t('balance.15') })).toBeNull()
  expect(screen.getByRole('button', { name: t('cost.all') }).getAttribute('aria-pressed')).toBe('true')
})

it('moves one handle inside the tier and keeps the other', () => {
  const change = vi.fn()
  render(<CostTimeBar range={FULL} session={false} now={NOW} change={change} t={t} />)
  fireEvent.change(screen.getByRole('slider', { name: t('balance.start') }), { target: { value: '40' } })
  expect(change).toHaveBeenLastCalledWith({ tier: '7', start: 40, end: 100 })
  fireEvent.change(screen.getByRole('slider', { name: t('balance.end') }), { target: { value: '60' } })
  expect(change).toHaveBeenLastCalledWith({ tier: '7', start: 0, end: 60 })
})

it('reads the resolved window out in text and resets a narrowed selection', () => {
  const change = vi.fn()
  const { container, rerender } = render(<CostTimeBar range={FULL} session={false} now={NOW} change={change} t={t} />)
  const anchor = Math.floor(NOW / 60_000) * 60_000 - 7 * 86_400_000
  expect(container.querySelector('small')?.textContent)
    .toBe(`${new Date(anchor).toLocaleString()} – ${new Date(NOW).toLocaleString()}`)
  expect(screen.queryByRole('button', { name: t('cost.clearFilter') })).toBeNull()
  rerender(<CostTimeBar range={{ tier: '7', start: 20, end: 80 }} session={false} now={NOW} change={change} t={t} />)
  fireEvent.click(screen.getByRole('button', { name: t('cost.clearFilter') }))
  expect(change).toHaveBeenCalledWith({ tier: '7', start: 0, end: 100 })
})

it('keeps the two range handles apart and shifts the selection by dragging', () => {
  const change = vi.fn()
  const label = (position: number) => `${position}%`
  const view = render(<CostRange range={fullRange} label={label} change={change} t={t} />)
  const [from, to] = screen.getAllByRole('slider')
  fireEvent.change(from!, { target: { value: '100' } })
  expect(change).toHaveBeenLastCalledWith({ start: 99, end: 100 })
  fireEvent.change(to!, { target: { value: '0' } })
  expect(change).toHaveBeenLastCalledWith({ start: 0, end: 1 })

  view.rerender(<CostRange range={{ start: 20, end: 40 }} label={label} change={change} t={t} />)
  expect(from!.getAttribute('aria-valuetext')).toBe('20%')
  const selection = view.container.querySelector<HTMLElement>('[data-dragging]')!
  selection.setPointerCapture = vi.fn()
  vi.spyOn(selection.parentElement!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 28))
  fireEvent.pointerDown(selection, { pointerId: 1, button: 0, clientX: 50 })
  fireEvent.pointerMove(selection, { pointerId: 1, clientX: 80 })
  expect(change).toHaveBeenLastCalledWith({ start: 35, end: 55 })
  fireEvent.pointerMove(selection, { pointerId: 1, clientX: 900 })
  expect(change).toHaveBeenLastCalledWith({ start: 80, end: 100 })
  change.mockClear()
  fireEvent.pointerUp(selection, { pointerId: 1 })
  fireEvent.pointerMove(selection, { pointerId: 1, clientX: 60 })
  expect(change).not.toHaveBeenCalled()
})

it('keeps the chosen period pressed as the group selection changes', () => {
  const onChange = vi.fn()
  const { rerender } = render(<CostSegments value="all" label="Range" onChange={onChange} options={[
    { value: 'all', label: 'All' },
    { value: '7', label: '1 week' },
    { value: '30', label: '1 month' },
  ]} />)
  const group = screen.getByRole('group', { name: 'Range' })
  expect(group.querySelector('[aria-pressed=true]')?.textContent).toBe('All')
  fireEvent.click(screen.getByRole('button', { name: '1 month' }))
  expect(onChange).toHaveBeenCalledWith('30')
  rerender(<CostSegments value="30" label="Range" onChange={onChange} options={[
    { value: 'all', label: 'All' },
    { value: '7', label: '1 week' },
    { value: '30', label: '1 month' },
  ]} />)
  expect(group.querySelector('[aria-pressed=true]')?.textContent).toBe('1 month')
})
