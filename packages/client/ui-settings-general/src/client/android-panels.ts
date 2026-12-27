/** Bind the native Android panel preferences to the authenticated local Settings surface. */
import type { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { AndroidPanelRow, AndroidStorageRow, type PanelChoice, type PanelRowInjected, type StorageRowInjected } from './AndroidPanelRow.tsx'

interface PanelBridge {
  postMessage(message: string): void
  onmessage: ((event: MessageEvent<unknown>) => void) | null
}

/**
 * Register the optional controls for the lifetime of the local WebView.
 * @param ctx - Settings owner context.
 */
export function registerAndroidPanels(ctx: Context): void {
  const bridge = (globalThis as typeof globalThis & { DshuPanels?: PanelBridge }).DshuPanels
  if (bridge === undefined) return
  const values = createSnapshotStore<PanelChoice | null>(null)
  ctx.effect(() => {
    bridge.onmessage = ({ data }) => {
      let value: unknown
      try {
        value = typeof data === 'string' ? JSON.parse(data) : null
      } catch (_malformed) {
        values.set(null)
        return
      }
      values.set(typeof value === 'object' && value !== null
        && 'terminal' in value && typeof value.terminal === 'boolean'
        && 'files' in value && typeof value.files === 'boolean'
        ? { terminal: value.terminal, files: value.files } : null)
    }
    bridge.postMessage('read')
    return () => { bridge.onmessage = null }
  }, 'settings: Android panel preferences')
  for (const panel of ['terminal', 'files'] as const) {
    ctx.slots.inject('settings.general.item', () => ctx.slots.register({
      name: 'settings.general.item', id: `android-${panel}`, order: panel === 'terminal' ? 11 : 12, locale: 'settings',
      inject: (): PanelRowInjected => ({
        panel,
        hooks: { panelPreferences: values },
        setPanel: (enabled) => { bridge.postMessage(`${panel}:${enabled ? 'on' : 'off'}`) },
      }),
    }, AndroidPanelRow))
  }
  ctx.slots.inject('settings.general.item', () => ctx.slots.register({
    name: 'settings.general.item', id: 'android-storage', order: 13, locale: 'settings',
    inject: (): StorageRowInjected => ({ openStorage: () => { bridge.postMessage('storage') } }),
  }, AndroidStorageRow))
}
