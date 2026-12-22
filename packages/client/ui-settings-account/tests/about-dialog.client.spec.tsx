// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { AboutDialog } from '../src/client/AboutDialog.tsx'
import { en, zh } from '../src/client/locales.ts'

afterEach(() => { cleanup(); localStorage.removeItem('dshu.update.github.retry'); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it.each([en, zh])('retains a rate limit across closing and reopens manual checking after its deadline', async (locale) => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-16T10:00:00Z'))
  vi.stubEnv('DSH_CLIENT_FORK_VERSION', '2026.11.16.3')
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'retry-after': '60' } }))
    .mockResolvedValueOnce(Response.json({ tag_name: 'v2026.11.16.3', prerelease: false,
      html_url: 'https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.11.16.3' }))
  const archive = vi.fn(async () => new Response('not available', { status: 404 }))
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => url.startsWith('https://raw.githubusercontent.com/')
    ? archive() : fetcher(url, init))
  const props = { t: makeTranslate(locale), close: vi.fn() }
  let view: ReturnType<typeof render>
  await act(async () => { view = render(<AboutDialog {...props} />) })
  const button = screen.getByRole<HTMLButtonElement>('button', { name: locale.aboutCheck })
  expect(button.disabled).toBe(true)
  expect(screen.getByRole('status').textContent).toContain(locale.aboutRateLimitedUntil.split('{time}')[0])
  fireEvent.click(button)
  expect(fetcher).toHaveBeenCalledTimes(1)
  await act(async () => { view.rerender(<AboutDialog {...props} open={false} />) })
  await act(async () => { view.rerender(<AboutDialog {...props} open />) })
  expect(fetcher).toHaveBeenCalledTimes(1)
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
  expect(screen.getByRole<HTMLButtonElement>('button', { name: locale.aboutCheck }).disabled).toBe(false)
  expect(fetcher).toHaveBeenCalledTimes(1)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: locale.aboutCheck })) })
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(archive).toHaveBeenCalledTimes(1)
  expect(screen.getByText(locale.aboutLatest)).toBeTruthy()
})

it.each([en, zh])('distinguishes a forbidden check from a proven rate limit', async (locale) => {
  vi.stubEnv('DSH_CLIENT_FORK_VERSION', '2026.11.16.3')
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 403 })))
  render(<AboutDialog t={makeTranslate(locale)} close={vi.fn()} />)
  expect(await screen.findByText(locale.aboutForbidden)).toBeTruthy()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: locale.aboutCheck }).disabled).toBe(false)
})

it('checks releases only while open and cancels each dismissed request', async () => {
  vi.stubEnv('DSH_CLIENT_FORK_VERSION', '0.1.0')
  const signals: AbortSignal[] = []
  const fetcher = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
    const signal = init.signal!
    signals.push(signal)
    signal.addEventListener('abort', () => { reject(new DOMException('Dismissed', 'AbortError')) }, { once: true })
  }))
  vi.stubGlobal('fetch', fetcher)
  const props = { t: makeTranslate(en), close: vi.fn() }
  const view = render(<AboutDialog {...props} open={false} />)
  expect(fetcher).not.toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()
  view.rerender(<AboutDialog {...props} open />)
  await waitFor(() => { expect(fetcher).toHaveBeenCalledTimes(1) })
  view.rerender(<AboutDialog {...props} open={false} />)
  expect(signals[0]!.aborted).toBe(true)
  view.rerender(<AboutDialog {...props} open />)
  await waitFor(() => { expect(fetcher).toHaveBeenCalledTimes(2) })
  expect(signals[1]!.aborted).toBe(false)
  view.unmount()
  expect(signals[1]!.aborted).toBe(true)
})

it.each([en, zh])('shows the maintainer and separates product and foundation versions', async (locale) => {
  vi.stubEnv('DSH_CLIENT_FORK_VERSION', '0.1.0')
  vi.stubEnv('DSH_CLIENT_UPSTREAM_VERSION', '0.2.2-rc.5')
  vi.stubEnv('DSH_CLIENT_UPSTREAM_COMMIT', '9c2670d3bce5275e0d1610272958121af87787bb')
  vi.stubEnv('DSH_CLIENT_COMMIT_HASH', 'abc1234')
  vi.stubEnv('DSH_CLIENT_BUILD_TIME', '2026-10-26T01:00:00.000Z')
  vi.stubEnv('DSH_CLIENT_REA_VERSION', '6.10.1')
  vi.stubEnv('DSH_CLIENT_REA_COMMIT', 'd74549e495c58eb4a560279fd9f05508401ea0a0')
  vi.stubEnv('DSH_CLIENT_REA_DATE', '2026-11-12T08:58:30Z')
  vi.stubEnv('DSH_CLIENT_REA_REPOSITORY', 'https://github.com/morluto/rea')
  vi.stubEnv('DSH_CLIENT_SEEP_COMMIT', '8d28320793ed566b04634259217769cb9d5945de')
  vi.stubEnv('DSH_CLIENT_SEEP_DATE', '2026-12-07T12:46:19.000Z')
  vi.stubEnv('DSH_CLIENT_SEEP_REPOSITORY', 'https://github.com/angusdevgo/Seep-Reverse-Lab')
  vi.stubEnv('DSH_CLIENT_SEEP_ARTICLES', '294')
  vi.stubEnv('DSH_CLIENT_SEEP_NOTES', '10')
  vi.stubEnv('DSH_CLIENT_SEEP_REFERENCES', '39')
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([])))
  render(<AboutDialog t={makeTranslate(locale)} close={vi.fn()} />)
  expect(screen.getByRole('link', { name: 'WaterRun' }).getAttribute('href')).toBe('https://github.com/Water-Run')
  expect(screen.getByRole('link', { name: locale.aboutBasedOn.replace('{version}', '0.2.2-rc.5') }).getAttribute('href'))
    .toBe('https://github.com/deepseek-ai/deepseek-harness/commit/9c2670d3bce5275e0d1610272958121af87787bb')
  expect(screen.getByRole('link', { name: locale.licenseName }).getAttribute('href')).toMatch(/\/blob\/abc1234\/LICENSE$/u)
  expect(screen.getByRole('link', { name: locale.aboutThirdParty }).getAttribute('href')).toMatch(/\/blob\/abc1234\/THIRD_PARTY_NOTICES\.md$/u)
  expect(screen.getByText('0.1.0')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'REA 6.10.1' }).getAttribute('href')).toBe('https://github.com/morluto/rea')
  expect(screen.getByRole('link', { name: 'd74549e495c5' }).getAttribute('href')).toBe('https://github.com/morluto/rea/commit/d74549e495c58eb4a560279fd9f05508401ea0a0')
  expect(screen.getByRole('heading', { name: locale.aboutSeep })).toBeTruthy()
  expect(screen.getByRole('link', { name: '8d28320793ed' }).getAttribute('href'))
    .toBe('https://github.com/angusdevgo/Seep-Reverse-Lab/commit/8d28320793ed566b04634259217769cb9d5945de')
  expect(screen.getByRole('link', { name: 'abc1234' }).getAttribute('href')).toMatch(/\/commit\/abc1234$/u)
  const overview = screen.getByRole('tab', { name: locale.aboutOverview })
  fireEvent.keyDown(overview, { key: 'ArrowRight' })
  const panel = screen.getByRole('tabpanel', { name: locale.aboutBuild })
  expect(panel.textContent).toContain('d74549e495c58eb4a560279fd9f05508401ea0a0')
  fireEvent.click(screen.getByRole('tab', { name: locale.aboutComponents }))
  expect(screen.getByText(locale.aboutReaEngines)).toBeTruthy()
  expect(screen.getByText(locale.aboutSeepNote.replace('{articles}', '294').replace('{notes}', '10').replace('{references}', '39'))).toBeTruthy()
  expect(await screen.findByText(locale.aboutNoRelease)).toBeTruthy()
})

it('fades in instead of resizing the 940px card', async () => {
  vi.stubEnv('DSH_CLIENT_FORK_VERSION', '0.1.0')
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([])))
  render(<AboutDialog t={makeTranslate(en)} close={vi.fn()} />)
  expect(screen.getByRole('dialog').getAttribute('data-enter')).toBe('fade')
  expect(screen.queryByRole('heading', { name: en.aboutSeep })).toBeNull()
  expect(await screen.findByText(en.aboutNoRelease)).toBeTruthy()
})

it('opens the Desktop updater without querying GitHub again from About', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const openUpdates = vi.fn(async () => {})
  render(<AboutDialog t={makeTranslate(zh)} close={vi.fn()} openUpdates={openUpdates} />)
  fireEvent.click(screen.getByRole('button', { name: zh.aboutCheck }))
  expect(openUpdates).toHaveBeenCalledOnce()
  expect(fetch).not.toHaveBeenCalled()
  openUpdates.mockRejectedValueOnce(new Error('offline'))
  fireEvent.click(screen.getByRole('button', { name: zh.aboutCheck }))
  expect((await screen.findByRole('alert')).textContent).toBe(zh.aboutFailed)
})
