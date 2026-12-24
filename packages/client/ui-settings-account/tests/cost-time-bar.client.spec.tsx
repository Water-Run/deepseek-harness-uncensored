// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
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

it('reads the resolved window out in text', () => {
  const { container } = render(<CostTimeBar range={FULL} session={false} now={NOW} change={vi.fn()} t={t} />)
  const anchor = Math.floor(NOW / 60_000) * 60_000 - 7 * 86_400_000
  expect(container.querySelector('small')?.textContent)
    .toBe(`${new Date(anchor).toLocaleString()} – ${new Date(NOW).toLocaleString()}`)
})
