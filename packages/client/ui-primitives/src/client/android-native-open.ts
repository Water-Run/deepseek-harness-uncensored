/**
 * Single shared bridge to the local Android WebView's `DshuNativeOpen`
 * WebMessageListener so workspace openers, document previews, and deliverable
 * cards share one response listener without overwriting each other.
 */

/** Actions accepted by Android's `DshuNativeOpen` message handler. */
export type AndroidNativeOpenAction = 'reveal' | 'open' | 'open-external' | 'terminal'

/** Handler id representing Android's built-in code/document/media Viewer. */
export const ANDROID_NATIVE_VIEWER_ID = 'android-viewer'

/** Handler id representing Android's system app chooser via FileProvider. */
export const ANDROID_NATIVE_EXTERNAL_ID = 'android-external'

interface AndroidNativeOpenBridge {
  postMessage(message: string): void
  onmessage: ((event: MessageEvent<unknown>) => void) | null
}

const REQUEST_TIMEOUT_MS = 10_000

let nextRequestId = 0
let attachedBridge: AndroidNativeOpenBridge | undefined
const pending = new Map<number, { resolve: (ok: boolean) => void; timer: ReturnType<typeof setTimeout> }>()

function readBridge(): AndroidNativeOpenBridge | undefined {
  const candidate = (globalThis as typeof globalThis & { DshuNativeOpen?: AndroidNativeOpenBridge }).DshuNativeOpen
  return typeof candidate?.postMessage === 'function' ? candidate : undefined
}

function failAllPending(): void {
  for (const [id, entry] of pending) {
    clearTimeout(entry.timer)
    pending.delete(id)
    entry.resolve(false)
  }
}

function attachBridge(bridge: AndroidNativeOpenBridge): void {
  if (attachedBridge === bridge) return
  if (attachedBridge !== undefined) {
    attachedBridge.onmessage = null
    failAllPending()
  }
  attachedBridge = bridge
  bridge.onmessage = ({ data }) => {
    if (typeof data !== 'string') return
    let parsed: unknown
    try {
      parsed = JSON.parse(data)
    } catch (_malformed) {
      return
    }
    if (typeof parsed !== 'object' || parsed === null) return
    const record = parsed as Record<string, unknown>
    if (typeof record.id !== 'number') return
    const entry = pending.get(record.id)
    if (entry === undefined) return
    clearTimeout(entry.timer)
    pending.delete(record.id)
    entry.resolve(record.ok === true)
  }
}

/**
 * Test whether the page is hosted in the local Android WebView with native file/terminal routing.
 * @returns whether `DshuNativeOpen` is exposed on the global scope.
 */
export function hasAndroidNativeOpen(): boolean {
  return readBridge() !== undefined
}

/**
 * Ask the local Android shell to reveal or open an absolute path or start a terminal there.
 * @param action - native Android target (`reveal`, `open`, `open-external`, or `terminal`).
 * @param path - absolute path inside the Android Linux environment.
 * @returns whether Android accepted and executed the action; never rejects.
 */
export function invokeAndroidNativeOpen(action: AndroidNativeOpenAction, path: string): Promise<boolean> {
  const bridge = readBridge()
  if (bridge === undefined || !path.startsWith('/')) return Promise.resolve(false)
  attachBridge(bridge)
  const id = ++nextRequestId
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      resolve(false)
    }, REQUEST_TIMEOUT_MS)
    pending.set(id, { resolve, timer })
    try {
      bridge.postMessage(JSON.stringify({ id, action, path }))
    } catch (_postFailed) {
      clearTimeout(timer)
      pending.delete(id)
      resolve(false)
    }
  })
}
