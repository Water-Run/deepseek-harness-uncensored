/** Bind native Android shell settings and actions to the authenticated local Settings surface. */
import type { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import {
  AndroidActionRow,
  AndroidSwitchRow,
  type AndroidActionKey,
  type AndroidActionRowInjected,
  type AndroidSettingsState,
  type AndroidSwitchKey,
  type AndroidSwitchRowInjected,
} from './AndroidPanelRow.tsx'
import type { SettingsKey } from './locales.ts'

interface PanelBridge {
  postMessage(message: string): void
  onmessage: ((event: MessageEvent<unknown>) => void) | null
}

function parseSettings(data: unknown): AndroidSettingsState | null {
  let value: unknown
  try {
    value = typeof data === 'string' ? JSON.parse(data) : null
  } catch (_malformed) {
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (typeof record.fullSwipe !== 'boolean' || typeof record.wakeLock !== 'boolean') return null
  return {
    fullSwipe: record.fullSwipe,
    wakeLock: record.wakeLock,
    wakeLockAvailable: typeof record.wakeLockAvailable === 'boolean' ? record.wakeLockAvailable : true,
  }
}

const SWITCH_ENTRIES: readonly {
  id: string
  order: number
  setting: AndroidSwitchKey
  titleKey: SettingsKey
  descriptionKey: SettingsKey
}[] = [
  {
    id: 'android-full-swipe',
    order: 71,
    setting: 'fullSwipe',
    titleKey: 'android.fullSwipe',
    descriptionKey: 'android.fullSwipeDescription',
  },
  {
    id: 'android-wake-lock',
    order: 72,
    setting: 'wakeLock',
    titleKey: 'android.wakeLock',
    descriptionKey: 'android.wakeLockDescription',
  },
]

const ACTION_ENTRIES: readonly {
  id: string
  order: number
  action: AndroidActionKey
  titleKey: SettingsKey
  descriptionKey: SettingsKey
  actionLabelKey: SettingsKey
}[] = [
  {
    id: 'android-update',
    order: 69,
    action: 'update',
    titleKey: 'android.update',
    descriptionKey: 'android.updateDescription',
    actionLabelKey: 'android.checkUpdate',
  },
  {
    id: 'android-storage',
    order: 70,
    action: 'storage',
    titleKey: 'android.storage',
    descriptionKey: 'android.storageDescription',
    actionLabelKey: 'android.manage',
  },
  {
    id: 'android-keepalive',
    order: 73,
    action: 'keepalive',
    titleKey: 'android.keepalive',
    descriptionKey: 'android.keepaliveDescription',
    actionLabelKey: 'android.open',
  },
  {
    id: 'android-connect',
    order: 74,
    action: 'connect',
    titleKey: 'android.connect',
    descriptionKey: 'android.connectDescription',
    actionLabelKey: 'android.open',
  },
  {
    id: 'android-shortcuts',
    order: 75,
    action: 'shortcuts',
    titleKey: 'android.shortcuts',
    descriptionKey: 'android.shortcutsDescription',
    actionLabelKey: 'android.view',
  },
  {
    id: 'android-about',
    order: 76,
    action: 'about',
    titleKey: 'android.about',
    descriptionKey: 'android.aboutDescription',
    actionLabelKey: 'android.view',
  },
  {
    id: 'android-repair',
    order: 77,
    action: 'repair',
    titleKey: 'android.repair',
    descriptionKey: 'android.repairDescription',
    actionLabelKey: 'android.repairAction',
  },
  {
    id: 'android-stop',
    order: 78,
    action: 'stop',
    titleKey: 'android.stop',
    descriptionKey: 'android.stopDescription',
    actionLabelKey: 'android.stopAction',
  },
]

/**
 * Register Android-only shell settings and native actions for the lifetime of the local WebView.
 * @param ctx - Settings owner context.
 */
export function registerAndroidPanels(ctx: Context): void {
  const bridge = (globalThis as typeof globalThis & { DshuPanels?: PanelBridge }).DshuPanels
  if (bridge === undefined) return
  const values = createSnapshotStore<AndroidSettingsState | null>(null)
  ctx.effect(() => {
    bridge.onmessage = ({ data }) => {
      values.set(parseSettings(data))
    }
    bridge.postMessage('read')
    return () => { bridge.onmessage = null }
  }, 'settings: Android shell preferences')

  for (const entry of SWITCH_ENTRIES) {
    ctx.slots.inject('settings.general.item', () => ctx.slots.register({
      name: 'settings.general.item', id: entry.id, order: entry.order, locale: 'settings',
      inject: (): AndroidSwitchRowInjected => ({
        setting: entry.setting,
        titleKey: entry.titleKey,
        descriptionKey: entry.descriptionKey,
        hooks: { androidSettings: values },
        setEnabled: (enabled) => { bridge.postMessage(`${entry.setting}:${enabled ? 'on' : 'off'}`) },
      }),
    }, AndroidSwitchRow))
  }

  for (const entry of ACTION_ENTRIES) {
    ctx.slots.inject('settings.general.item', () => ctx.slots.register({
      name: 'settings.general.item', id: entry.id, order: entry.order, locale: 'settings',
      inject: (): AndroidActionRowInjected => ({
        titleKey: entry.titleKey,
        descriptionKey: entry.descriptionKey,
        actionLabelKey: entry.actionLabelKey,
        run: () => { bridge.postMessage(entry.action) },
      }),
    }, AndroidActionRow))
  }
}
