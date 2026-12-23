/** Public update origins have separate quotas. Only numeric retry deadlines survive restart. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { AppUpdater } from 'electron-updater'

type Source = 'feed' | 'api'
const stores = new WeakMap<AppUpdater, GithubCooldown>()
const deadline = z.number().int().nonnegative().max(8.64e15)
const schema = z.object({ feed: deadline, api: deadline })
const headers = z.record(z.string(), z.union([z.string(), z.array(z.string())]))

/** Quota failure containing only the earliest permitted request time. */
export class UpdateCooldownError extends Error {
  /** @param retryAt - Next permitted request in epoch milliseconds. */
  constructor(readonly retryAt: number) { super('desktop update: waiting for the public release source') }
}

/** builder-util-runtime serializes response headers into HttpError.message. */
function readHeaders(error: Error): Headers {
  const result = new Headers()
  const marker = '\nHeaders: '
  const offset = error.message.lastIndexOf(marker)
  let raw: unknown = 'headers' in error ? error.headers : undefined
  if (raw === undefined && offset >= 0) {
    try { raw = JSON.parse(error.message.slice(offset + marker.length)) }
    catch (_error) { return result } // An incomplete error still receives the fallback wait.
  }
  const parsed = headers.safeParse(raw)
  if (parsed.success) {
    for (const [name, value] of Object.entries(parsed.data)) {
      if (!['retry-after', 'x-ratelimit-reset', 'x-ratelimit-remaining'].includes(name.toLowerCase())) continue
      const first = Array.isArray(value) ? value[0] : value
      if (first && (/^\d+$/u.test(first) || (name.toLowerCase() === 'retry-after' && Number.isFinite(Date.parse(first))))) {
        result.set(name, first)
      }
    }
  }
  return result
}

/** Main-process cooldown shared by successive providers created for the same updater. */
export class GithubCooldown {
  private until = { api: 0, feed: 0 }

  /** @param folder - Optional Electron profile where deadlines are saved. */
  constructor(private readonly folder?: string) {
    if (folder) {
      try {
        this.until = schema.parse(JSON.parse(readFileSync(join(folder, 'release-retry.json'), 'utf8')))
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('desktop update: ignored unreadable retry deadlines')
      }
    }
  }

  /**
   * Look up the cooldown for the lifetime of the updater, including after a channel switch.
   * @param updater - Native updater that owns release discovery.
   * @param directory - Profile directory supplied by the packaged coordinator.
   * @returns Shared clock for this updater.
   */
  static forUpdater(updater: AppUpdater, directory?: string): GithubCooldown {
    const found = stores.get(updater)
    if (found) return found
    const created = new GithubCooldown(directory)
    stores.set(updater, created)
    return created
  }

  /**
   * Stop a request before opening a connection if its own source is still unavailable.
   * @param source - Static release assets or REST.
   * @throws UpdateCooldownError until the recorded deadline.
   */
  check(source: Source): void {
    if (this.until[source] > Date.now()) throw new UpdateCooldownError(this.until[source])
  }

  /**
   * Honor both server deadlines. A bare forbidden response is also never retried immediately.
   * @param source - Origin of this request.
   * @param error - HTTP status and response headers, if available.
   * @returns Safe retry information for the UI or undefined for a non-quota failure.
   */
  observe(source: Source, error: unknown): UpdateCooldownError | undefined {
    if (!(error instanceof Error) || !('statusCode' in error) || (error.statusCode !== 403 && error.statusCode !== 429)) return
    const fields = readHeaders(error)
    const now = Date.now()
    const retryHeader = fields.get('retry-after')
    const retry = retryHeader === null ? Number.NaN
      : /^\d+$/u.test(retryHeader) ? Number(retryHeader) * 1000 + now : Date.parse(retryHeader)
    const reset = fields.get('x-ratelimit-remaining') === '0' ? Number(fields.get('x-ratelimit-reset')) * 1000 : 0
    const valid = [retry, reset].filter(time => time > now && time <= 8.64e15)
    this.until[source] = Math.max(this.until[source], valid.length ? Math.max(...valid) : now + 60_000)
    if (this.folder) {
      try {
        mkdirSync(this.folder, { recursive: true, mode: 0o700 })
        writeFileSync(join(this.folder, 'release-retry.json'), JSON.stringify(this.until), { mode: 0o600 })
      } catch (_error) { console.warn('desktop update: using in-memory retry deadlines') }
    }
    return new UpdateCooldownError(this.until[source])
  }
}
