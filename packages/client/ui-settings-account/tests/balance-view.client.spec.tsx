// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, stubConfigForm } from '@deepseek-ai/dsh-client-test-runtime'
import type { BalancePreferences, BalanceSnapshot } from '@deepseek-ai/dsh-balance/types'
import { BalanceSettings, BalanceSidebar } from '../src/client/BalanceView.tsx'
import type { BalanceViewState } from '../src/client/balance-controller.ts'
import { en } from '../src/client/locales.ts'

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

function fixture(granted = '0') {
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }))
  const data: BalanceSnapshot = { historyTag: 'test-history' as NonNullable<BalanceSnapshot['historyTag']>, status: 'ready', source: 'api', account: 'api-key', sampleCount: 2,
    samples: [0, 60_000].map(time => ({ time, wallets: [{ currency: 'CNY', toppedUp: '12.50', granted }] })) }
  const state = createSnapshotStore<BalanceViewState>({
    data, loading: false, failed: false, now: 0, saving: false, clearing: false, toast: null, toastId: 0,
  })
  const form = stubConfigForm<BalancePreferences>()
  form.publish({ status: 'ready', value: { enabled: true, source: 'api', refreshSeconds: 15, showInSidebar: true, sidebarDays: '7', autoCleanup: 'off', retainCount: 2000, retainDays: 30 }, writable: true })
  const props = {
    useBalance: bindSnapshotSelector(state), useBalancePreferences: bindSnapshotSelector(form.scope),
    inspectHistory: () => () => {}, refresh: vi.fn(), save: vi.fn(async () => true), clear: vi.fn(async () => true), dismissToast: vi.fn(),
    t: (key: keyof typeof en, params?: Record<string, string | number>) =>
      en[key].replace(/\{(\w+)\}/gu, (_, name: string) => String(params?.[name] ?? '')),
  } as Parameters<typeof BalanceSettings>[0]
  return { props, state, form }
}

it('keeps the last balance and curve on refresh failure, and omits an empty grant', () => {
  const { props, state } = fixture()
  render(<BalanceSettings {...props} />)
  expect(screen.queryByText(en.bonusBalance)).toBeNull()
  expect(screen.getByText('¥12.50', { selector: 'strong span' })).toBeTruthy()
  const curve = screen.getByRole('slider', { name: en['balance.curve'] })
  act(() => { state.set({ ...state.getSnapshot(), loading: true }) })
  expect(screen.getByRole('status', { name: en['balance.refreshing'] })).toBeTruthy()
  act(() => { state.set({ ...state.getSnapshot(), loading: false, failed: true }) })
  expect(screen.getByRole('alert').textContent).toBe(en['balance.failed'])
  expect(screen.getByRole('slider', { name: en['balance.curve'] })).toBe(curve)
  expect(screen.getByText('¥12.50', { selector: 'strong span' })).toBeTruthy()
})

it('links invalid refresh intervals to the field and never saves them', async () => {
  const { props } = fixture('2.50')
  render(<BalanceSettings {...props} />)
  expect(screen.getByText('¥15.00', { selector: 'strong span' })).toBeTruthy()
  expect(screen.getByText('¥2.50', { selector: 'b' })).toBeTruthy()
  fireEvent.click(screen.getByText(en['balance.sampling']))
  const interval = screen.getByRole('spinbutton', { name: en['balance.interval'] })
  fireEvent.change(interval, { target: { value: '0' } })
  fireEvent.blur(interval)
  expect(props.save).not.toHaveBeenCalled()
  expect(document.getElementById(interval.getAttribute('aria-describedby') ?? '')?.textContent).toBe(en['balance.intervalError'])
  fireEvent.change(interval, { target: { value: '3' } })
  await act(async () => { fireEvent.blur(interval) })
  expect(props.save).toHaveBeenCalledWith('refreshSeconds', 3)
  expect(screen.queryByRole('alert')).toBeNull()
})

it('shows the disabled message instead of a previous observation or error', () => {
  const { props, state, form } = fixture()
  render(<BalanceSettings {...props} />)
  expect(screen.getByRole('slider', { name: en['balance.curve'] })).toBeTruthy()
  act(() => {
    state.set({ ...state.getSnapshot(), failed: true })
    form.publish({ value: { enabled: false, source: 'api', refreshSeconds: 15, showInSidebar: true, sidebarDays: '7', autoCleanup: 'off', retainCount: 2000, retainDays: 30 } })
  })
  expect(screen.getByText(en['balance.disabled'])).toBeTruthy()
  expect(screen.queryByRole('slider')).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('moves the selected window by dragging its middle band', () => {
  const { props, state } = fixture()
  state.set({
    ...state.getSnapshot(),
    data: {
      historyTag: 'test-history' as NonNullable<BalanceSnapshot['historyTag']>,
      status: 'ready', source: 'api', account: 'api-key', sampleCount: 5,
      samples: [0, 1, 2, 3, 4].map(minute => ({ time: minute * 60_000, wallets: [{ currency: 'CNY', toppedUp: '12.50', granted: '0' }] })),
    },
  })
  render(<BalanceSettings {...props} />)
  const startSlider = screen.getByRole<HTMLInputElement>('slider', { name: en['balance.start'] })
  const endSlider = screen.getByRole<HTMLInputElement>('slider', { name: en['balance.end'] })
  fireEvent.change(endSlider, { target: { value: '2' } })
  expect(startSlider.value).toBe('0')
  expect(endSlider.value).toBe('2')
  const band = document.querySelector<HTMLElement>('[data-dragging]')!
  const track = band.parentElement!
  const rect = vi.spyOn(track, 'getBoundingClientRect')
  rect.mockReturnValue({ width: 0 } as DOMRect)
  fireEvent.pointerDown(band, { button: 0, pointerId: 1, clientX: 50 })
  fireEvent.pointerMove(band, { pointerId: 1, clientX: 90 })
  expect(startSlider.value).toBe('0')
  rect.mockReturnValue({ width: 100 } as DOMRect)
  fireEvent.pointerDown(band, { button: 1, pointerId: 1, clientX: 50 })
  fireEvent.pointerDown(band, { button: 0, pointerId: 1, clientX: 50 })
  fireEvent.pointerMove(band, { pointerId: 2, clientX: 90 })
  expect(startSlider.value).toBe('0')
  fireEvent.pointerMove(band, { pointerId: 1, clientX: 85 })
  expect(startSlider.value).toBe('1')
  expect(endSlider.value).toBe('3')
  fireEvent.pointerUp(band, { pointerId: 2 })
  expect(band.getAttribute('data-dragging')).toBe('true')
  fireEvent.pointerUp(band, { pointerId: 1 })
  expect(band.getAttribute('data-dragging')).toBe('false')
})

it('refreshes from the sidebar and releases its countdown when removed', () => {
  vi.useFakeTimers()
  const { props } = fixture()
  const view = render(<BalanceSidebar {...props} wide />)
  fireEvent.click(screen.getByRole('button', { name: en['balance.title'] }))
  expect(props.refresh).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBeGreaterThan(0)
  view.unmount()
  expect(vi.getTimerCount()).toBe(0)
})
