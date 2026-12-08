// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { allowAllAccess, bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { en as commonEn } from '@deepseek-ai/dsh-client-locale/src/locales/en.ts'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { NewConversationDefaultSetting } from '../src/client/NewConversationDefault.tsx'
import type { NewConversationDefaultState } from '../src/client/new-conversation-default-controller.ts'
import { en } from '../src/client/locales.ts'
import { unreadGlobalProps } from './component-fixture.client.ts'

afterEach(cleanup)

const translate = makeTranslate({ ...commonEn, ...en })

const READY: NewConversationDefaultState = {
  status: 'ready', mode: 'always-default', writable: true, saving: false, failed: false,
}

type SettingProps = Parameters<typeof NewConversationDefaultSetting>[0]

function injected(state: Partial<NewConversationDefaultState> = {}) {
  const store = createSnapshotStore<NewConversationDefaultState>({ ...READY, ...state })
  const actions = {
    loadNewConversationDefault: vi.fn(async () => {}),
    saveNewConversationDefault: vi.fn(async () => {}),
  }
  const props: SettingProps = {
    ...unreadGlobalProps,
    ...actions,
    ...allowAllAccess,
    useNewConversationDefault: bindSnapshotSelector(store),
    t: translate,
  }
  return { actions, store, renderSetting: () => render(<NewConversationDefaultSetting {...props} />) }
}

describe('new-conversation default setting', () => {
  it('shows the committed tier and reads it on mount', () => {
    const { actions, renderSetting } = injected({ mode: 'last-conversation' })
    renderSetting()
    expect(screen.getByText(en['newConversation.title'])).toBeTruthy()
    expect(screen.getByText(en['newConversation.hint'])).toBeTruthy()
    expect(screen.getByRole('button', { name: en['newConversation.lastGlobal'] })).toBeTruthy()
    expect(actions.loadNewConversationDefault).toHaveBeenCalledOnce()
  })

  it('offers the three tiers and requests the one the person picked', () => {
    const { actions, renderSetting } = injected()
    renderSetting()
    fireEvent.click(screen.getByRole('button', { name: en['newConversation.always'] }))
    expect(screen.getByText(en['newConversation.lastProject'])).toBeTruthy()
    fireEvent.click(screen.getByText(en['newConversation.lastProject']))
    expect(actions.saveNewConversationDefault).toHaveBeenCalledExactlyOnceWith('last-conversation-in-workspace')
  })

  it('locks the selector while a read or a write is pending', () => {
    const loading = injected({ status: 'loading', writable: false })
    loading.renderSetting()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en['newConversation.always'] }).disabled).toBe(true)
    cleanup()

    const saving = injected({ saving: true })
    saving.renderSetting()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en['newConversation.always'] }).disabled).toBe(true)
  })

  it('announces a failed read and a refused write', () => {
    const failed = injected({ status: 'error', writable: false })
    failed.renderSetting()
    expect(screen.getByRole('alert').textContent).toBe(en['newConversation.loadFailed'])
    cleanup()

    const refused = injected({ failed: true })
    refused.renderSetting()
    expect(screen.getByRole('alert').textContent).toBe(en['newConversation.saveFailed'])
  })
})
