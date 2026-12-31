// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { CostWidgetPlacement } from '@deepseek-ai/dsh-costs/types'
import { CostGrid } from '../src/client/CostGrid.tsx'
import { FIXED_COST_WIDGETS } from '../src/client/cost-widgets.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = makeTranslate(en)

it('renders the fixed curated widget grid without preset switcher, library, or card edit chrome', () => {
  const { container } = render(
    <CostGrid widgets={FIXED_COST_WIDGETS} render={placement => <span>body:{placement.id}</span>} t={t} />,
  )
  expect(screen.getAllByRole('article')).toHaveLength(FIXED_COST_WIDGETS.length)
  for (const placement of FIXED_COST_WIDGETS) {
    const frame = container.querySelector<HTMLElement>(`[data-widget-id='${placement.id}']`)
    expect(frame).not.toBeNull()
    expect(frame?.dataset.size).toBe(placement.size)
    expect(within(frame!).getByText(`body:${placement.id}`)).toBeTruthy()
  }
  // Fixed version omits library, preset switcher, size buttons, drag handles, and excluded quota/live cards.
  expect(screen.queryByRole('button', { name: t('cost.libraryOpen') })).toBeNull()
  expect(screen.queryByRole('button', { name: t('cost.removeWidget') })).toBeNull()
  expect(screen.queryByRole('button', { name: t('cost.sizeM') })).toBeNull()
  expect(screen.queryByRole('button', { name: t('cost.presetOverview') })).toBeNull()
  expect(container.querySelector('[data-widget-id="quota-usage"]')).toBeNull()
  expect(container.querySelector('[data-widget-id="reserved-settled"]')).toBeNull()
  expect(container.querySelector('[data-widget-id="live-rate"]')).toBeNull()
})

it('falls back to raw placement id when a custom widget id is not in the catalog', () => {
  const custom: readonly CostWidgetPlacement[] = [{ id: 'unknown-widget', size: 'M' }]
  render(<CostGrid widgets={custom} render={placement => <span>{placement.id}</span>} t={t} />)
  expect(screen.getByRole('heading', { name: 'unknown-widget' })).toBeTruthy()
})
