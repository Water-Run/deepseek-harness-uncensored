// @vitest-environment jsdom
/** Quick-question reasoning row: read/write the live Host setting and its states. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { SettingsDescribeValue, SettingsNamespaceView } from '@deepseek-ai/dsh-settings/types'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { AsideReasoningController, type SettingsRemoteFace } from '../src/client/asides/reasoning-settings.ts'
import { AsideReasoningRow } from '../src/client/asides/ReasoningSettings.tsx'
import { AsideClearController } from '../src/client/asides/clear-settings.ts'
import { AsideClearRow } from '../src/client/asides/ClearSettings.tsx'
import { QuestionPreference } from '../src/client/asides/QuestionActions.tsx'

afterEach(() => { cleanup() })

it('reads auto-clear as off and writes only that preference with the Host revision', async () => {
  const preferences = describeValue({ namespaces: [namespaceView({ value: { sideClearOnClose: false } })] })
  const update = vi.fn(async () => ({ ok: true as const,
    value: namespaceView({ revision: 4, value: { sideClearOnClose: true } }) }))
  const settings = remote({
    describe: vi.fn(async () => ({ ok: true as const, value: preferences })),
    update,
  })
  const controller = new AsideClearController(settings)
  expect(await controller.load()).toEqual({ status: 'ready', value: false, writable: true })
  expect(await controller.save(true)).toEqual({ status: 'ready', value: true, writable: true })
  expect(update).toHaveBeenCalledExactlyOnceWith('session-controller', { sideClearOnClose: true }, 3)
})

it('keeps auto-clear disabled when unavailable or rejected, and displays a failed write', async () => {
  const missing = new AsideClearController(remote())
  expect(await missing.load()).toEqual({ status: 'unavailable', value: false, writable: false })
  const preferences = describeValue({ namespaces: [namespaceView({ value: { sideClearOnClose: false } })] })
  const settings = remote({
    describe: vi.fn(async () => ({ ok: true as const, value: preferences })),
    update: vi.fn(async () => ({ ok: false as const, error: new RemoteError('gateway/internal', 'down', {}) })),
  })
  const controller = new AsideClearController(settings)
  render(<AsideClearRow load={() => controller.load()} save={value => controller.save(value)} t={key => key} />)
  const toggle = await screen.findByRole<HTMLButtonElement>('switch', { name: 'aside.clearOnClose' })
  await waitFor(() => { expect(toggle.disabled).toBe(false) })
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  await act(async () => { fireEvent.click(toggle) })
  expect((await screen.findByRole('alert')).textContent).toBe('aside.clearSettingFailed')
  expect(toggle.getAttribute('aria-checked')).toBe('false')
})

function namespaceView(overrides: Partial<SettingsNamespaceView> = {}): SettingsNamespaceView {
  return {
    autoGenerate: false, ns: 'session-controller', schema: {}, value: { btwReasoningEffort: 'low' },
    revision: 3, applies: 'live', secrets: [], ...overrides,
  }
}

function describeValue(overrides: Partial<SettingsDescribeValue> = {}): SettingsDescribeValue {
  return { writable: true, hasDocument: false, namespaces: [namespaceView()], ...overrides }
}

function remote(overrides: Partial<SettingsRemoteFace> = {}): SettingsRemoteFace {
  return {
    describe: vi.fn(async () => ({ ok: true as const, value: describeValue() })),
    update: vi.fn(async () => ({ ok: true as const, value: namespaceView({ value: { btwReasoningEffort: 'high' }, revision: 4 }) })),
    ...overrides,
  }
}

it('discovers the owning namespace by field and reads the current level', async () => {
  const describe = vi.fn(async () => ({ ok: true as const, value: describeValue() }))
  const settings = remote({ describe })
  const state = await new AsideReasoningController(settings).load()
  expect(state).toEqual({ status: 'ready', value: 'low', writable: true })
  expect(describe).toHaveBeenCalledOnce()
})

it('reports unavailable when no namespace carries the field or the read fails', async () => {
  const absent = remote({
    describe: vi.fn(async () => ({ ok: true as const, value: describeValue({ namespaces: [namespaceView({ ns: 'other', value: { other: true } })] }) })),
  })
  expect(await new AsideReasoningController(absent).load()).toEqual({ status: 'unavailable', value: 'low', writable: false })
  const failed = remote({ describe: vi.fn(async () => ({ ok: false as const, error: new RemoteError('gateway/internal', 'down', {}) })) })
  expect(await new AsideReasoningController(failed).load()).toEqual({ status: 'unavailable', value: 'low', writable: false })
})

it('writes with the read revision and projects the accepted value', async () => {
  const update = vi.fn(async () => ({ ok: true as const, value: namespaceView({ value: { btwReasoningEffort: 'high' }, revision: 4 }) }))
  const settings = remote({ update })
  const controller = new AsideReasoningController(settings)
  await controller.load()
  const next = await controller.save('high')
  expect(update).toHaveBeenCalledWith('session-controller', { btwReasoningEffort: 'high' }, 3)
  expect(next).toEqual({ status: 'ready', value: 'high', writable: true })
  const failed = remote({
    update: vi.fn(async () => ({ ok: false as const, error: new RemoteError('settings/conflict', 'stale', { ns: 'session-controller', expected: 3, actual: 4 }) })),
  })
  const rejected = new AsideReasoningController(failed)
  await rejected.load()
  expect(await rejected.save('max')).toEqual({ status: 'error', value: 'low', writable: true })
})

it('renders the current level, saves a pick, and surfaces failures and absence', async () => {
  const load = vi.fn(async () => ({ status: 'ready' as const, value: 'low' as const, writable: true }))
  const save = vi.fn(async () => ({ status: 'ready' as const, value: 'high' as const, writable: true }))
  const t = (key: string): string => key
  render(<AsideReasoningRow load={load} save={save} t={t} />)
  await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>('button', { name: 'aside.reasoning.low' }).disabled).toBe(false) })
  const trigger = screen.getByRole('button', { name: 'aside.reasoning.low' })
  await act(async () => { fireEvent.click(trigger) })
  const option = await screen.findByRole('menuitem', { name: 'aside.reasoning.high' })
  await act(async () => { fireEvent.click(option) })
  expect(save).toHaveBeenCalledWith('high')
  await waitFor(() => { expect(screen.getByRole('button', { name: 'aside.reasoning.high' }).textContent).toContain('aside.reasoning.high') })

  cleanup()
  const failing = vi.fn(async () => ({ status: 'error' as const, value: 'low' as const, writable: true }))
  render(<AsideReasoningRow load={load} save={failing} t={t} />)
  await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>('button', { name: 'aside.reasoning.low' }).disabled).toBe(false) })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'aside.reasoning.low' })) })
  await act(async () => { fireEvent.click(await screen.findByRole('menuitem', { name: 'aside.reasoning.max' })) })
  await waitFor(() => { expect(screen.getByRole('alert').textContent).toBe('aside.reasoning.error') })

  cleanup()
  render(<AsideReasoningRow load={async () => ({ status: 'unavailable', value: 'low', writable: false })} save={save} t={t} />)
  await waitFor(() => { expect(screen.getByText('aside.reasoning.unavailable')).toBeTruthy() })
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'aside.reasoning.low' }).disabled).toBe(true)
})

it('rereads the side preference after a conflicting edit and retries against the fresh revision', async () => {
  const describe = vi.fn<SettingsRemoteFace['describe']>()
  const update = vi.fn<SettingsRemoteFace['update']>()
  for (const revision of [3, 4]) {
    describe.mockResolvedValueOnce({ ok: true, value: describeValue({
      namespaces: [namespaceView({ revision, value: { sideClearOnClose: false } })],
    }) })
  }
  update.mockResolvedValueOnce({ ok: false, error: new RemoteError('settings/conflict', 'stale',
    { ns: 'session-controller', expected: 3, actual: 4 }) })
  update.mockResolvedValueOnce({ ok: true, value: namespaceView({ revision: 5, value: { sideClearOnClose: true } }) })
  const history = new AsideClearController(remote({ describe, update }))
  await history.load()
  expect(await history.save(true)).toEqual({ status: 'error', value: false, writable: true })
  expect(await history.save(true)).toEqual({ status: 'ready', value: true, writable: true })
  expect(update).toHaveBeenLastCalledWith('session-controller', { sideClearOnClose: true }, 4)
})

it('omits the reasoning preference from Quick Ask (btw) dialogs while preserving auto-clear on Side dialogs', async () => {
  const onSaving = vi.fn()
  const history = {
    load: vi.fn(async () => ({ status: 'ready' as const, value: false, writable: true })),
    save: vi.fn(async (value: boolean) => ({ status: 'ready' as const, value, writable: true })),
  }
  const reasoning = {
    load: vi.fn(async () => ({ status: 'ready' as const, value: 'low' as const, writable: true })),
    save: vi.fn(async () => ({ status: 'ready' as const, value: 'high' as const, writable: true })),
  }
  const common = {
    onSaving,
    history,
    reasoning,
    t: (key: string) => key,
  } as never as Parameters<typeof QuestionPreference>[0]

  const btwView = render(<QuestionPreference {...common} kind="btw" />)
  expect(btwView.container.innerHTML).toBe('')
  expect(reasoning.load).not.toHaveBeenCalled()
  cleanup()

  render(<QuestionPreference {...common} kind="side" />)
  const toggle = await screen.findByRole<HTMLButtonElement>('switch', { name: 'dialog.clear' })
  await waitFor(() => { expect(toggle.disabled).toBe(false) })
  await act(async () => { fireEvent.click(toggle) })
  expect(history.save).toHaveBeenCalledExactlyOnceWith(true)
  expect(onSaving).toHaveBeenNthCalledWith(1, true)
  expect(onSaving).toHaveBeenLastCalledWith(false)
})
