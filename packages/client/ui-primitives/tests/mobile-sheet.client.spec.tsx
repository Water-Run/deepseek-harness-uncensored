// @vitest-environment jsdom
/** Mobile bottom-sheet presentation, dynamic viewport switching, and swipe-down dismissal. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FULLPAGE_MODAL_QUERY, Menu, MOBILE_SHEET_QUERY, Modal } from '../src/client/index.ts'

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

    // Drag past 72px dismisses the sheet.
    now.mockReturnValue(2000)
    fireEvent.touchStart(chrome, { touches: [{ clientX: 100, clientY: 200 }] })
    fireEvent.touchMove(chrome, { touches: [{ clientX: 100, clientY: 310 }] })
    now.mockReturnValue(2300)
    fireEvent.touchEnd(chrome)
    expect(onClose).toHaveBeenCalledOnce()
    now.mockRestore()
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

    // Desktop native shells stay centered even at compact heights.
    document.documentElement.setAttribute('data-windows-titlebar', '')
    act(() => {
      media.setMatches('(min-width: 961px) and (min-height: 821px)', false)
    })
    expect(screen.getByRole('dialog').getAttribute('data-mobile-fullscreen-active')).toBeNull()
  })
})
