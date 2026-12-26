// @vitest-environment jsdom
import { contextMenuHook, responsiveHooks, themeHooks } from '@deepseek-ai/dsh-client-test-runtime'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { allowAllAccess, bindSnapshotSelector, RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import { Context } from '@deepseek-ai/cordis'
import { SettingsSchemaService } from '@deepseek-ai/dsh-client-ui-settings/src/client/schema.ts'
import { SettingsDescribeMirror } from '@deepseek-ai/dsh-client-ui-settings/src/client/settings-mirror.ts'
import { ConfigFormController } from '@deepseek-ai/dsh-client-ui-settings/src/client/config-form.ts'

// Every fixture carries the resource hook the resources plugin merges into GlobalStandardProps.
const useResource = (() => ({ status: 'none' as const, value: undefined, failure: undefined, reload: () => {} })) as GlobalStandardProps['useResource']
const usePanelInfo: GlobalStandardProps['usePanelInfo'] = selector => selector({ activePanelId: null })

/** Stateless schema service for scope construction in this jsdom fixture. */
const schemaService = new SettingsSchemaService(new Context())
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ModelsSettingsState, ProviderRow } from '../src/client/store.ts'
import { WelcomeNotice } from '../src/client/WelcomeNotice.tsx'
import type { WelcomeNoticeProps } from '../src/client/WelcomeNotice.tsx'
import { decodeWelcomeSection, WelcomeNoticeStore } from '../src/client/welcome-store.ts'
import type { WelcomeSection } from '../src/client/welcome-store.ts'
import { en, zh } from '../src/client/locales.ts'
import {
  WELCOME_NOTICE_ACK_FIELD, WELCOME_NOTICE_SETTINGS_NAMESPACE,
  WELCOME_NOTICE_VERSION,
} from '../src/onboarding-copy.ts'

const WELCOME_NOTICE_COPY = {
  en: { title: en.welcomeTitle, body: en.welcomeBody, continueLabel: en.welcomeContinue },
  zh: { title: zh.welcomeTitle, body: zh.welcomeBody, continueLabel: zh.welcomeContinue },
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  document.getElementById('root')?.remove()
})

/** The settings namespace answers over the Remote carrier, which has no envelope. */
function remoteAnswer<T>(value: T) {
  return { ok: true as const, value }
}

function welcomeView(value: unknown, revision = 0) {
  return {
    ns: WELCOME_NOTICE_SETTINGS_NAMESPACE,
    schema: {},
    value,
    base: {},
    user: {},
    autoGenerate: true, applies: 'live' as const,
    secrets: [],
    revision,
  }
}

type AttentionSnapshot = Parameters<Parameters<WelcomeNoticeProps['useSessionStatus']>[0]>[0]
const noAttention: AttentionSnapshot = new Map()
const useSessionStatus: WelcomeNoticeProps['useSessionStatus'] = selector => selector(noAttention)

function model(provider: string, key: boolean | undefined): ProviderRow {
  return {
    entry: { provider, displayName: provider, settingsNs: 'llm-deepseek', settingsPath: [], active: true },
    configured: true, removable: false, adapterNs: 'llm-deepseek',
    apiKeyEnv: key === undefined ? undefined : 'API_KEY',
    credential: key === undefined ? undefined : { configured: key, writable: true },
  }
}

function mount(
  version?: string,
  mutateImpl: () => Promise<unknown> = () =>
    Promise.resolve(remoteAnswer(welcomeView({ [WELCOME_NOTICE_ACK_FIELD]: WELCOME_NOTICE_VERSION }, 1))),
  desktop = false,
  rows: ProviderRow[] = [model('deepseek-official', true)],
) {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const appRoot = document.createElement('div')
  appRoot.id = 'root'
  document.body.append(appRoot)
  const mutate = vi.fn(mutateImpl)
  const api = {
    settings: {
      describe: () => Promise.resolve(remoteAnswer({
        writable: true,
        hasDocument: false,
        namespaces: [welcomeView(version === undefined ? {} : { [WELCOME_NOTICE_ACK_FIELD]: version })],
      })),
      mutate,
    },
  }
  const ctx = { remote: api } as never
  const mirror = new SettingsDescribeMirror(ctx)
  const scope = new ConfigFormController<WelcomeSection>(
    ctx,
    { namespace: WELCOME_NOTICE_SETTINGS_NAMESPACE, decode: decodeWelcomeSection },
    mirror,
    schemaService,
  )
  const controller = new WelcomeNoticeStore(scope, desktop ? scope : undefined)
  void mirror.load()
  const complete = vi.fn()
  const unusedHook = (() => { throw new Error('unused standard hook') }) as never
  const signedIn = createSnapshotStore(false)
  const showLogin = vi.fn(() => true)
  const loadModels = vi.fn(async () => {})
  const models = createSnapshotStore<ModelsSettingsState>({
    status: 'ready', error: null, credentialError: null, writable: true, rows, namespaces: new Map(),
  })
  const props: WelcomeNoticeProps = {
    useSignedIn: bindSnapshotSelector(signedIn),
    showLogin, loadModels, useModels: bindSnapshotSelector(models),
    stepId: 'welcome-notice',
    complete,
    openSection: vi.fn(),
    useSessions: unusedHook,
    useSessionStatus,
    usePanelInfo, useSessionRetainInfo: () => undefined, useResource,
    useWorkspaces: unusedHook,
    ...responsiveHooks(),
    ...allowAllAccess,
    useContextMenu: contextMenuHook(),
    ...responsiveHooks(), ...themeHooks(),
    controller,
    useWelcome: bindSnapshotSelector(controller.store),
    t: key => zh[key],
  }
  return { ...render(<WelcomeNotice {...props} />), complete, controller, mirror, mutate, appRoot, showLogin, models, signedIn }
}

describe('WelcomeNotice', () => {
  it('uses the exact owner copy in both GUI locales', () => {
    expect(WELCOME_NOTICE_COPY.en).toEqual({
      title: 'DeepSeek Harness Uncensored',
      body: 'Explore the Unknown, More Freely',
      continueLabel: 'Start',
    })
    expect(WELCOME_NOTICE_COPY.zh.continueLabel).toBe('开始')
    expect(en.welcomeBody).toBe(WELCOME_NOTICE_COPY.en.body)
    expect(zh.welcomeBody).toBe(WELCOME_NOTICE_COPY.zh.body)
  })

  it('renders one blocking modal action and focuses the title', async () => {
    const h = mount()
    const dialog = await screen.findByRole('dialog', { name: WELCOME_NOTICE_COPY.zh.title })
    for (const paragraph of WELCOME_NOTICE_COPY.zh.body.split('\n\n')) {
      expect(screen.getByText(paragraph, { exact: true })).toBeTruthy()
    }
    expect(dialog.querySelectorAll('p')).toHaveLength(1)
    expect(dialog.querySelectorAll('button')).toHaveLength(1)
    expect(dialog.querySelector('[data-welcome-scene]')).toBeTruthy()
    expect(screen.getByRole('button', { name: WELCOME_NOTICE_COPY.zh.continueLabel })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: WELCOME_NOTICE_COPY.zh.title }))
    expect(h.appRoot.inert).toBe(true)

    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(document.querySelector('[class*="mask"]')!)
    expect(h.complete).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('offers login on an unconfigured installation and opens it after acknowledgement', async () => {
    vi.stubEnv('DSH_CLIENT_FORK_VERSION', '2026.12.19.0')
    const h = mount(undefined, undefined, false, [model('deepseek-official', false)])
    const action = await screen.findByRole('button', { name: '登录' })
    expect(screen.queryByText('2026.12.19.0')).toBeNull()
    expect(h.showLogin).not.toHaveBeenCalled()
    fireEvent.click(action)
    await waitFor(() => { expect(h.showLogin).toHaveBeenCalledOnce() })
    expect(h.complete).toHaveBeenCalledOnce()
    expect(h.mutate).toHaveBeenCalledOnce()
  })

  it.each([
    { ...model('deepseek-account', undefined), accountAvailable: true },
    model('third-party', true), model('local', undefined),
  ])('retains Start for an available $entry.provider route', async (row) => {
    const h = mount(undefined, undefined, false, [model('deepseek-official', false), row])
    fireEvent.click(await screen.findByRole('button', { name: '开始' }))
    await waitFor(() => { expect(h.complete).toHaveBeenCalledOnce() })
    expect(h.showLogin).not.toHaveBeenCalled()
  })

  it('keeps Start after account sign-in even when the model catalog has no account route', async () => {
    const h = mount(undefined, undefined, false, [model('deepseek-official', false)])
    await screen.findByRole('button', { name: '登录' })
    act(() => { h.signedIn.set(true) })
    fireEvent.click(screen.getByRole('button', { name: '开始' }))
    await waitFor(() => { expect(h.complete).toHaveBeenCalledOnce() })
    expect(h.showLogin).not.toHaveBeenCalled()
  })

  it('requires a fresh acknowledgement after the 0.1 notice', async () => {
    const h = mount('2026-08-13.1')
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: WELCOME_NOTICE_COPY.zh.continueLabel }))
    await act(async () => { await Promise.resolve() })
    expect(h.mutate).toHaveBeenCalledOnce()
    expect(h.complete).toHaveBeenCalledOnce()
  })

  it('skips itself when this exact version was already acknowledged', async () => {
    const h = mount(WELCOME_NOTICE_VERSION)
    await act(async () => {
      await h.mirror.load()
      await h.controller.load()
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(h.complete).toHaveBeenCalledOnce()
  })

  it('records the desktop upgrade once and keeps Start available until activated', async () => {
    vi.stubEnv('DSH_CLIENT_FORK_VERSION', '2026.12.15.2')
    const h = mount(WELCOME_NOTICE_VERSION, async () => remoteAnswer(welcomeView({
      [WELCOME_NOTICE_ACK_FIELD]: 'dshu/2026.12.15.2',
    }, 1)), true)
    const action = await screen.findByRole('button', { name: '开始' })
    await waitFor(() => { expect(h.controller.store.getSnapshot().acknowledged).toBe(true) })
    expect(h.complete).not.toHaveBeenCalled()
    expect(action.hasAttribute('disabled')).toBe(false)
    fireEvent.click(action)
    await waitFor(() => { expect(h.complete).toHaveBeenCalledOnce() })
    expect(h.mutate).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps the sole action disabled while saving and reports a refused write', async () => {
    let resolveWrite!: (value: unknown) => void
    const write = new Promise<unknown>((resolve) => { resolveWrite = resolve })
    const h = mount(undefined, () => write)
    await screen.findByRole('dialog')
    const action = screen.getByRole<HTMLButtonElement>('button', { name: WELCOME_NOTICE_COPY.zh.continueLabel })
    fireEvent.click(action)
    expect(action.disabled).toBe(true)
    resolveWrite({
      ok: false,
      error: new RemoteError('settings/rejected', 'read only', { ns: WELCOME_NOTICE_SETTINGS_NAMESPACE }),
    })
    expect((await screen.findByRole('alert')).textContent).toBe(zh.welcomeError)
    expect(h.complete).not.toHaveBeenCalled()
    fireEvent.click(action)
    expect(h.complete).toHaveBeenCalledOnce()
    expect(h.mutate).toHaveBeenCalledOnce()
  })
})
