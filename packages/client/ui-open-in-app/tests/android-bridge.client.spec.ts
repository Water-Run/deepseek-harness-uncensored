import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ANDROID_NATIVE_EXTERNAL_ID, ANDROID_NATIVE_VIEWER_ID,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { OpenInAppController } from '../src/client/controller.ts'
import { OpenInAppPathController, type OpenInAppPathRemote } from '../src/client/open-path.ts'
import { createOpenInAppToastSource } from '../src/client/open-toast.tsx'

interface SentMessage {
  id: number
  action: string
  path: string
}

function installFakeAndroidBridge(responder: (msg: SentMessage) => boolean): SentMessage[] {
  const sent: SentMessage[] = []
  const bridge = {
    onmessage: null as ((event: MessageEvent<unknown>) => void) | null,
    postMessage(raw: string) {
      const parsed = JSON.parse(raw) as SentMessage
      sent.push(parsed)
      const ok = responder(parsed)
      queueMicrotask(() => {
        bridge.onmessage?.({ data: JSON.stringify({ id: parsed.id, ok }) } as MessageEvent<unknown>)
      })
    },
  }
  ;(globalThis as typeof globalThis & { DshuNativeOpen?: typeof bridge }).DshuNativeOpen = bridge
  return sent
}

function uninstallFakeAndroidBridge(): void {
  Reflect.deleteProperty(globalThis as Record<string, unknown>, 'DshuNativeOpen')
}

describe('Android DshuNativeOpen bridge integration', () => {
  afterEach(() => {
    uninstallFakeAndroidBridge()
  })

  it('exposes native Files and Terminal openers and routes workspace launches through DshuNativeOpen', async () => {
    const sent = installFakeAndroidBridge(() => true)
    const fetcher = vi.fn<typeof fetch>()
    const controller = new OpenInAppController(fetcher)
    await controller.load()
    expect(controller.apps.getSnapshot()).toEqual(['filemanager', 'terminal'])
    expect(fetcher).not.toHaveBeenCalled()

    const revealOutcome = await controller.launch('filemanager', '/home/user/work/proj')
    expect(revealOutcome).toEqual({ kind: 'opened' })
    const termOutcome = await controller.launch('terminal', '/home/user/work/proj')
    expect(termOutcome).toEqual({ kind: 'opened' })

    expect(sent.map(m => ({ action: m.action, path: m.path }))).toEqual([
      { action: 'reveal', path: '/home/user/work/proj' },
      { action: 'terminal', path: '/home/user/work/proj' },
    ])
  })

  it('routes document open, external chooser, and reveal actions on Android', async () => {
    const sent = installFakeAndroidBridge(msg => !msg.path.includes('forbidden'))
    const remote: OpenInAppPathRemote = {
      desktopFiles: {
        canOpen: vi.fn(),
        applications: vi.fn(),
        open: vi.fn(),
      },
    }
    const paths = new OpenInAppPathController(remote, () => ({
      viewer: '内置查看器',
      external: '其他应用打开…',
    }))
    await paths.load()
    expect(paths.desktop.getSnapshot()).toBe(true)
    expect(remote.desktopFiles.canOpen).not.toHaveBeenCalled()

    const apps = await paths.applications('/home/user/work/readme.md', new AbortController().signal)
    expect(apps).toEqual([
      { id: ANDROID_NATIVE_VIEWER_ID, name: '内置查看器', default: true, icon: null },
      { id: ANDROID_NATIVE_EXTERNAL_ID, name: '其他应用打开…', default: false, icon: null },
    ])

    expect(await paths.openPath('/home/user/work/readme.md', 'open', ANDROID_NATIVE_VIEWER_ID)).toEqual({ kind: 'opened' })
    expect(await paths.openPath('/home/user/work/readme.md', 'open', ANDROID_NATIVE_EXTERNAL_ID)).toEqual({ kind: 'opened' })
    expect(await paths.openPath('/home/user/work/readme.md', 'reveal')).toEqual({ kind: 'revealed' })
    expect(await paths.openPath('/etc/forbidden', 'reveal')).toEqual({ kind: 'failed', failure: 'revealError' })

    expect(sent.map(m => ({ action: m.action, path: m.path }))).toEqual([
      { action: 'open', path: '/home/user/work/readme.md' },
      { action: 'open-external', path: '/home/user/work/readme.md' },
      { action: 'reveal', path: '/home/user/work/readme.md' },
      { action: 'reveal', path: '/etc/forbidden' },
    ])
    paths.dispose()
  })

  it('suppresses "opened on another device" toast on local Android while still announcing failures', () => {
    installFakeAndroidBridge(() => true)
    const toast = createOpenInAppToastSource()
    toast.report({ kind: 'opened' })
    toast.report({ kind: 'revealed' })
    expect(toast.hooks.toast.getSnapshot()).toBeNull()

    toast.report({ kind: 'failed', failure: 'openError' })
    expect(toast.hooks.toast.getSnapshot()).toMatchObject({ kind: 'failed', failure: 'openError' })
  })
})
