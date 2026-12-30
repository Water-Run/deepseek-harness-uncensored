// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { SponsorDialog } from '../src/client/SponsorDialog.tsx'
import { SponsorOverlay } from '../src/client/SponsorOverlay.tsx'
import {
  SPONSOR_DISPLAY_URL, SPONSOR_QR_PATH, SPONSOR_QR_ROWS, SPONSOR_QR_VIEWBOX, SPONSOR_URL, sponsorQrPath,
} from '../src/client/sponsor-qr.ts'
import { en, zh } from '../src/client/locales.ts'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

/** Independent Version 2 QR byte-mode decoder verifying the embedded matrix encodes SPONSOR_URL. */
function decodeVersion2Qr(rows: readonly string[]): string {
  const n = rows.length
  const grid = rows.map(row => Array.from(row, ch => (ch === '#' ? 1 : 0)))
  const fmtBits = [
    grid[8]![0]!, grid[8]![1]!, grid[8]![2]!, grid[8]![3]!, grid[8]![4]!, grid[8]![5]!, grid[8]![7]!, grid[8]![8]!,
    grid[7]![8]!, grid[5]![8]!, grid[4]![8]!, grid[3]![8]!, grid[2]![8]!, grid[1]![8]!, grid[0]![8]!,
  ]
  let fmt = 0
  for (const bit of fmtBits) fmt = (fmt << 1) | bit
  const mask = ((fmt ^ 0x5412) >> 10) & 7
  const isFunction = (r: number, c: number) =>
    (r < 9 && c < 9)
    || (r < 9 && c >= n - 8)
    || (r >= n - 8 && c < 9)
    || r === 6
    || c === 6
    || (Math.abs(r - 18) <= 2 && Math.abs(c - 18) <= 2)
  const maskBit = (r: number, c: number): boolean => [
    (r + c) % 2 === 0, r % 2 === 0, c % 3 === 0, (r + c) % 3 === 0,
    (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, ((r * c) % 2) + ((r * c) % 3) === 0,
    (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ][mask]!
  const bits: number[] = []
  let upward = true
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--
    for (let i = 0; i < n; i++) {
      const r = upward ? n - 1 - i : i
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx
        if (!isFunction(r, c)) bits.push(grid[r]![c]! ^ (maskBit(r, c) ? 1 : 0))
      }
    }
    upward = !upward
  }
  const read = (pos: number, len: number) => {
    let value = 0
    for (let i = 0; i < len; i++) value = (value << 1) | bits[pos + i]!
    return value
  }
  const count = read(4, 8)
  const bytes = Uint8Array.from({ length: count }, (_, i) => read(12 + i * 8, 8))
  return new TextDecoder().decode(bytes)
}

it('encodes the canonical Afdian URL in the embedded Version 2 QR matrix and builds a compact SVG path', () => {
  expect(SPONSOR_QR_ROWS).toHaveLength(25)
  for (const row of SPONSOR_QR_ROWS) expect(row).toHaveLength(25)
  expect(SPONSOR_QR_VIEWBOX).toBe(29)
  expect(decodeVersion2Qr(SPONSOR_QR_ROWS)).toBe(SPONSOR_URL)
  expect(sponsorQrPath(['##.#', '..##'], 1)).toBe('M1 1h2v1h-2zM4 1h1v1h-1zM3 2h2v1h-2z')
  expect(SPONSOR_QR_PATH.startsWith('M2 2h7v1h-7z')).toBe(true)
})

it.each([en, zh])('renders free-software statement, QR code, and external Afdian and GitHub links', (locale) => {
  vi.stubEnv('DSH_CLIENT_COMMIT_HASH', 'abc1234')
  const close = vi.fn()
  render(<SponsorDialog t={makeTranslate(locale)} close={close} />)

  expect(screen.getByRole('dialog').getAttribute('data-enter')).toBe('fade')
  expect(screen.getByText(locale.sponsorSpirit)).toBeTruthy()
  expect(screen.getByText(locale.sponsorBody.replace('{url}', SPONSOR_DISPLAY_URL))).toBeTruthy()
  expect(screen.getByRole('img', { name: locale.sponsorQrLabel.replace('{url}', SPONSOR_DISPLAY_URL) })).toBeTruthy()

  const openLink = screen.getByRole('link', { name: locale.sponsorOpen })
  expect(openLink.getAttribute('href')).toBe(SPONSOR_URL)
  expect(openLink.getAttribute('target')).toBe('_blank')
  expect(openLink.getAttribute('rel')).toBe('noreferrer')

  expect(screen.getByRole('link', { name: locale.licenseName }).getAttribute('href')).toMatch(/\/blob\/abc1234\/LICENSE$/u)
  expect(screen.getByRole('link', { name: locale.sponsorContribute }).getAttribute('href')).toMatch(/\/issues$/u)

  fireEvent.click(screen.getByRole('button', { name: locale.close }))
  expect(close).toHaveBeenCalledOnce()
})

it('copies the Afdian link and clears the transient confirmation after 2.4 seconds', async () => {
  vi.useFakeTimers()
  const writeText = vi.fn(async () => {})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

  render(<SponsorDialog t={makeTranslate(zh)} close={vi.fn()} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: zh.sponsorCopyLink })) })
  expect(writeText).toHaveBeenCalledWith(SPONSOR_URL)
  expect(screen.getByRole('status').textContent).toBe(zh.sponsorCopiedNotice.replace('{url}', SPONSOR_DISPLAY_URL))
  expect(screen.getByRole('button', { name: zh.sponsorCopied })).toBeTruthy()

  await act(async () => { await vi.advanceTimersByTimeAsync(2400) })
  expect(screen.getByRole('status').textContent).toBe('')
  expect(screen.getByRole('button', { name: zh.sponsorCopyLink })).toBeTruthy()
})

it('reports clipboard copy failure cleanly', async () => {
  const writeText = vi.fn(async () => { throw new Error('denied') })
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

  render(<SponsorDialog t={makeTranslate(en)} close={vi.fn()} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.sponsorCopyLink })) })
  expect(screen.getByRole('status').textContent).toBe(en.copyFailed)
})

it('uses native Android share bridge when available', async () => {
  const postMessage = vi.fn()
  vi.stubGlobal('DshuPanels', { postMessage })

  render(<SponsorDialog t={makeTranslate(zh)} close={vi.fn()} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: zh.sponsorShare })) })
  expect(postMessage).toHaveBeenCalledWith(JSON.stringify({
    action: 'share',
    title: zh.sponsorShareTitle,
    text: zh.sponsorShareText,
    url: SPONSOR_URL,
  }))
})

it('uses Web Share API when available, ignores user cancellation, and falls back to clipboard on share error', async () => {
  const share = vi.fn(async () => {})
  const writeText = vi.fn(async () => {})
  Object.defineProperty(navigator, 'share', { value: share, configurable: true })
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

  render(<SponsorDialog t={makeTranslate(en)} close={vi.fn()} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.sponsorShare })) })
  expect(share).toHaveBeenCalledWith({
    title: en.sponsorShareTitle,
    text: en.sponsorShareText,
    url: SPONSOR_URL,
  })
  expect(writeText).not.toHaveBeenCalled()

  share.mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'))
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.sponsorShare })) })
  expect(writeText).not.toHaveBeenCalled()
  expect(screen.getByRole('status').textContent).toBe('')

  share.mockRejectedValueOnce(new Error('not supported'))
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.sponsorShare })) })
  expect(writeText).toHaveBeenCalledWith(`${en.sponsorShareText} ${SPONSOR_URL}`)
  expect(screen.getByRole('status').textContent).toBe(en.sponsorSharedNotice)

  share.mockRejectedValueOnce(new Error('not supported'))
  writeText.mockRejectedValueOnce(new Error('clipboard unavailable'))
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.sponsorCopied })) })
  expect(screen.getByRole('status').textContent).toBe(en.sponsorShareFailed)
})

it('falls back to clipboard sharing when Web Share API is unavailable', async () => {
  const writeText = vi.fn(async () => {})
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

  render(<SponsorDialog t={makeTranslate(zh)} close={vi.fn()} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: zh.sponsorShare })) })
  expect(writeText).toHaveBeenCalledWith(`${zh.sponsorShareText} ${SPONSOR_URL}`)
  expect(screen.getByRole('status').textContent).toBe(zh.sponsorSharedNotice)
})

it('clears feedback when closed and mounts through SponsorOverlay', async () => {
  const writeText = vi.fn(async () => {})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const close = vi.fn()
  const overlayProps = {
    close,
    t: makeTranslate(en),
    useSponsor: <T,>(select: (value: boolean) => T) => select(true),
  } as Parameters<typeof SponsorOverlay>[0]
  const view = render(<SponsorOverlay {...overlayProps} />)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.sponsorCopyLink })) })
  expect(screen.getByRole('status').textContent).toContain(SPONSOR_DISPLAY_URL)

  view.rerender(<SponsorOverlay {...overlayProps} useSponsor={select => select(false)} />)
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('switches to a top back bar in mobile fullscreen viewports', () => {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: query.includes('max-width: 600px') || query.includes('pointer: coarse'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })))
  const close = vi.fn()
  render(<SponsorDialog t={makeTranslate(zh)} close={close} />)
  expect(screen.getByText(zh.sponsorTitle)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: zh.close }))
  expect(close).toHaveBeenCalledOnce()
})
