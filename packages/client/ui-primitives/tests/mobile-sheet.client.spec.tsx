// @vitest-environment jsdom
/** Mobile bottom-sheet presentation, dynamic viewport switching, and swipe-down dismissal. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FULLPAGE_MODAL_QUERY, HoverCard, ImageLightbox, Menu, MOBILE_SHEET_QUERY, Modal, Tooltip, useTouchMobile } from '../src/client/index.ts'

interface MockMediaController {
  setMatches: (query: string, value: boolean) => void
}

function stubResponsiveMedia(initial: Record<string, boolean>): MockMediaController {
  const state = new Map<string, boolean>(Object.entries(initial))
  const listeners = new Map<string, Set<() => void>>()
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    media: query,
    get matches() { return state.get(query) ?? false },
    addEventListener: (_event: string, listener: () => void) => {
      let bucket = listeners.get(query)
      if (bucket === undefined) {
        bucket = new Set()
        listeners.set(query, bucket)
      }
      bucket.add(listener)
    },
    removeEventListener: (_event: string, listener: () => void) => {
      listeners.get(query)?.delete(listener)
    },
  })))
  return {
    setMatches: (query, value) => {
      state.set(query, value)
      for (const listener of [...(listeners.get(query) ?? [])]) listener()
    },
  }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Menu mobile bottom sheet', () => {
  it('renders a titled bottom sheet with scrim on phone viewports without raising keyboard search focus', () => {
    stubResponsiveMedia({ [MOBILE_SHEET_QUERY]: true, '(pointer: fine)': false })
    const onClose = vi.fn()
    const onSelect = vi.fn()
    render(
      <Menu
        open
        portal
        sheetTitle="Choose workspace"
        sheetCloseLabel="Close"
        search={{ label: 'Search workspaces', value: '', onChange: vi.fn() }}
        items={[{ id: 'alpha', label: 'Alpha' }, { id: 'beta', label: 'Beta' }]}
        selectedId="alpha"
        onSelect={onSelect}
        onClose={onClose}
        anchor={<button type="button">Workspace</button>}
      />,
    )
    const sheet = document.querySelector('[data-mobile-sheet="true"]')
    expect(sheet).not.toBeNull()
    expect(screen.getByText('Choose workspace')).toBeTruthy()
    const search = screen.getByRole('searchbox', { name: 'Search workspaces' })
    expect(document.activeElement).not.toBe(search)

    fireEvent.click(screen.getByRole('menuitem', { name: 'Beta' }))
    expect(onSelect).toHaveBeenCalledWith('beta')

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('switches dynamically between mobile bottom sheet and desktop popover when viewport changes', () => {
    const media = stubResponsiveMedia({ [MOBILE_SHEET_QUERY]: true, '(pointer: fine)': false })
    render(
      <Menu
        open
        portal
        sheetTitle="Choose mode"
        items={[{ id: 'default', label: 'Default' }]}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        anchor={<button type="button">Mode</button>}
      />,
    )
    expect(document.querySelector('[data-mobile-sheet="true"]')).not.toBeNull()
    expect(screen.getByText('Choose mode')).toBeTruthy()

    // Simulate expanding to a tablet or rotating to a wide large-screen layout.
    act(() => { media.setMatches(MOBILE_SHEET_QUERY, false) })
    expect(document.querySelector('[data-mobile-sheet="true"]')).toBeNull()
    expect(screen.queryByText('Choose mode')).toBeNull()
    expect(screen.getByRole('menu')).toBeTruthy()

    // Narrowing back restores the mobile bottom sheet live.
    act(() => { media.setMatches(MOBILE_SHEET_QUERY, true) })
    expect(document.querySelector('[data-mobile-sheet="true"]')).not.toBeNull()
    expect(screen.getByText('Choose mode')).toBeTruthy()
  })

  it('dismisses on downward swipe past threshold and springs back on short drags', () => {
    stubResponsiveMedia({ [MOBILE_SHEET_QUERY]: true, '(pointer: fine)': false })
    const onClose = vi.fn()
    render(
      <Menu
        open
        portal
        sheetTitle="Access mode"
        items={[{ id: 'ro', label: 'Read Only' }]}
        onSelect={vi.fn()}
        onClose={onClose}
        anchor={<button type="button">Access</button>}
      />,
    )
    const sheet = document.querySelector<HTMLElement>('[data-mobile-sheet="true"]')!
    const chrome = sheet.querySelector<HTMLElement>('[data-sheet-drag]')!

    // Short slow drag does not dismiss.
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
    fireEvent.touchStart(chrome, { touches: [{ clientX: 100, clientY: 200 }] })
    fireEvent.touchMove(chrome, { touches: [{ clientX: 100, clientY: 230 }] })
    now.mockReturnValue(1500)
    fireEvent.touchEnd(chrome)
    expect(onClose).not.toHaveBeenCalled()

    // Drag past 72px dismisses the sheet and hands the current offset to CSS exit animation.
    now.mockReturnValue(2000)
    fireEvent.touchStart(chrome, { touches: [{ clientX: 100, clientY: 200 }] })
    fireEvent.touchMove(chrome, { touches: [{ clientX: 100, clientY: 310 }] })
    now.mockReturnValue(2300)
    fireEvent.touchEnd(chrome)
    expect(sheet.style.getPropertyValue('--dsh-sheet-exit-y')).toBe('110px')
    expect(onClose).toHaveBeenCalledOnce()
    now.mockRestore()
  })

  it('supports body-top swipe dismissal while yielding to scrolled inner containers and text inputs', () => {
    stubResponsiveMedia({ [MOBILE_SHEET_QUERY]: true, '(pointer: fine)': false })
    const onClose = vi.fn()
    render(
      <Modal open mobileSheet title="Details" closeLabel="Close" onClose={onClose}>
        <input aria-label="Note" />
        <div data-testid="scroller" style={{ overflowY: 'auto' }}>
          <div data-testid="content">Body row</div>
        </div>
      </Modal>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Details' })
    const input = screen.getByRole('textbox', { name: 'Note' })
    const scroller = screen.getByTestId('scroller')
    const content = screen.getByTestId('content')
    const handle = dialog.querySelector<HTMLElement>('[data-sheet-drag]')!

    // Touching an input field does not hijack drag-to-dismiss.
    fireEvent.touchStart(input, { touches: [{ clientX: 100, clientY: 200 }] })
    fireEvent.touchMove(input, { touches: [{ clientX: 100, clientY: 320 }] })
    fireEvent.touchEnd(input)
    expect(onClose).not.toHaveBeenCalled()

    // Touching inside a scrolled container does not dismiss until scrolled back to top.
    scroller.scrollTop = 40
    fireEvent.touchStart(content, { touches: [{ clientX: 100, clientY: 200 }] })
    fireEvent.touchMove(content, { touches: [{ clientX: 100, clientY: 320 }] })
    fireEvent.touchEnd(content)
    expect(onClose).not.toHaveBeenCalled()

    // Starting at top and scrolling down before crossing threshold cancels sheet drag.
    scroller.scrollTop = 0
    fireEvent.touchStart(content, { touches: [{ clientX: 100, clientY: 200 }] })
    scroller.scrollTop = 12
    fireEvent.touchMove(content, { touches: [{ clientX: 100, clientY: 320 }] })
    fireEvent.touchEnd(content)
    expect(onClose).not.toHaveBeenCalled()

    // Touching the drag handle dismisses even when the inner container is scrolled.
    fireEvent.touchStart(handle, { touches: [{ clientX: 100, clientY: 200 }] })
    fireEvent.touchMove(handle, { touches: [{ clientX: 100, clientY: 320 }] })
    fireEvent.touchCancel(handle)
    expect(onClose).not.toHaveBeenCalled()

    // Body drag at scrollTop === 0 dismisses cleanly.
    scroller.scrollTop = 0
    fireEvent.touchStart(content, { touches: [{ clientX: 100, clientY: 200 }] })
    fireEvent.touchMove(content, { touches: [{ clientX: 100, clientY: 320 }] })
    fireEvent.touchEnd(content)
    expect(onClose).toHaveBeenCalledOnce()
  })
})

describe('Mobile click tooltips and hover cards', () => {
  it('opens Tooltip openOnClick as a Material 3 bottom sheet on narrow touch screens', () => {
    stubResponsiveMedia({ [MOBILE_SHEET_QUERY]: true, '(pointer: fine)': false })
    render(
      <Tooltip label="Mode switching is disabled in active conversations." sheetTitle="Mode locked" openOnClick portal>
        <button type="button" aria-label="Mode">Default</button>
      </Tooltip>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Mode' }))
    const dialog = screen.getByRole('dialog', { name: 'Mode locked' })
    expect(dialog.getAttribute('data-mobile-sheet-active')).toBe('true')
    expect(screen.getByText('Mode switching is disabled in active conversations.')).toBeTruthy()
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('opens HoverCard openOnClick as a Material 3 bottom sheet on narrow touch screens', () => {
    stubResponsiveMedia({ [MOBILE_SHEET_QUERY]: true, '(pointer: fine)': false })
    render(
      <HoverCard
        inline
        openOnClick
        sheetTitle="Balance details"
        anchor={<button type="button">Balance</button>}
        content={<div>Account details</div>}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Balance' }))
    const dialog = screen.getByRole('dialog', { name: 'Balance details' })
    expect(dialog.getAttribute('data-mobile-sheet-active')).toBe('true')
    expect(screen.getByText('Account details')).toBeTruthy()
  })

  it('retains modal sheet and lightbox exit paint for Material 3 durations', () => {
    vi.useFakeTimers()
    stubResponsiveMedia({ [MOBILE_SHEET_QUERY]: true, '(pointer: fine)': false })
    const modalView = render(
      <Modal open mobileSheet title="Balance" closeLabel="Close" onClose={vi.fn()}>
        <span>Current balance</span>
      </Modal>,
    )
    const sheet = screen.getByRole('dialog', { name: 'Balance' })
    modalView.rerender(
      <Modal open={false} mobileSheet title="" closeLabel="Close" onClose={vi.fn()} />,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(sheet.textContent).toContain('Current balance')
    act(() => { vi.advanceTimersByTime(150) })
    expect(document.contains(sheet)).toBe(true)
    act(() => { vi.advanceTimersByTime(50) })
    expect(document.contains(sheet)).toBe(false)

    const lightboxView = render(
      <ImageLightbox open src="blob:img" alt="Preview" labels={{ dialog: 'Image', close: 'Close' }} onClose={vi.fn()} />,
    )
    const lightbox = screen.getByRole('dialog', { name: 'Image' })
    lightboxView.rerender(
      <ImageLightbox open={false} src="blob:img" alt="Preview" labels={{ dialog: 'Image', close: 'Close' }} onClose={vi.fn()} />,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.contains(lightbox)).toBe(true)
    act(() => { vi.advanceTimersByTime(150) })
    expect(document.contains(lightbox)).toBe(false)
    vi.useRealTimers()
  })
})

describe('Modal full-page responsive presentation', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-windows-titlebar')
    delete document.documentElement.dataset.platform
  })

  it('expands opted-in modals full-page on tablet touch viewports while keeping large monitors and desktop shells centered', () => {
    const media = stubResponsiveMedia({
      [FULLPAGE_MODAL_QUERY]: true,
      '(min-width: 961px) and (min-height: 821px)': false,
    })
    render(
      <Modal open mobileFullscreen title="About" closeLabel="Close" onClose={vi.fn()}>
        <p>Details</p>
      </Modal>,
    )
    expect(screen.getByRole('dialog').getAttribute('data-mobile-fullscreen-active')).toBe('true')

    // Expanding onto a large monitor returns the modal to its centered floating card.
    act(() => {
      media.setMatches(FULLPAGE_MODAL_QUERY, false)
      media.setMatches('(min-width: 961px) and (min-height: 821px)', true)
    })
    expect(screen.getByRole('dialog').getAttribute('data-mobile-fullscreen-active')).toBeNull()

    // Catch-all matchMedia stubs that report true for complementary queries stay centered.
    act(() => {
      media.setMatches(FULLPAGE_MODAL_QUERY, true)
      media.setMatches('(min-width: 961px) and (min-height: 821px)', true)
    })
    expect(screen.getByRole('dialog').getAttribute('data-mobile-fullscreen-active')).toBeNull()

    // Desktop native shells stay centered even at compact heights (Windows, macOS, and Linux).
    document.documentElement.setAttribute('data-windows-titlebar', '')
    act(() => {
      media.setMatches('(min-width: 961px) and (min-height: 821px)', false)
    })
    expect(screen.getByRole('dialog').getAttribute('data-mobile-fullscreen-active')).toBeNull()

    document.documentElement.removeAttribute('data-windows-titlebar')
    document.documentElement.dataset.platform = 'linux'
    act(() => {
      media.setMatches(FULLPAGE_MODAL_QUERY, true)
    })
    expect(screen.getByRole('dialog').getAttribute('data-mobile-fullscreen-active')).toBeNull()
  })

  it('enables useTouchMobile only on non-desktop coarse-pointer viewports', () => {
    const media = stubResponsiveMedia({ '(pointer: coarse)': true, '(pointer: fine)': false })
    function Probe() {
      return <span data-testid="touch-mobile">{String(useTouchMobile())}</span>
    }
    render(<Probe />)
    expect(screen.getByTestId('touch-mobile').textContent).toBe('true')

    act(() => { media.setMatches('(pointer: fine)', true) })
    expect(screen.getByTestId('touch-mobile').textContent).toBe('false')

    act(() => { media.setMatches('(pointer: fine)', false) })
    expect(screen.getByTestId('touch-mobile').textContent).toBe('true')

    document.documentElement.dataset.platform = 'win32'
    act(() => { media.setMatches('(pointer: coarse)', false) })
    act(() => { media.setMatches('(pointer: coarse)', true) })
    expect(screen.getByTestId('touch-mobile').textContent).toBe('false')
  })
})
