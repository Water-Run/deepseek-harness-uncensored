// @vitest-environment jsdom
/** The separate text dialog owns its keyboard, failures, admission fence and focus return. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { TextActionButton, TextActionDialog } from '../src/client/TextActionDialog.tsx'

afterEach(cleanup)

function Example({ submit }: { submit: () => Promise<string | undefined> }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  return <>
    <TextActionButton label="Ask" icon={null} disabled={false} onClick={() => { setOpen(true) }} />
    <TextActionDialog title="Separate question" description="Test" open={open}
      closeLabel="Close" cancelLabel="Cancel" submitLabel="Send" inputLabel="Question" failure="Try again"
      value={value} onChange={setValue} disabled={!value.trim()} onSubmit={submit}
      onDismiss={() => { setOpen(false) }} onSuccess={() => { setValue(''); setOpen(false) }}>
      <input aria-label="Option" />
    </TextActionDialog>
  </>
}

it('keeps draft and focus, suppresses duplicate submits, and blocks Escape until admission settles', async () => {
  const result = Promise.withResolvers<string | undefined>()
  const submit = vi.fn(() => result.promise)
  render(<Example submit={submit} />)
  const trigger = screen.getByRole('button', { name: 'Ask' })
  trigger.focus()
  fireEvent.click(trigger)
  const input = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Question' })
  const send = screen.getByRole<HTMLButtonElement>('button', { name: 'Send' })
  expect(document.activeElement).toBe(input)
  expect(send.disabled).toBe(true)
  fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true })
  fireEvent.change(input, { target: { value: '不清空我的草稿' } })
  for (const chord of [{}, { ctrlKey: true, isComposing: true }, { ctrlKey: true, keyCode: 229 },
    { ctrlKey: true, repeat: true }]) {
    fireEvent.keyDown(input, { key: 'Enter', ...chord })
  }
  expect(submit).not.toHaveBeenCalled()
  act(() => { send.click(); send.click() })
  expect(submit).toHaveBeenCalledOnce()
  expect(input.readOnly).toBe(true)
  expect(send.getAttribute('aria-busy')).toBe('true')
  fireEvent.keyDown(input, { key: 'Escape' })
  expect(screen.getByRole('dialog')).toBeTruthy()
  await act(async () => { result.resolve('Not accepted'); await result.promise })
  expect(screen.getByRole('alert').textContent).toBe('Not accepted')
  expect(input.value).toBe('不清空我的草稿')
  expect(send.disabled).toBe(false)
  fireEvent.keyDown(input, { key: 'Escape' })
  await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
  expect(document.activeElement).toBe(trigger)
})

it('retains text after a transport failure and closes only after confirmed success', async () => {
  const submit = vi.fn<() => Promise<string | undefined>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined)
  render(<Example submit={submit} />)
  fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
  const input = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Question' })
  fireEvent.change(input, { target: { value: 'original' } })
  fireEvent.keyDown(input, { key: 'Enter', metaKey: true })
  expect((await screen.findByRole('alert')).textContent).toBe('Try again')
  fireEvent.change(input, { target: { value: 'new' } })
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true })
  await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
  expect(submit).toHaveBeenCalledTimes(2)
})
