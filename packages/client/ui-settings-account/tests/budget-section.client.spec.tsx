// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { BudgetFocus } from '../src/client/budget-focus.ts'
import { BudgetSection } from '../src/client/BudgetSection.tsx'
import { en } from '../src/client/locales.ts'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function mount(focus: BudgetFocus, reducedMotion = false) {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: reducedMotion })))
  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll
  const renderSlot = vi.fn((name: string) => <span data-testid={name} />)
  const props = {
    close: vi.fn(), renderSlot, useBudgetFocus: bindSnapshotSelector(focus.requests), takeBudgetFocus: focus.take,
    t: makeTranslate(en),
  } as Parameters<typeof BudgetSection>[0]
  render(<BudgetSection {...props} />)
  return { scroll, renderSlot }
}

it('consumes each focus request once', () => {
  const focus = new BudgetFocus()
  expect(focus.take()).toBe(false)
  focus.request()
  expect(focus.take()).toBe(true)
  expect(focus.take()).toBe(false)
})

it('renders the budget heading with billing actions, balance, and limits without scrolling unasked', () => {
  const { scroll, renderSlot } = mount(new BudgetFocus())
  expect(screen.getByRole('region', { name: en['budget.title'] })).toBeTruthy()
  expect(renderSlot).toHaveBeenCalledWith('settings.budget.account', {})
  expect(renderSlot).toHaveBeenCalledWith('settings.budget.item', { close: expect.any(Function) as () => void }, { only: 'balance' })
  expect(renderSlot).toHaveBeenCalledWith('settings.budget.item', { close: expect.any(Function) as () => void }, { only: 'spending' })
  expect(scroll).not.toHaveBeenCalled()
})

it('scrolls into view for a request made before it mounts and for one made while it is shown', () => {
  const focus = new BudgetFocus()
  focus.request()
  const { scroll } = mount(focus)
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start', behavior: 'smooth' })
  act(() => { focus.request() })
  expect(scroll).toHaveBeenCalledTimes(2)
})

it('jumps without animation under reduced motion', () => {
  const focus = new BudgetFocus()
  focus.request()
  const { scroll } = mount(focus, true)
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start', behavior: 'instant' })
})
