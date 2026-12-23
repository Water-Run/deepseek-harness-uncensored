import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CancellationError, CancellationToken, HttpError } from 'builder-util-runtime'
import type { ClientRequest } from 'electron'
import { DesktopUpdateHttpExecutor } from '../src/updates/electron-updater/http-executor.ts'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function fixture() {
  const request = Object.assign(new EventEmitter(), { abort: vi.fn(() => { request.emit('abort') }) })
  const reject = vi.fn()
  new DesktopUpdateHttpExecutor(1000).addErrorAndTimeoutHandlers(request as unknown as ClientRequest, reject)
  return { request, reject }
}

describe('Electron updater inactivity deadline', () => {
  it('aborts a request that never receives headers without waiting for a Node socket event', async () => {
    const { request, reject } = fixture()
    await vi.advanceTimersByTimeAsync(1000)
    expect(reject).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: 'ETIMEDOUT' }))
    expect(request.abort).toHaveBeenCalledOnce()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('refreshes the deadline on actual response bytes rather than timing out a long active download', async () => {
    const { request, reject } = fixture()
    const response = new EventEmitter()
    request.emit('response', response)
    for (let index = 0; index < 4; index++) {
      await vi.advanceTimersByTimeAsync(900)
      response.emit('data', Buffer.from('data'))
    }
    expect(reject).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(reject).toHaveBeenCalledOnce()
    expect(response.listenerCount('data')).toBe(0)
  })

  it.each(['abort', 'error', 'redirect'])('removes the deadline on request %s', async (event) => {
    const { request, reject } = fixture()
    request.emit(event, new Error('transport failure'))
    const count = reject.mock.calls.length
    await vi.advanceTimersByTimeAsync(10_000)
    expect(request.abort).not.toHaveBeenCalled()
    expect(reject).toHaveBeenCalledTimes(count)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps waiting for headers after Electron closes the request writable stream', async () => {
    const { request, reject } = fixture()
    request.emit('finish')
    request.emit('close')
    await vi.advanceTimersByTimeAsync(1000)
    expect(reject).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: 'ETIMEDOUT' }))
  })

  it('does not leave a deadline running while completed bytes undergo verification', async () => {
    const { request, reject } = fixture()
    const response = new EventEmitter()
    request.emit('response', response)
    response.emit('end')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(reject).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([0, 999, 1.5, NaN, 2_147_483_648])('rejects invalid inactivity configuration: %s', (value) => {
    expect(() => new DesktopUpdateHttpExecutor(value)).toThrow('idle timeout')
  })

  it('routes metadata requests through the scoped isolated fetcher and preserves quota headers', async () => {
    const executor = new DesktopUpdateHttpExecutor(2000)
    const calls: { url: string; accept: string | null }[] = []
    const text = await executor.runMetadata(
      async () => async (url, init) => {
        calls.push({ url, accept: new Headers(init.headers).get('accept') })
        return new Response('version: 2026.1223.0\n', { status: 200 })
      },
      () => executor.request({ protocol: 'https:', hostname: 'github.com', path: '/org/repo/releases/latest/download/latest.yml', headers: { Accept: 'application/octet-stream' } }),
    )
    expect(text).toBe('version: 2026.1223.0\n')
    expect(calls).toEqual([{ url: 'https://github.com/org/repo/releases/latest/download/latest.yml', accept: 'application/octet-stream' }])

    const empty = await executor.runMetadata(
      async () => async () => new Response(null, { status: 204 }),
      () => executor.request({ protocol: 'https:', hostname: 'api.github.com', path: '/empty' }),
    )
    expect(empty).toBeNull()

    await expect(executor.runMetadata(
      async () => async () => new Response('rate limited', { status: 429, statusText: 'Too Many Requests', headers: { 'retry-after': '120' } }),
      () => executor.request({ protocol: 'https:', hostname: 'api.github.com', path: '/repos/org/repo/releases/latest' }),
    )).rejects.toMatchObject({ statusCode: 429, headers: { 'retry-after': '120' } })

    try {
      await executor.runMetadata(
        async () => async () => new Response('forbidden', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }),
        () => executor.request({ protocol: 'https:', hostname: 'api.github.com', path: '/repos/org/repo/releases/latest' }),
      )
      expect.unreachable('expected HttpError')
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError)
    }

    const token = new CancellationToken()
    const pending = executor.runMetadata(
      async () => async (_url, init) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => { reject(new Error('aborted')) })
      }),
      () => executor.request({ protocol: 'https:', hostname: 'github.com', path: '/slow' }, token),
    )
    token.cancel()
    await expect(pending).rejects.toBeInstanceOf(CancellationError)
    token.dispose()

    const timedOut = executor.runMetadata(
      async () => async (_url, init) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => { reject(new Error('aborted')) })
      }),
      () => executor.request({ protocol: 'https:', hostname: 'github.com', path: '/hang' }),
    )
    const rejection = expect(timedOut).rejects.toMatchObject({ code: 'ETIMEDOUT' })
    await vi.advanceTimersByTimeAsync(2000)
    await rejection
  })
})
