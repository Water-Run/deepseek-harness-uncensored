// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { MandatePanel } from '../src/client/MandatePanel.tsx'
import { en } from '../src/client/locales.ts'
import type { MandateField, MandateSnapshot } from '../src/client/contract.ts'

afterEach(cleanup)
const t = makeTranslate(en)

/** One namespace snapshot in the state a test needs. */
function snapshot(overrides: Partial<MandateSnapshot> = {}): MandateSnapshot {
  return {
    status: 'ready',
    value: { reaTools: false, seepKnowledge: false, payloadsKnowledge: false },
    writable: true,
    ...overrides,
  }
}

/** Render the panel with a recording write path. */
function view(modeId: string | undefined, state: MandateSnapshot, write = vi.fn(async (_field: MandateField, _value: boolean) => true)) {
  const result = render(<MandatePanel modeId={modeId} snapshot={state} setMandate={write} t={t} />)
  return { ...result, write }
}

it('renders nothing for a mode that owns no mandate', () => {
  expect(view('writing', snapshot()).container.textContent).toBe('')
  expect(view(undefined, snapshot()).container.textContent).toBe('')
})

it('renders nothing until the namespace is served and writable', () => {
  expect(view('reverse', snapshot({ status: 'loading' })).container.textContent).toBe('')
  expect(view('reverse', snapshot({ status: 'unavailable', value: undefined })).container.textContent).toBe('')
  expect(view('reverse', snapshot({ writable: false })).container.textContent).toBe('')
  expect(view('reverse', snapshot({ value: undefined })).container.textContent).toBe('')
})

it('writes the switch the operator flips', async () => {
  const { write } = view('reverse', snapshot({ value: { reaTools: false, seepKnowledge: true } }))
  fireEvent.click(screen.getByRole('switch', { name: en['mandate.seepKnowledge'] }))
  await waitFor(() => { expect(write).toHaveBeenCalledWith('seepKnowledge', false) })
  fireEvent.click(screen.getByRole('switch', { name: en['mandate.reaTools'] }))
  await waitFor(() => { expect(write).toHaveBeenCalledWith('reaTools', true) })
})

it('reports a refused write and a rejected write', async () => {
  const refused = view('security', snapshot(), vi.fn(async () => false))
  fireEvent.click(screen.getByRole('switch', { name: en['mandate.payloadsKnowledge'] }))
  expect((await screen.findByRole('alert')).textContent).toContain(en['mandate.refused'])
  refused.unmount()

  view('security', snapshot(), vi.fn(async () => { throw new Error('settings conflict') }))
  fireEvent.click(screen.getByRole('switch', { name: en['mandate.payloadsKnowledge'] }))
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('settings conflict')
})

it('keeps a settled write from touching an unmounted panel', async () => {
  let settle: ((accepted: boolean) => void) | undefined
  const pending = view('reverse', snapshot(), vi.fn(() => new Promise<boolean>((resolve) => { settle = resolve })))
  fireEvent.click(screen.getByRole('switch', { name: en['mandate.reaTools'] }))
  expect(screen.getByRole('switch', { name: en['mandate.reaTools'] }).getAttribute('aria-busy')).toBe('true')
  pending.unmount()
  settle?.(false)
  await Promise.resolve()
  expect(screen.queryByRole('alert')).toBeNull()
})
