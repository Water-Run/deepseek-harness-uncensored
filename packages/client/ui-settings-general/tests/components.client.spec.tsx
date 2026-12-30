// @vitest-environment jsdom
import type {} from '../src/client/index.ts'
import { contextMenuHook, responsiveHooks, themeHooks } from '@deepseek-ai/dsh-client-test-runtime'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { allowAllAccess, bindSnapshotSelector, RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { GeneralSectionComponentProps } from '../src/client/GeneralSection.tsx'
import { GeneralSection } from '../src/client/GeneralSection.tsx'
import { CloseLabel, HeaderContent, TriggerContent } from '../src/client/chrome.tsx'
import type { TriggerContentProps } from '../src/client/chrome.tsx'
import { SettingsDocumentAction, SettingsDocumentToast } from '../src/client/SettingsDocumentAction.tsx'
import { DesktopChannelRow, DesktopChannelToast } from '../src/client/DesktopChannelRow.tsx'
import { DesktopChannelSource } from '../src/client/desktop-channel-source.ts'
import type { DesktopChannelChangeResult, DesktopChannelState } from '../src/types.ts'
import { DeveloperToolsRow } from '../src/client/DeveloperToolsRow.tsx'
import { AndroidActionRow, AndroidSwitchRow, type AndroidSettingsState } from '../src/client/AndroidPanelRow.tsx'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SettingsDescribeMirror } from '@deepseek-ai/dsh-client-ui-settings/src/client/settings-mirror.ts'
import { SettingsDocumentStore } from '../src/client/settings-document-store.ts'

// Every fixture carries the resource hook the resources plugin merges into GlobalStandardProps.
const useResource = (() => ({ status: 'none' as const, value: undefined, failure: undefined, reload: () => {} })) as GlobalStandardProps['useResource']
const usePanelInfo: GlobalStandardProps['usePanelInfo'] = selector => selector({ activePanelId: null })

/** Store over a real mirror derived from the same scripted context. */
function derivedDocumentStore(remote: object) {
  const ctx = { remote } as never
  return new SettingsDocumentStore(ctx, new SettingsDescribeMirror(ctx))
}
import { en, zh } from '../src/client/locales.ts'
import { CurrentVersionRow } from '../src/client/CurrentVersionRow.tsx'
import { DesktopUpdateBadge } from '../src/client/DesktopUpdateIndicator.tsx'
import { HostReleasePrompt, type HostReleasePromptProps } from '../src/client/HostReleasePrompt.tsx'
import type { DesktopUpdateView } from '../src/types.ts'

afterEach(() => { cleanup(); vi.unstubAllEnvs() })

// The seat's key domain is settings ∪ common; the stub answers from the
// package dictionary and falls back to the key like the real chain.
const t: TriggerContentProps['t'] = (key, params) => {
  const raw = (en as Record<string, string>)[key] ?? key
  if (params === undefined) return raw
  return raw.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match))
}

// Global standard kit stubs: none of these components consume the hooks.
const unusedHook = (() => { throw new Error('unused by settings-general components') }) as never
type AttentionSnapshot = Parameters<Parameters<TriggerContentProps['useSessionStatus']>[0]>[0]
const noAttention: AttentionSnapshot = new Map()
const useSessionStatus: TriggerContentProps['useSessionStatus'] = selector => selector(noAttention)
const kit = {
  useSessions: unusedHook, useSessionStatus,
  usePanelInfo, useSessionRetainInfo: () => undefined, useResource, useWorkspaces: unusedHook,
  ...responsiveHooks(),
  ...allowAllAccess,
  useContextMenu: contextMenuHook(),
  ...responsiveHooks(),
  ...themeHooks(),
}

describe('Desktop collapsed update badge', () => {
  it('shows update and retry status and yields to connection feedback', () => {
    let state: DesktopUpdateView = { failed: false, opening: false }
    let connection: 'connected' | 'connecting' | 'disconnected' = 'connected'
    const props = { ...kit, t,
      useDesktopUpdate: (select => select(state)) as Parameters<typeof DesktopUpdateBadge>[0]['useDesktopUpdate'],
      useConnectionState: (select => select(connection)) as Parameters<typeof DesktopUpdateBadge>[0]['useConnectionState'],
    }
    const view = render(<DesktopUpdateBadge {...props} />)
    expect(screen.queryByRole('img')).toBeNull()
    state = { ...state, presentation: { phase: 'available', version: '1.0.1' } }
    view.rerender(<DesktopUpdateBadge {...props} />)
    expect(screen.getByRole('img', { name: en['desktop.update.available'] })).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    state = { ...state, failed: true }
    view.rerender(<DesktopUpdateBadge {...props} />)
    expect(screen.getByRole('img', { name: en['desktop.update.retry'] })).toBeTruthy()
    state = { failed: true, opening: false }
    view.rerender(<DesktopUpdateBadge {...props} />)
    expect(screen.getByRole('img', { name: en['desktop.update.retry'] })).toBeTruthy()
    state = { failed: false, opening: false, presentation: { phase: 'error', failure: 'install' } }
    view.rerender(<DesktopUpdateBadge {...props} />)
    expect(screen.getByRole('img', { name: en['desktop.update.retry'] })).toBeTruthy()
    state = { failed: false, opening: false, presentation: { phase: 'idle', configurationError: 'format' } }
    view.rerender(<DesktopUpdateBadge {...props} />)
    expect(screen.getByRole('img', { name: en['desktop.channel.unavailable'] })).toBeTruthy()
    state = { ...state, presentation: { phase: 'idle' } }
    view.rerender(<DesktopUpdateBadge {...props} />)
    expect(screen.queryByRole('img')).toBeNull()
    for (const value of ['connecting', 'disconnected'] as const) {
      connection = value
      view.rerender(<DesktopUpdateBadge {...props} />)
      expect(screen.queryByRole('img')).toBeNull()
    }
  })
})

it('shows Android switches and native actions once the device reports shell preferences', () => {
  const state = createSnapshotStore<AndroidSettingsState | null>(null)
  const setFullSwipe = vi.fn()
  const setWakeLock = vi.fn()
  const openStorage = vi.fn()
  const useAndroidSettings = bindSnapshotSelector(state)
  render(<>
    <AndroidSwitchRow
      {...kit}
      t={t}
      setting="fullSwipe"
      titleKey="android.fullSwipe"
      descriptionKey="android.fullSwipeDescription"
      useAndroidSettings={useAndroidSettings}
      setEnabled={setFullSwipe}
    />
    <AndroidSwitchRow
      {...kit}
      t={t}
      setting="wakeLock"
      titleKey="android.wakeLock"
      descriptionKey="android.wakeLockDescription"
      useAndroidSettings={useAndroidSettings}
      setEnabled={setWakeLock}
    />
    <AndroidActionRow
      {...kit}
      t={t}
      titleKey="android.storage"
      descriptionKey="android.storageDescription"
      actionLabelKey="android.manage"
      run={openStorage}
    />
  </>)
  fireEvent.click(screen.getByRole('button', { name: 'Manage' }))
  expect(openStorage).toHaveBeenCalledOnce()
  const swipe = screen.getByRole('switch', { name: en['android.fullSwipe'] })
  const wake = screen.getByRole('switch', { name: en['android.wakeLock'] })
  expect(swipe.hasAttribute('disabled')).toBe(true)
  expect(wake.hasAttribute('disabled')).toBe(true)
  act(() => { state.set({ fullSwipe: true, wakeLock: false, wakeLockAvailable: false }) })
  expect(swipe.hasAttribute('disabled')).toBe(false)
  expect(swipe.getAttribute('aria-checked')).toBe('true')
  expect(wake.hasAttribute('disabled')).toBe(true)
  fireEvent.click(swipe)
  expect(setFullSwipe).toHaveBeenCalledWith(false)
  act(() => { state.set({ fullSwipe: false, wakeLock: true, wakeLockAvailable: true }) })
  expect(swipe.getAttribute('aria-checked')).toBe('false')
  expect(wake.hasAttribute('disabled')).toBe(false)
  expect(wake.getAttribute('aria-checked')).toBe('true')
  fireEvent.click(wake)
  expect(setWakeLock).toHaveBeenCalledWith(false)
})

it('toggles developer tools using the accepted setting and disables duplicate writes', async () => {
  const state = createSnapshotStore(false)
  let finish!: () => void
  const setEnabled = vi.fn((enabled: boolean) => new Promise<void>((resolve) => {
    finish = () => { state.set(enabled); resolve() }
  }))
  render(<DeveloperToolsRow {...kit} t={t} useDeveloperTools={bindSnapshotSelector(state)} setEnabled={setEnabled} />)
  const toggle = screen.getByRole('switch', { name: 'Show coding view' })
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  fireEvent.click(toggle)
  expect(setEnabled).toHaveBeenCalledWith(true)
  expect(toggle.hasAttribute('disabled')).toBe(true)
  finish()
  await waitFor(() => { expect(toggle.getAttribute('aria-checked')).toBe('true') })
  expect(toggle.hasAttribute('disabled')).toBe(false)
})

describe('chrome content', () => {
  it('TriggerContent renders the icon with the label in the wide column', () => {
    const { container } = render(<TriggerContent {...kit} wide t={t} />)
    expect(container.querySelector('svg')).toBeTruthy()
    expect(screen.getByText('Settings')).toBeTruthy()
  })

  it('TriggerContent drops the label in the rail state', () => {
    const { container } = render(<TriggerContent {...kit} wide={false} t={t} />)
    expect(container.querySelector('svg')).toBeTruthy()
    expect(screen.queryByText('Settings')).toBeNull()
  })

  it('HeaderContent and CloseLabel render their translated text', () => {
    render(<HeaderContent {...kit} t={t} />)
    render(<CloseLabel {...kit} t={t} />)
    expect(screen.getByText('Settings')).toBeTruthy()
    expect(screen.getByText('Close')).toBeTruthy()
  })
})

describe('GeneralSection', () => {
  function mount() {
    const renderSlot = vi.fn(
      ((key: string) => <div data-testid={`slot-${key}`} />) as GeneralSectionComponentProps['renderSlot'],
    )
    const props: GeneralSectionComponentProps = { ...kit, renderSlot, close: vi.fn(), t }
    const view = render(<GeneralSection {...props} />)
    return { view, renderSlot }
  }

  it('renders the item slot as the section body', () => {
    const { renderSlot } = mount()
    expect(renderSlot).toHaveBeenCalledWith('settings.general.item', {})
    expect(screen.getByTestId('slot-settings.general.item')).toBeTruthy()
  })
})

describe('SettingsDocumentAction', () => {
  it('appears only for a file-backed provider and requests its Host-owned document', async () => {
    const openDocument = vi.fn(() => Promise.resolve({
      ok: true as const, value: { opened: true as const },
    }))
    const controller = derivedDocumentStore({
      settings: {
        describe: vi.fn(() => Promise.resolve({
          ok: true as const,
          value: { writable: true, hasDocument: true, namespaces: [] },
        })),
        openSettingsDocument: openDocument,
      },
    })
    render(<><SettingsDocumentAction
      {...kit}
      t={t}
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
    /><SettingsDocumentToast {...kit} t={t} controller={controller} useSnapshot={bindSnapshotSelector(controller.store)} /></>)
    const action = await screen.findByRole('button', { name: 'Open configuration file' })
    fireEvent.click(action)
    await waitFor(() => { expect(openDocument).toHaveBeenCalledWith() })
  })

  it('stays absent without a document and follows a mirror refresh to available', async () => {
    const describe = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, value: { writable: true, hasDocument: false, namespaces: [] } })
      .mockResolvedValueOnce({ ok: true as const, value: { writable: true, hasDocument: true, namespaces: [] } })
    const ctx = { remote: { settings: { describe, openSettingsDocument: vi.fn() } } } as never
    const mirror = new SettingsDescribeMirror(ctx)
    const controller = new SettingsDocumentStore(ctx, mirror)
    const first = render(<SettingsDocumentAction
      {...kit}
      t={t}
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
    />)
    await waitFor(() => { expect(controller.store.getSnapshot().status).toBe('unavailable') })
    expect(screen.queryByRole('button', { name: 'Open configuration file' })).toBeNull()
    first.unmount()
    render(<><SettingsDocumentAction
      {...kit}
      t={t}
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
    /><SettingsDocumentToast {...kit} t={t} controller={controller} useSnapshot={bindSnapshotSelector(controller.store)} /></>)
    // A remount alone re-reads nothing; availability moves with the mirror's
    // own refresh (a document commit or reconnect in production).
    await waitFor(() => { expect(controller.store.getSnapshot().status).toBe('unavailable') })
    expect(describe).toHaveBeenCalledTimes(1)
    await mirror.load()
    expect(await screen.findByRole('button', { name: 'Open configuration file' })).toBeTruthy()
    expect(describe).toHaveBeenCalledTimes(2)
  })

  it('keeps the action available and reports a native-open failure', async () => {
    const controller = derivedDocumentStore({
      settings: {
        describe: vi.fn(() => Promise.resolve({
          ok: true as const,
          value: { writable: true, hasDocument: true, namespaces: [] },
        })),
        openSettingsDocument: vi.fn(() => Promise.resolve({
          ok: false as const,
          error: new RemoteError('gateway/internal', 'xdg-open missing', {}),
        })),
      },
    })
    render(<><SettingsDocumentAction
      {...kit}
      t={t}
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
    /><SettingsDocumentToast {...kit} t={t} controller={controller} useSnapshot={bindSnapshotSelector(controller.store)} /></>)
    fireEvent.click(await screen.findByRole('button', { name: 'Open configuration file' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Could not open configuration file')
    expect(screen.getByRole('button', { name: 'Open configuration file' })).toBeTruthy()
  })

  it('opens the built-in YAML editor when the Host has no native desktop editor, surfaces save errors, and saves valid edits', async () => {
    const openDocument = vi.fn()
    const readDocument = vi.fn(() => Promise.resolve({
      ok: true as const, value: { fileName: 'cordis.patch.yml', content: '[]\n' },
    }))
    const writeDocument = vi.fn()
      .mockResolvedValueOnce({
        ok: false as const,
        error: new RemoteError('settings/rejected', 'Profile patch must be a YAML sequence', { ns: 'document' }),
      })
      .mockResolvedValueOnce({ ok: true as const, value: { saved: true as const } })
    const describe = vi.fn(() => Promise.resolve({
      ok: true as const,
      value: { writable: true, hasDocument: true, canOpenDocumentNatively: false, namespaces: [] },
    }))
    const controller = derivedDocumentStore({
      settings: {
        describe,
        openSettingsDocument: openDocument,
        readSettingsDocument: readDocument,
        writeSettingsDocument: writeDocument,
      },
    })
    render(<><SettingsDocumentAction
      {...kit}
      t={t}
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
    /><SettingsDocumentToast {...kit} t={t} controller={controller} useSnapshot={bindSnapshotSelector(controller.store)} /></>)

    fireEvent.click(await screen.findByRole('button', { name: 'Open configuration file' }))
    expect(openDocument).not.toHaveBeenCalled()
    expect(await screen.findByText('cordis.patch.yml')).toBeTruthy()
    const textarea = await screen.findByRole('textbox', { name: 'Configuration file content (YAML)' }) as HTMLTextAreaElement
    expect(textarea.value).toBe('[]\n')

    fireEvent.change(textarea, { target: { value: 'invalid: true\n' } })
    expect(screen.getByText('Unsaved')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save and apply' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Profile patch must be a YAML sequence')
    expect(textarea.value).toBe('invalid: true\n')

    fireEvent.change(textarea, { target: { value: '- id: first\n' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and apply' }))
    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: 'Configuration file content (YAML)' })).toBeNull()
    })
    expect(writeDocument).toHaveBeenCalledWith('- id: first\n')
    expect(await screen.findByText('Configuration file saved and applied')).toBeTruthy()
  })

  it('supports creating checkpoints, listing and restoring checkpoints, and recovering a corrupted document', async () => {
    const checkpoint = { id: 'cp-good', createdAt: Date.UTC(2026, 11, 29, 9, 0, 0), reason: 'manual' as const, bytes: 12 }
    const readDocument = vi.fn(() => Promise.resolve({
      ok: true as const,
      value: {
        fileName: 'cordis.patch.yml',
        content: '- id: [broken\n',
        corrupted: true,
        diagnostic: 'Unexpected end of YAML flow sequence',
        checkpoints: [checkpoint],
      },
    }))
    const createCheckpoint = vi.fn(() => Promise.resolve({
      ok: true as const,
      value: {
        checkpoint: { id: 'cp-2', createdAt: Date.UTC(2026, 11, 29, 9, 5, 0), reason: 'corrupted-backup' as const, bytes: 14 },
        checkpoints: [
          { id: 'cp-2', createdAt: Date.UTC(2026, 11, 29, 9, 5, 0), reason: 'corrupted-backup' as const, bytes: 14 },
          checkpoint,
        ],
      },
    }))
    const restoreCheckpoint = vi.fn(() => Promise.resolve({
      ok: true as const,
      value: {
        fileName: 'cordis.patch.yml',
        content: '- id: first\n',
        corrupted: false,
        checkpoints: [checkpoint],
      },
    }))
    const describe = vi.fn(() => Promise.resolve({
      ok: true as const,
      value: { writable: true, hasDocument: true, canOpenDocumentNatively: false, namespaces: [] },
    }))
    const controller = derivedDocumentStore({
      settings: {
        describe,
        openSettingsDocument: vi.fn(),
        readSettingsDocument: readDocument,
        writeSettingsDocument: vi.fn(),
        createSettingsCheckpoint: createCheckpoint,
        restoreSettingsCheckpoint: restoreCheckpoint,
      },
    })
    render(<><SettingsDocumentAction
      {...kit}
      t={t}
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
    /><SettingsDocumentToast {...kit} t={t} controller={controller} useSnapshot={bindSnapshotSelector(controller.store)} /></>)

    fireEvent.click(await screen.findByRole('button', { name: 'Open configuration file' }))
    expect(await screen.findByText('Configuration file is corrupted')).toBeTruthy()
    expect(screen.getByText('Unexpected end of YAML flow sequence')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Create checkpoint' }))
    expect(createCheckpoint).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Configuration checkpoint saved')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Restore latest valid checkpoint' }))
    expect(restoreCheckpoint).toHaveBeenCalledWith('cp-good')
    await waitFor(() => {
      expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Configuration file content (YAML)' }).value).toBe('- id: first\n')
    })
    expect(screen.queryByText('Configuration file is corrupted')).toBeNull()
  })

  it('supports touch swipe-to-delete and desktop delete on configuration checkpoints', async () => {
    const cp1 = { id: 'cp-1', createdAt: Date.UTC(2026, 11, 29, 9, 0, 0), reason: 'manual' as const, label: 'First', bytes: 12 }
    const cp2 = { id: 'cp-2', createdAt: Date.UTC(2026, 11, 29, 9, 5, 0), reason: 'auto-before-save' as const, bytes: 16 }
    const cp3 = { id: 'cp-3', createdAt: Date.UTC(2026, 11, 29, 9, 10, 0), reason: 'auto-before-restore' as const, bytes: 18 }
    let remaining = [cp1, cp2, cp3]
    const deleteCheckpoint = vi.fn((id: string) => {
      remaining = remaining.filter(item => item.id !== id)
      return Promise.resolve({ ok: true as const, value: { deleted: true as const, checkpoints: remaining } })
    })
    const controller = derivedDocumentStore({
      settings: {
        describe: vi.fn(() => Promise.resolve({
          ok: true as const,
          value: { writable: true, hasDocument: true, canOpenDocumentNatively: false, namespaces: [] },
        })),
        openSettingsDocument: vi.fn(),
        readSettingsDocument: vi.fn(() => Promise.resolve({
          ok: true as const,
          value: { fileName: 'cordis.patch.yml', content: '[]\n', checkpoints: remaining },
        })),
        writeSettingsDocument: vi.fn(),
        deleteSettingsCheckpoint: deleteCheckpoint,
      },
    })
    render(<><SettingsDocumentAction
      {...kit}
      t={t}
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
    /><SettingsDocumentToast {...kit} t={t} controller={controller} useSnapshot={bindSnapshotSelector(controller.store)} /></>)

    fireEvent.click(await screen.findByRole('button', { name: 'Open configuration file' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Checkpoints (3)' }))

    const item1 = document.querySelector<HTMLElement>('[data-checkpoint-id="cp-1"]')!
    const row1 = item1.children[1] as HTMLElement

    // Vertical scroll gesture is ignored; tiny horizontal jitter does not open.
    fireEvent.touchStart(row1, { touches: [{ clientX: 200, clientY: 100 }] })
    fireEvent.touchMove(row1, { touches: [{ clientX: 202, clientY: 130 }] })
    fireEvent.touchEnd(row1)
    fireEvent.touchStart(row1, { touches: [{ clientX: 200, clientY: 100 }] })
    fireEvent.touchMove(row1, { touches: [{ clientX: 196, clientY: 100 }] })
    fireEvent.touchEnd(row1)
    // Short swipe (< 40px) snaps back closed.
    fireEvent.touchStart(row1, { touches: [{ clientX: 200, clientY: 100 }] })
    fireEvent.touchMove(row1, { touches: [{ clientX: 180, clientY: 100 }] })
    fireEvent.touchEnd(row1)
    // Touch cancel resets reveal.
    fireEvent.touchStart(row1, { touches: [{ clientX: 200, clientY: 100 }] })
    fireEvent.touchMove(row1, { touches: [{ clientX: 120, clientY: 100 }] })
    fireEvent.touchCancel(row1)
    // Swipe left past reveal threshold (>= 40px) reveals delete action; clicking the row dismisses it.
    fireEvent.touchStart(row1, { touches: [{ clientX: 200, clientY: 100 }] })
    fireEvent.touchMove(row1, { touches: [{ clientX: 120, clientY: 100 }] })
    fireEvent.touchEnd(row1)
    expect(row1.style.transform).toContain('-84px')
    fireEvent.click(row1)
    expect(row1.style.transform).toBe('')

    // Swipe open again and tap the revealed red delete rail button.
    fireEvent.touchStart(row1, { touches: [{ clientX: 200, clientY: 100 }] })
    fireEvent.touchMove(row1, { touches: [{ clientX: 120, clientY: 100 }] })
    fireEvent.touchEnd(row1)
    fireEvent.click(item1.querySelectorAll('button')[0]!)
    expect(deleteCheckpoint).toHaveBeenCalledWith('cp-1')
    expect(await screen.findByText('Checkpoint deleted')).toBeTruthy()

    // Full swipe left (>= 160px) deletes immediately.
    const item2 = document.querySelector<HTMLElement>('[data-checkpoint-id="cp-2"]')!
    const row2 = item2.children[1] as HTMLElement
    fireEvent.touchStart(row2, { touches: [{ clientX: 240, clientY: 100 }] })
    fireEvent.touchMove(row2, { touches: [{ clientX: 60, clientY: 100 }] })
    fireEvent.touchEnd(row2)
    await waitFor(() => { expect(deleteCheckpoint).toHaveBeenCalledWith('cp-2') })

    // Desktop trash icon button deletes directly.
    const item3 = document.querySelector<HTMLElement>('[data-checkpoint-id="cp-3"]')!
    const buttons3 = item3.querySelectorAll('button')
    fireEvent.click(buttons3[buttons3.length - 1]!)
    await waitFor(() => { expect(deleteCheckpoint).toHaveBeenCalledWith('cp-3') })
  })
})

it('reports a failed developer-tool write and allows retry', async () => {
  const state = createSnapshotStore(false)
  const setEnabled = vi.fn().mockRejectedValueOnce(new Error('offline')).mockImplementation(async (enabled: boolean) => { state.set(enabled) })
  render(<DeveloperToolsRow {...kit} t={t} useDeveloperTools={bindSnapshotSelector(state)} setEnabled={setEnabled} />)
  const toggle = screen.getByRole('switch', { name: 'Show coding view' })
  fireEvent.click(toggle)
  expect((await screen.findByRole('alert')).textContent).toBe('Could not save. Please try again.')
  expect(toggle.hasAttribute('disabled')).toBe(false)
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  fireEvent.click(toggle)
  await waitFor(() => { expect(toggle.getAttribute('aria-checked')).toBe('true') })
  expect(screen.queryByRole('alert')).toBeNull()
})

describe('current version', () => {
  it.each([
    ['Current version: 1.2.3-rc.4', en],
    ['当前版本：1.2.3-rc.4', zh],
  ])('renders the localized release label %s', (expected, dictionary) => {
    vi.stubEnv('DSH_CLIENT_VERSION', '1.2.3-rc.4')
    const translate: TriggerContentProps['t'] = (key, params) => {
      let text = (dictionary as Record<string, string>)[key] ?? key
      for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, String(value))
      return text
    }
    render(<CurrentVersionRow {...kit} t={translate} />)
    expect(screen.getByText(expected)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('omits the row when a partial build has no version metadata', () => {
    vi.stubEnv('DSH_CLIENT_VERSION', undefined)
    const view = render(<CurrentVersionRow {...kit} t={t} />)
    expect(view.container.textContent).toBe('')
  })
})

describe('Host release change confirmation', () => {
  type Release = { version: string; commit?: string }
  type Change = { page: Release | undefined; previous: Release | undefined; host: Release | undefined } | undefined
  function prompt(change: Change, dictionary: Record<string, string> = en) {
    const dismissRelease = vi.fn()
    const reloadPage = vi.fn()
    const props: HostReleasePromptProps = {
      ...kit,
      t: key => dictionary[key] ?? key,
      useReleaseChange: select => select(change),
      dismissRelease,
      reloadPage,
    }
    return { dismissRelease, reloadPage, view: render(<HostReleasePrompt {...props} />) }
  }

  it('stays hidden while no release change is announced', () => {
    prompt(undefined)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows the service and page transitions and either reloads or keeps the page', () => {
    const { dismissRelease, reloadPage } = prompt({
      page: { version: '0.2.1' }, previous: { version: '0.2.2' }, host: { version: '0.2.3', commit: 'abc1234' },
    })
    const dialog = screen.getByRole('dialog', { name: 'Service version changed' })
    // Changed versions show only the versions.
    expect(dialog.textContent).toContain('Service0.2.20.2.3Page0.2.10.2.3')
    expect(dialog.textContent).toContain(en['hostRelease.description'])
    // The dialog opens without a user gesture; initial focus keeps the page.
    expect(document.activeElement?.textContent).toBe('Not now')
    fireEvent.click(screen.getByRole('button', { name: 'Reload to load the new version' }))
    expect(reloadPage).toHaveBeenCalledOnce()
    expect(dismissRelease).not.toHaveBeenCalled()
    const keep = screen.getAllByRole('button', { name: 'Not now' })
    // The footer action and the dialog's close control both keep the page.
    expect(keep).toHaveLength(2)
    for (const button of keep) fireEvent.click(button)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(dismissRelease).toHaveBeenCalledTimes(3)
  })

  it('shows commits for a transition within one version and labels what the Host did not publish', () => {
    prompt({
      page: { version: '0.2.0' },
      previous: { version: '0.2.1', commit: 'aaaaaaa' },
      host: { version: '0.2.1', commit: 'bbbbbbb' },
    })
    expect(screen.getByRole('dialog').textContent).toContain('Serviceaaaaaaabbbbbbb' + 'Page0.2.00.2.1')
    cleanup()
    prompt({ page: { version: '0.2.1' }, previous: { version: '0.2.1' }, host: { version: '0.2.1', commit: 'bbbbbbb' } }, zh)
    expect(screen.getByRole('dialog', { name: '服务版本变化' }).textContent)
      .toContain('服务未解析bbbbbbb页面未解析bbbbbbb')
    cleanup()
    prompt({ page: undefined, previous: undefined, host: { version: '0.2.1' } })
    expect(screen.getByRole('dialog').textContent).toContain('ServiceUnknown0.2.1PageUnknown0.2.1')
    cleanup()
    prompt({ page: { version: '0.2.1' }, previous: { version: '0.2.1' }, host: undefined })
    expect(screen.getByRole('dialog').textContent).toContain('Service0.2.1UnknownPage0.2.1Unknown')
  })
})


it('shows channel load errors and waits for an explicit selection to settle', async () => {
  // The row renders only once the shell exposes a selectable channel, reports a
  // failure, or names a configuration error, so the scripted states below are all visited ones.
  let state: { state?: DesktopChannelState; failed: boolean; pending?: 'latest' } = { failed: true }
  const pending = Promise.withResolvers<undefined>()
  const select = vi.fn(() => pending.promise)
  const props = { ...kit, t, select, useChannel: bindSnapshotSelector(createSnapshotStore(state)) }
  const view = render(<DesktopChannelRow {...props} />)
  const control = screen.getByRole('button', { name: 'Update channel' })
  expect(screen.getByRole('alert').textContent).toBe(en['desktop.channel.readError'])
  state = { failed: false, state: { channel: null, unlocked: true, changing: false, error: 'format' } }
  view.rerender(<DesktopChannelRow {...props} useChannel={bindSnapshotSelector(createSnapshotStore(state))} />)
  expect(control.textContent).toContain('Configuration unavailable')
  fireEvent.click(control)
  fireEvent.click(screen.getByRole('menuitem', { name: 'Stable' }))
  expect(select).toHaveBeenCalledWith('latest')
  state = { ...state, pending: 'latest' }
  view.rerender(<DesktopChannelRow {...props} useChannel={bindSnapshotSelector(createSnapshotStore(state))} />)
  expect(control.textContent).toBe('Stable')
  expect(control.getAttribute('aria-busy')).toBe('true')
  pending.resolve(undefined)
  state = { failed: false, state: { channel: 'latest', unlocked: true, changing: false } }
  view.rerender(<DesktopChannelRow {...props} useChannel={bindSnapshotSelector(createSnapshotStore(state))} />)
  expect(control.textContent).toBe('Stable')
  fireEvent.click(control)
  fireEvent.keyDown(document, { key: 'Escape' })
  await waitFor(() => { expect(screen.queryByRole('menu')).toBeNull() })
  fireEvent.click(control)
  fireEvent.click(screen.getByRole('menuitem', { name: 'Development' }))
  await waitFor(() => { expect(select).toHaveBeenLastCalledWith('nightly') })
  state = { failed: false, state: { channel: 'nightly', unlocked: true, changing: true } }
  view.rerender(<DesktopChannelRow {...props} useChannel={bindSnapshotSelector(createSnapshotStore(state))} />)
  expect(control.hasAttribute('disabled')).toBe(true)
  state = { ...state, state: { ...state.state!, changing: false } }
  view.rerender(<DesktopChannelRow {...props} useChannel={bindSnapshotSelector(createSnapshotStore(state))} />)
  await waitFor(() => { expect(control.textContent).toBe('Development') })
})

it('keeps the failure toast after Settings unmounts and rolls back the remounted selector', async () => {
  const state: DesktopChannelState = { channel: 'nightly', unlocked: true, changing: false }
  const reply = Promise.withResolvers<DesktopChannelChangeResult>()
  const source = new DesktopChannelSource({ get: async () => state, set: () => reply.promise, subscribe: () => () => {} })
  const useChannel = bindSnapshotSelector(source.store)
  const select = (channel: 'nightly' | 'latest') => source.select(channel)
  const row = render(<DesktopChannelRow {...kit} t={t} useChannel={useChannel} select={select} />)
  const toast = render(<DesktopChannelToast openConfiguration={() => {}} {...kit} t={t} useChannel={useChannel}
    dismiss={(sequence) => { source.dismissNotice(sequence) }} />)
  try {
    await waitFor(() => { expect(screen.getByRole('button', { name: 'Update channel' }).textContent).toBe('Development') })
    fireEvent.click(screen.getByRole('button', { name: 'Update channel' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Stable' }))
    expect(screen.getByRole('button', { name: 'Update channel' }).textContent).toBe('Stable')
    expect(screen.getByRole('button', { name: 'Update channel' }).getAttribute('aria-busy')).toBe('true')
    row.unmount()
    reply.resolve({ kind: 'failed', state, reason: 'permission' })
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toBe('Could not save: permission denied') })
    render(<DesktopChannelRow {...kit} t={t} useChannel={useChannel} select={select} />)
    expect(screen.getByRole('button', { name: 'Update channel' }).textContent).toBe('Development')
  } finally { source.dispose(); toast.unmount() }
})

it('dismisses a successful channel toast after its display lifetime', async () => {
  vi.useFakeTimers()
  const dismiss = vi.fn()
  const store = createSnapshotStore<import('../src/client/desktop-channel-source.ts').DesktopChannelSnapshot>({
    failed: false, notice: { sequence: 7, outcome: 'applied' },
  })
  const view = render(<DesktopChannelToast openConfiguration={() => {}} {...kit} t={t}
    useChannel={bindSnapshotSelector(store)} dismiss={dismiss} />)
  try {
    expect(screen.getByRole('alert').textContent).toBe('Update channel changed')
    await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
    expect(dismiss).toHaveBeenCalledWith(7)
  } finally { view.unmount(); vi.useRealTimers() }
})


it('keeps the settings-file notification for ten seconds with a details action', async () => {
  vi.useFakeTimers()
  const dismiss = vi.fn()
  const openConfiguration = vi.fn()
  const store = createSnapshotStore<import('../src/client/desktop-channel-source.ts').DesktopChannelSnapshot>({
    failed: false, notice: { sequence: 8, outcome: 'configuration' },
  })
  const view = render(<DesktopChannelToast {...kit} t={t} useChannel={bindSnapshotSelector(store)}
    dismiss={dismiss} openConfiguration={openConfiguration} />)
  try {
    expect(screen.getByRole('alert').querySelector('svg')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'View details' }))
    expect(openConfiguration).toHaveBeenCalledOnce()
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(dismiss).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(dismiss).toHaveBeenCalledWith(8)
  } finally { view.unmount(); vi.useRealTimers() }
})

it('uses the concise Chinese configuration error for the settings notification', () => {
  expect(zh['desktop.channel.result.configuration']).toBe('配置文件异常，更新已暂停')
})

it('labels uncertain settings saves without claiming they were not written', () => {
  expect(zh['desktop.channel.result.uncertain']).toBe('设置保存异常')
})

it('does not describe a saved selection that failed to apply as unsaved', () => {
  expect(zh['desktop.channel.result.apply']).toBe('设置保存异常')
  expect(en['desktop.channel.result.apply']).toBe('Settings save error')
})
