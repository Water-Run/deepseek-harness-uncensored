// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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

it('shows the funded wallet even when an empty USD wallet comes first', () => {
  const { props, state } = fixture()
  const snapshot = state.getSnapshot()
  if (!snapshot.data) throw new Error('Missing fixture data')
  state.set({ ...snapshot, data: { ...snapshot.data, samples: snapshot.data.samples.map(sample => ({
    ...sample, wallets: [{ currency: 'USD' as const, toppedUp: '0E-16', granted: '0' }, ...sample.wallets],
  })) } })
  render(<BalanceSidebar {...props} wide />)
  const button = screen.getByRole('button', { name: en['balance.title'] })
  expect(within(button).getByText('¥12.50')).toBeTruthy()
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

it.each(['0.5', '15'] as const)('saves a %s-day sidebar window from the five options', (days) => {
  const { props } = fixture()
  render(<BalanceSettings {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en['balance.window'] }))
  expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual([
    'Half a day', 'One day', 'One week', '15 days', 'One month',
  ])
  fireEvent.click(screen.getByRole('menuitem', { name: days === '0.5' ? 'Half a day' : '15 days' }))
  expect(props.save).toHaveBeenCalledWith('sidebarDays', days)
})

it('names the sidebar range and fades the sub-cent change', () => {
  const { props, state } = fixture()
  state.set({
    ...state.getSnapshot(),
    data: {
      historyTag: 'test-history' as NonNullable<BalanceSnapshot['historyTag']>,
      status: 'ready', source: 'api', account: 'api-key', sampleCount: 2,
      samples: [
        { time: 0, wallets: [{ currency: 'CNY', toppedUp: '12.50', granted: '0' }] },
        { time: 60_000, wallets: [{ currency: 'CNY', toppedUp: '12.5067', granted: '0' }] },
      ],
    },
  })
  render(<BalanceSettings {...props} />)
  const range = screen.getByRole('button', { name: en['balance.window'] })
  expect(range.textContent).toContain(en['balance.7'])
  fireEvent.click(range)
  expect(screen.getByRole('menuitem', { name: en['balance.1'] })).toBeTruthy()
  expect(screen.getByRole('menuitem', { name: en['balance.30'] })).toBeTruthy()
  fireEvent.keyDown(screen.getByRole('menuitem', { name: en['balance.7'] }), { key: 'Escape' })
  const change = screen.getByText(en['balance.change']).parentElement!.querySelector('dd')!
  expect(change.textContent).toBe('¥0.0067')
  expect(change.querySelector('span')?.textContent).toBe('67')
})

it('starts each manual cleanup mode from its own retention default and keeps drafts apart', () => {
  const { props } = fixture()
  render(<BalanceSettings {...props} />)
  fireEvent.click(screen.getByText(en['balance.sampling']))
  const group = () => screen.getByRole('group', { name: en['balance.cleanup'] })
  const mode = () => within(group()).getByRole('button', { name: en['balance.cleanup'] })
  const field = (name: string) => within(group()).getByRole<HTMLInputElement>('spinbutton', { name })
  expect(field(en['balance.keepDays']).value).toBe('30')
  fireEvent.change(field(en['balance.keepDays']), { target: { value: '15' } })
  fireEvent.click(mode())
  fireEvent.click(screen.getByRole('menuitem', { name: en['balance.cleanupByCount'] }))
  expect(field(en['balance.keepCount']).value).toBe('2000')
  fireEvent.click(within(group()).getByRole('button', { name: en['balance.cleanupNow'] }))
  expect(props.clear).toHaveBeenCalledWith({ mode: 'count', keep: 2000 }, 'test-history')
  fireEvent.click(mode())
  fireEvent.click(screen.getByRole('menuitem', { name: en['balance.cleanupAll'] }))
  expect(within(group()).queryByRole('spinbutton')).toBeNull()
  fireEvent.click(mode())
  fireEvent.click(screen.getByRole('menuitem', { name: en['balance.cleanupByAge'] }))
  expect(field(en['balance.keepDays']).value).toBe('15')
})

it('keeps automatic cleanup drafts per mode and saves the field of the active mode', async () => {
  const { props, form } = fixture()
  render(<BalanceSettings {...props} />)
  fireEvent.click(screen.getByText(en['balance.sampling']))
  const preferences = (autoCleanup: BalancePreferences['autoCleanup']): BalancePreferences => ({
    enabled: true, source: 'api', refreshSeconds: 15, showInSidebar: true, sidebarDays: '7',
    autoCleanup, retainCount: 2000, retainDays: 30,
  })
  const group = () => screen.getByRole('group', { name: en['balance.autoCleanup'] })
  const field = (name: string) => within(group()).getByRole<HTMLInputElement>('spinbutton', { name })
  act(() => { form.publish({ value: preferences('age'), writable: true }) })
  expect(field(en['balance.keepDays']).value).toBe('30')
  fireEvent.change(field(en['balance.keepDays']), { target: { value: '15' } })
  act(() => { form.publish({ value: preferences('count'), writable: true }) })
  const count = field(en['balance.keepCount'])
  expect(count.value).toBe('2000')
  fireEvent.blur(count)
  expect(props.save).not.toHaveBeenCalled()
  fireEvent.change(count, { target: { value: '500' } })
  await act(async () => { fireEvent.blur(count) })
  expect(props.save).toHaveBeenCalledWith('retainCount', 500)
  act(() => { form.publish({ value: preferences('age'), writable: true }) })
  expect(field(en['balance.keepDays']).value).toBe('15')
})

it('recovers the settings range slider when cleanup removes every sample up to the selected end', () => {
  const { props, state } = fixture()
  state.set({
    ...state.getSnapshot(),
    data: {
      historyTag: 'test-history' as NonNullable<BalanceSnapshot['historyTag']>,
      status: 'ready', source: 'api', account: 'api-key', sampleCount: 5,
      samples: [1, 2, 3, 4, 5].map(minute => ({
        time: minute * 60_000, wallets: [{ currency: 'CNY', toppedUp: String(20 - minute), granted: '0' }],
      })),
    },
  })
  render(<BalanceSettings {...props} />)
  const startSlider = screen.getByRole<HTMLInputElement>('slider', { name: en['balance.start'] })
  const endSlider = screen.getByRole<HTMLInputElement>('slider', { name: en['balance.end'] })
  fireEvent.change(endSlider, { target: { value: '1' } })
  expect(startSlider.value).toBe('0')
  expect(endSlider.value).toBe('1')
  act(() => {
    state.set({
      ...state.getSnapshot(),
      data: {
        historyTag: 'test-history' as NonNullable<BalanceSnapshot['historyTag']>,
        status: 'ready', source: 'api', account: 'api-key', sampleCount: 2,
        samples: [4, 5].map(minute => ({
          time: minute * 60_000, wallets: [{ currency: 'CNY', toppedUp: String(20 - minute), granted: '0' }],
        })),
      },
    })
  })
  expect(startSlider.value).toBe('0')
  expect(endSlider.value).toBe('1')
  const change = screen.getByText(en['balance.change']).parentElement!.querySelector('dd')!
  expect(change.textContent).toBe('-¥1.00')
})

it('keeps the carry-in baseline and displays the window sample count for sparse sidebar ranges', () => {
  const { props, state, form } = fixture()
  const baseline = 1_700_000_000_000
  const latest = baseline + 14 * 3_600_000
  form.publish({
    value: {
      enabled: true, source: 'api', refreshSeconds: 15, showInSidebar: true, sidebarDays: '0.5',
      autoCleanup: 'off', retainCount: 2000, retainDays: 30,
    },
  })
  state.set({
    ...state.getSnapshot(),
    data: {
      historyTag: 'test-history' as NonNullable<BalanceSnapshot['historyTag']>,
      status: 'ready', source: 'api', account: 'api-key', sampleCount: 10, windowSampleCount: 2,
      samples: [
        { time: baseline, wallets: [{ currency: 'CNY', toppedUp: '50.00', granted: '0' }] },
        { time: latest, wallets: [{ currency: 'CNY', toppedUp: '48.50', granted: '0' }] },
      ],
    },
  })
  vi.useFakeTimers()
  render(<BalanceSidebar {...props} wide />)
  fireEvent.pointerEnter(screen.getByRole('button', { name: en['balance.title'] }))
  act(() => { vi.advanceTimersByTime(500) })
  expect(screen.getByText(en['balance.change']).parentElement!.querySelector('dd')!.textContent).toBe('-¥1.50')
  expect(screen.getByText(en['balance.samples']).parentElement!.querySelector('dd')!.textContent).toBe('2')
})

it('opens a pinned balance card on tap or click on tablet and desktop viewports', () => {
  const { props } = fixture('2.50')
  render(
    <div>
      <button type="button">outside</button>
      <BalanceSidebar {...props} wide />
    </div>,
  )
  const trigger = screen.getByRole('button', { name: en['balance.title'] })
  fireEvent.click(trigger)
  expect(props.refresh).toHaveBeenCalledOnce()
  expect(screen.getByRole('heading', { name: en['balance.title'] })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: en['balance.refresh'] }))
  expect(props.refresh).toHaveBeenCalledTimes(2)
  fireEvent.pointerDown(screen.getByRole('button', { name: 'outside' }))
  expect(screen.queryByRole('heading', { name: en['balance.title'] })).toBeNull()
})

it('opens an expandable bottom sheet on mobile touch viewports when the sidebar balance card is tapped', () => {
  const { props } = fixture('2.50')
  vi.stubGlobal('matchMedia', (query: string) => Object.assign(new EventTarget(), {
    media: query,
    matches: query.includes('pointer: coarse'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  render(<BalanceSidebar {...props} wide />)
  const trigger = screen.getByRole('button', { name: en['balance.title'] })
  expect(trigger.getAttribute('aria-haspopup')).toBe('dialog')
  fireEvent.click(trigger)
  expect(props.refresh).toHaveBeenCalledOnce()
  const dialog = screen.getByRole('dialog', { name: en['balance.title'] })
  expect(dialog.getAttribute('data-mobile-sheet-active')).toBe('true')
  expect(within(dialog).getByText('¥15.00', { selector: 'strong span' })).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: en['balance.refresh'] }))
  expect(props.refresh).toHaveBeenCalledTimes(2)
  fireEvent.click(within(dialog).getByRole('button', { name: en.close }))
  expect(screen.queryByRole('dialog')).toBeNull()
})
