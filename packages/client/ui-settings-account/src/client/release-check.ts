/** One release check per build, shared by the startup reminder and the About dialog. */
import { parseCalendarVersion } from '@deepseek-ai/dsh-product-version'
import { classifyReleases, loadForkRelease, type ReleaseNotice } from './release-status.ts'

const RETRY_KEY = 'dshu.update.github.retry'
const ARCHIVE = 'https://raw.githubusercontent.com/Water-Run/deepseek-harness-uncensored/main/发布稿/README.md'
const RELEASES = 'https://github.com/Water-Run/deepseek-harness-uncensored/releases'
const cancelled: ReleaseNotice = { phase: 'failed', message: 'cancelled' }

interface Flight {
  controller: AbortController
  users: number
  promise: Promise<ReleaseNotice>
}
interface State {
  active?: Flight | undefined
  last?: { notice: ReleaseNotice; time: number }
  retryAt?: number
}
const sessions = new WeakMap<typeof fetch, Map<string, State>>()

function deadline(): number {
  if (!('localStorage' in globalThis)) return 0
  try {
    const time = Number(globalThis.localStorage.getItem(RETRY_KEY))
    return Number.isSafeInteger(time) && time > Date.now() && time <= 8.64e15 ? time : 0
  } catch (_error) { return 0 } // Storage may be unavailable in private Web sessions.
}

async function readArchivedUpdate(fetcher: typeof fetch, current: string, signal: AbortSignal): Promise<ReleaseNotice | undefined> {
  const response = await fetcher(ARCHIVE, { signal, credentials: 'omit', redirect: 'error' })
  if (!response.ok) return
  const text = await response.text()
  const releases = Array.from(text.matchAll(/^\|\s*\[(\d{4}\.\d{2}\.\d{2}\.\d+)\]\(Release-\1\.md\)\s*\|/gmu), match => ({
    version: match[1] ?? '', prerelease: false, url: `${RELEASES}/tag/v${match[1]}`,
  }))
  const result = classifyReleases(current, releases)
  return result.phase === 'available' ? result : undefined
}

/** Archived release notes may identify a newer public tag. They cannot establish that the device is current. */
async function archivedUpdate(fetcher: typeof fetch, current: string, signal: AbortSignal): Promise<ReleaseNotice | undefined> {
  try {
    return await readArchivedUpdate(fetcher, current, signal)
  } catch (_error) {
    // Keep the original rate-limit status when GitHub's archive is also unreachable.
  }
}

async function query(fetcher: typeof fetch, current: string, signal: AbortSignal, timeoutMs: number, state: State) {
  const start = Date.now()
  const result = await loadForkRelease(fetcher, current, { signal, timeoutMs })
  if (result.message !== 'rate-limited' || !result.retryAt) return result
  state.retryAt = result.retryAt
  if (parseCalendarVersion(current)) {
    try { if ('localStorage' in globalThis) globalThis.localStorage.setItem(RETRY_KEY, String(Math.max(deadline(), result.retryAt))) }
    catch (_error) { /* The in-memory deadline still protects this window. */ }
    const remaining = timeoutMs - (Date.now() - start)
    if (remaining > 0 && !signal.aborted) {
      const archive = await archivedUpdate(fetcher, current, AbortSignal.any([signal, AbortSignal.timeout(remaining)]))
      if (archive) return { ...archive, retryAt: result.retryAt }
    }
  }
  return { ...result, url: RELEASES + '/latest' }
}

/**
 * Join an active check. A manual action may refresh a cached result, never a rate-limited origin.
 * @param fetcher - Web transport.
 * @param current - Product build under comparison.
 * @param options - Per-view cancellation, manual intent and overall deadline.
 * @returns A release observation, or cancellation for only the dismissed view.
 */
export async function checkRelease(fetcher: typeof fetch, current: string, options: {
  signal: AbortSignal
  timeoutMs: number
  manual?: boolean
}): Promise<ReleaseNotice> {
  if (options.signal.aborted) return cancelled
  const builds = sessions.get(fetcher) ?? new Map<string, State>()
  sessions.set(fetcher, builds)
  const state: State = builds.get(current) ?? {}
  builds.set(current, state)
  const now = Date.now()
  if (!state.active) {
    const retryAt = Math.max(state.retryAt ?? 0, parseCalendarVersion(current) ? deadline() : 0)
    if (retryAt > now) {
      if (state.last?.notice.phase === 'available') return { ...state.last.notice, retryAt }
      return { phase: 'failed', message: 'rate-limited', retryAt, url: RELEASES + '/latest' }
    }
    const last = state.last
    if (last && !options.manual && now >= last.time && now - last.time < 600_000 && !last.notice.retryAt
      && (last.notice.phase === 'available' || last.notice.phase === 'latest')) return last.notice
    const controller = new AbortController()
    const promise = query(fetcher, current, controller.signal, options.timeoutMs, state).then((notice) => {
      if (!controller.signal.aborted) state.last = { notice, time: Date.now() }
      return notice
    }).finally(() => { if (state.active?.controller === controller) state.active = undefined })
    state.active = { controller, users: 0, promise }
  }
  const active = state.active
  active.users++
  const stopped = Promise.withResolvers<ReleaseNotice>()
  let released = false
  const release = () => {
    if (released) return
    released = true
    if (--active.users === 0 && state.active === active) {
      state.active = undefined
      active.controller.abort()
    }
  }
  const abort = () => { release(); stopped.resolve(cancelled) }
  options.signal.addEventListener('abort', abort, { once: true })
  try { return await Promise.race([active.promise, stopped.promise]) }
  finally {
    options.signal.removeEventListener('abort', abort)
    release()
  }
}
