// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {
  SecurityEntryChallenge, SecurityEntryChallengeId,
} from '@deepseek-ai/dsh-agent-preset-registry/types'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { SecurityEntryDialog, type SecurityEntryDialogProps } from '../src/client/SecurityEntryDialog.tsx'
import type { SecurityEntrySnapshot } from '../src/client/security-entry-controller.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const session = SessionId('session-security-dialog')
const DECLARATION = '我确认已获得授权，并将严格遵守授权范围'

function translate(key: keyof typeof en, params?: Record<string, unknown>): string {
  const template = en[key]
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => name in params ? String(params[name]) : match)
}

function challenge(): SecurityEntryChallenge {
  return { id: 'challenge-dialog' as SecurityEntryChallengeId, waitMs: 10_000, declaration: DECLARATION }
}

function view(snapshot: Partial<SecurityEntrySnapshot>) {
  const store = createSnapshotStore<SecurityEntrySnapshot>({
    status: 'ready', required: true, preset: 'security', acknowledged: false, dialog: null, ...snapshot,
  })
  const actions = { confirm: vi.fn(), cancel: vi.fn(), retry: vi.fn() }
  const props = {
    ...actions,
    useSecurityEntry: bindSnapshotSelector(store),
    t: translate,
  } as SecurityEntryDialogProps
  render(<SecurityEntryDialog {...props} />)
  return actions
}

describe('Security entry dialog', () => {
  it('renders the responsibility, scope and countdown', () => {
    view({ dialog: { sessionId: session, challenge: challenge(), remaining: 10, busy: false, error: null } })
    expect(screen.getByText(en['securityEntry.title'])).toBeTruthy()
    expect(screen.getByText(en['securityEntry.responsibility'])).toBeTruthy()
    expect(screen.getByText(en['securityEntry.scope'])).toBeTruthy()
    expect(screen.getByPlaceholderText(DECLARATION)).toBeTruthy()
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: en['securityEntry.declarationLabel'] })).toBeTruthy()
    const confirm = screen.getByRole<HTMLButtonElement>('button', { name: en['securityEntry.countdown'].replace('{seconds}', '10') })
    expect(confirm.disabled).toBe(true)
    expect(screen.queryByRole('button', { name: en['securityEntry.retry'] })).toBeNull()
  })

  it('shows progress and errors and accepts equivalent character widths', () => {
    const actions = view({ dialog: { sessionId: session, challenge: challenge(), remaining: 0, busy: false, error: null } })
    const input = screen.getByRole<HTMLTextAreaElement>('textbox', { name: en['securityEntry.declarationLabel'] })
    const confirm = screen.getByRole<HTMLButtonElement>('button', { name: en['securityEntry.confirm'] })
    expect(confirm.disabled).toBe(true)
    fireEvent.change(input, { target: { value: '我确认' } })
    expect(input.dataset.state).toBe('progress')
    expect(screen.getByText(DECLARATION.slice(3)).getAttribute('aria-hidden')).toBe('true')
    fireEvent.change(input, { target: { value: 'wrong' } })
    expect(confirm.disabled).toBe(true)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    fireEvent.change(input, { target: { value: DECLARATION.replace('，', ',') } })
    expect(input.dataset.state).toBe('progress')
    fireEvent.compositionStart(input)
    expect(confirm.disabled).toBe(true)
    fireEvent.compositionEnd(input)
    expect(confirm.disabled).toBe(false)
    fireEvent.click(confirm)
    expect(actions.confirm).toHaveBeenCalledExactlyOnceWith(DECLARATION.replace('，', ','))
  })

  it('requires an acknowledgement after the countdown without a settings shortcut', () => {
    view({ dialog: { sessionId: session, challenge: challenge(), remaining: 0, busy: false, error: null } })
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en['securityEntry.confirm'] }).disabled).toBe(true)
    expect(screen.queryByText(/protection/i)).toBeNull()
    expect(screen.queryByRole('button', { name: /settings/i })).toBeNull()
  })

  it('keeps declaration errors visible while the confirm action stays available', () => {
    view({ dialog: { sessionId: session, challenge: challenge(), remaining: 0, busy: false, error: 'declaration' } })
    expect(screen.getByRole('alert').textContent).toBe(en['securityEntry.error.declaration'])
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en['securityEntry.confirm'] }).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: en['securityEntry.retry'] })).toBeNull()
  })

  it('offers retry when the challenge is absent', () => {
    const actions = view({ dialog: { sessionId: session, challenge: null, remaining: 0, busy: false, error: 'expired' } })
    expect(screen.getByRole('alert').textContent).toBe(en['securityEntry.error.expired'])
    fireEvent.click(screen.getByRole('button', { name: en['securityEntry.retry'] }))
    expect(actions.retry).toHaveBeenCalledOnce()
  })

  it('cancels from the footer and keeps disabled actions while submitting', () => {
    const actions = view({ dialog: { sessionId: session, challenge: challenge(), remaining: 0, busy: true, error: null } })
    const cancel = screen.getByRole<HTMLButtonElement>('button', { name: en['securityEntry.cancel'] })
    const confirm = screen.getByRole<HTMLButtonElement>('button', { name: en['securityEntry.confirm'] })
    expect(cancel.disabled).toBe(true)
    expect(confirm.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: en['close'] }))
    expect(actions.cancel).not.toHaveBeenCalled()
    actions.cancel.mockClear()
    fireEvent.click(cancel)
    expect(actions.cancel).not.toHaveBeenCalled()
  })

  it('renders nothing while no dialog is open', () => {
    view({ dialog: null })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows the loading state before the challenge arrives', () => {
    view({ dialog: { sessionId: session, challenge: null, remaining: 0, busy: true, error: null } })
    expect(screen.getByText(en['securityEntry.loading'])).toBeTruthy()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en['securityEntry.retry'] }).disabled).toBe(true)
  })

  it('closes through the dialog control when idle', () => {
    const actions = view({ dialog: { sessionId: session, challenge: challenge(), remaining: 3, busy: false, error: null } })
    fireEvent.click(screen.getByRole('button', { name: en['close'] }))
    expect(actions.cancel).toHaveBeenCalledOnce()
  })

  it('shows the retry hint when a non-busy dialog has no challenge', () => {
    view({ dialog: { sessionId: session, challenge: null, remaining: 0, busy: false, error: 'failed' } })
    expect(screen.getByText(en['securityEntry.retryHint'])).toBeTruthy()
    expect(screen.getByRole('button', { name: en['securityEntry.retry'] })).toBeTruthy()
  })

  it('keeps the modal mounted when the challenge arrives and resets typed input on a new challenge id', () => {
    const store = createSnapshotStore<SecurityEntrySnapshot>({
      status: 'ready', required: true, preset: 'security', acknowledged: false,
      dialog: { sessionId: session, challenge: null, remaining: 0, busy: true, error: null },
    })
    const props = {
      confirm: vi.fn(), cancel: vi.fn(), retry: vi.fn(),
      useSecurityEntry: bindSnapshotSelector(store),
      t: translate,
    } as SecurityEntryDialogProps
    render(<SecurityEntryDialog {...props} />)
    const dialogEl = screen.getByRole('dialog')
    act(() => {
      store.set({
        ...store.getSnapshot(),
        dialog: { sessionId: session, challenge: challenge(), remaining: 0, busy: false, error: null },
      })
    })
    expect(screen.getByRole('dialog')).toBe(dialogEl)
    const input = screen.getByRole<HTMLTextAreaElement>('textbox', { name: en['securityEntry.declarationLabel'] })
    fireEvent.change(input, { target: { value: '我确认' } })
    expect(input.value).toBe('我确认')
    act(() => {
      store.set({
        ...store.getSnapshot(),
        dialog: {
          sessionId: session,
          challenge: { id: 'challenge-second' as SecurityEntryChallengeId, waitMs: 10_000, declaration: DECLARATION },
          remaining: 0, busy: false, error: null,
        },
      })
    })
    expect(screen.getByRole('dialog')).toBe(dialogEl)
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: en['securityEntry.declarationLabel'] }).value).toBe('')
  })
})
