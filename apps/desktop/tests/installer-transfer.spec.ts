/** Installer download controls, range validation and integrity across changed connections. */
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { CancellationToken, CancellationError } from 'builder-util-runtime'
import { expect, it, onTestFinished, vi } from 'vitest'
import { downloadRoute, InstallerTransfer, type DownloadRoute } from '../src/updates/installer-transfer.ts'

const url = new URL('https://github.com/owner/repo/releases/download/v1/example.exe')
const bytes = Buffer.from('first-second')
const file = { url: url.href, size: bytes.length, sha512: createHash('sha512').update(bytes).digest('base64') }

async function fixture(request: (url: string, init: RequestInit) => Promise<Response>) {
  const dir = await mkdtemp(join(tmpdir(), 'dshu-transfer-'))
  const destination = join(dir, 'installer')
  const routes: DownloadRoute[] = []
  const transfer = new InstallerTransfer([file], 'system', async (route) => { routes.push(route); return request }, 5000)
  const cancellationToken = new CancellationToken()
  const onProgress = vi.fn()
  const pending = transfer.download(url, destination, { sha512: file.sha512, cancellationToken, onProgress })
  onTestFinished(async () => {
    cancellationToken.cancel()
    await Promise.allSettled([pending])
    await rm(dir, { recursive: true, maxRetries: 4 })
  })
  return { transfer, routes, cancellationToken, pending, destination, onProgress }
}

it.each(['accepted', 'ignored', 'mismatch'] as const)('resumes a paused download when Range is %s', async (mode) => {
  const written = Promise.withResolvers<undefined>()
  let count = 0
  const f = await fixture(async (_url, init) => {
    if (count++ === 0) {
      return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes.subarray(0, 6))
          init.signal?.addEventListener('abort', () => { controller.error(new Error('paused')) })
        },
        pull() { written.resolve(undefined) },
      }, { highWaterMark: 0 }))
    }
    expect(new Headers(init.headers).get('range')).toBe('bytes=6-')
    if (mode === 'ignored') return new Response(bytes)
    return new Response(bytes.subarray(6), {
      status: 206, headers: { 'Content-Range': mode === 'accepted' ? 'bytes 6-11/12' : 'bytes 5-10/12' },
    })
  })
  await written.promise
  f.transfer.pause()
  expect(f.routes).toEqual(['system'])
  f.transfer.resume('direct')
  if (mode === 'mismatch') await expect(f.pending).rejects.toThrow('unexpected byte range')
  else {
    expect(await readFile(await f.pending)).toEqual(bytes)
    expect(f.onProgress).toHaveBeenCalledWith(expect.objectContaining({ transferred: bytes.length, percent: 100 }))
  }
  expect(f.routes).toEqual(['system', 'direct'])
})

it('cancels an idle paused connection without publishing a partial installer', async () => {
  const started = Promise.withResolvers<undefined>()
  const f = await fixture(async (_url, init) => {
    started.resolve(undefined)
    return new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => { reject(new Error('aborted')) })
    })
  })
  await started.promise
  f.transfer.pause()
  f.cancellationToken.cancel()
  await expect(f.pending).rejects.toBeInstanceOf(CancellationError)
  expect(f.routes).toHaveLength(1)
})

it('rejects modified bytes of the declared size without retrying', async () => {
  const f = await fixture(async () => new Response(Buffer.alloc(bytes.length)))
  await expect(f.pending).rejects.toMatchObject({ code: 'ERR_CHECKSUM_MISMATCH' })
  expect(f.routes).toHaveLength(1)
})

it.each([403, 429])('leaves HTTP %i for manual recovery without an automatic retry', async (status) => {
  const request = vi.fn(async () => new Response(null, { status, headers: { 'retry-after': '90' } }))
  const f = await fixture(request)
  await expect(f.pending).rejects.toMatchObject({
    message: `desktop update: HTTP ${status}`,
    statusCode: status,
    headers: { 'retry-after': '90' },
  })
  expect(request).toHaveBeenCalledTimes(1)
})

it('retries transient statuses with a bounded delay', async () => {
  const request = vi.fn(async () => new Response(null, { status: 503 }))
  const f = await fixture(request)
  await expect(f.pending).rejects.toThrow('HTTP 503')
  expect(request).toHaveBeenCalledTimes(3)
}, 10_000)

it('accepts system, direct and local proxy settings only', () => {
  expect(downloadRoute('system')).toBe('system')
  expect(downloadRoute('direct')).toBe('direct')
  expect(downloadRoute('http://127.0.0.1:7890')).toEqual({ proxy: 'http://127.0.0.1:7890' })
  expect(downloadRoute('socks5://localhost:1080')).toEqual({ proxy: 'socks5://localhost:1080' })
  for (const invalid of ['https://mirror.example', 'http://user@localhost:123', 'http://localhost:66000', 'file:///temp', {}]) {
    expect(() => downloadRoute(invalid)).toThrow('desktop update: invalid local proxy')
  }
})

it.each(['early EOF', 'rejected read'])('resumes from the last written byte after %s and verifies all bytes', async (kind) => {
  const response = vi.fn(async (_url: string, init: RequestInit) => {
    const offset = new Headers(init.headers).get('range')
    if (offset !== null) return new Response(bytes.subarray(6), { status: 206, headers: { 'Content-Range': 'bytes 6-11/12' } })
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(bytes.subarray(0, 6)) },
      pull(controller) {
        if (kind === 'early EOF') controller.close()
        else controller.error(new Error('net::ERR_CONTENT_LENGTH_MISMATCH'))
      },
    }, { highWaterMark: 0 }))
  })
  const f = await fixture(response)
  expect(await readFile(await f.pending)).toEqual(bytes)
  expect(response).toHaveBeenCalledTimes(2)
  expect(new Headers(response.mock.calls.at(-1)?.[1].headers).get('range')).toBe('bytes=6-')
})
