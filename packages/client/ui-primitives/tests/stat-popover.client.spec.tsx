// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { StatPopover } from '../src/client/StatPopover.tsx'

afterEach(cleanup)

it('opens details from a reading and releases focus on Escape or outside pointer', async () => {
  const onOpen = vi.fn()
  render(<StatPopover onOpen={onOpen} label="5h 98%" title="Spending limits" icon={<svg />}><button>Settings</button></StatPopover>)
  const trigger = screen.getByRole('button', { name: 'Spending limits: 5h 98%' })
  expect(trigger.title).toBe('Spending limits: 5h 98%')
  trigger.focus()
  fireEvent.click(trigger)
  await waitFor(() => { expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Settings' })) })
  expect(trigger.title).toBe('')
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
  expect(trigger.title).toBe('Spending limits: 5h 98%')
  fireEvent.click(trigger)
  await waitFor(() => { expect(screen.getByRole('dialog')).toBeTruthy() })
  fireEvent.click(trigger)
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(trigger)
  await waitFor(() => { expect(screen.getByRole('dialog')).toBeTruthy() })
  expect(onOpen).toHaveBeenCalledTimes(3)
  fireEvent.pointerDown(document.body)
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('returns focus to the reading when pointer activation leaves focus elsewhere', async () => {
  render(<>
    <input aria-label="Composer" />
    <StatPopover label="￥0.22" title="Conversation cost" icon={<svg />}><button>Details</button></StatPopover>
  </>)
  screen.getByRole('textbox', { name: 'Composer' }).focus()
  const trigger = screen.getByRole('button', { name: 'Conversation cost: ￥0.22' })
  fireEvent.click(trigger)
  await waitFor(() => { expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Details' })) })
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(trigger)
})

it('opens as a mobile bottom sheet on touch phones without floating anchor drift', () => {
  vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), {
    media: query,
    matches: query.includes('pointer: coarse'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  try {
    render(<StatPopover label="￥0.22" title="Conversation cost" icon={<svg />}><p>Details</p></StatPopover>)
    const trigger = screen.getByRole('button', { name: 'Conversation cost: ￥0.22' })
    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog', { name: 'Conversation cost' })
    expect(dialog.getAttribute('data-mobile-sheet-active')).toBe('true')
    expect(dialog.textContent).toContain('Details')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})
