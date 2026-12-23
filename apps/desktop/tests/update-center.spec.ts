/** The update window owns presentation and a fixed action set. Only the coordinator owns files and versions. */
import { EventEmitter } from 'node:events'
import { expect, it, vi, onTestFinished } from 'vitest'
import type { DesktopUpdateState } from '../src/ipc.ts'
import { UPDATE_CENTER } from '../src/update-center-ipc.ts'
import { resolveDesktopLocale } from '../src/locale.ts'

const { handlers, windows, openExternal } = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(), windows: [] as TestWindow[], openExternal: vi.fn(),
}))
class TestWindow extends EventEmitter {
  destroyed = false
  readonly webContents = Object.assign(new EventEmitter(), {
    mainFrame: { url: UPDATE_CENTER.url }, send: vi.fn(), setWindowOpenHandler: vi.fn(),
  })
  constructor() { super(); windows.push(this) }
  async loadURL() {}
  isDestroyed() { return this.destroyed }
  destroy() { this.destroyed = true; this.emit('closed') }
  show() {}
  focus() {}
}

vi.mock('electron', () => ({
  get BrowserWindow() { return TestWindow },
  ipcMain: {
    handle(name: string, fn: (...args: unknown[]) => unknown) { handlers.set(name, fn) },
    removeHandler(name: string) { handlers.delete(name) },
  },
  shell: { openExternal },
}))

const { DesktopUpdateCenter } = await import('../src/update-center.ts')
const version = '2026.1219.0'
function setup() {
  const updates = {
    state: { phase: 'available', version } as DesktopUpdateState,
    checkedInfo: { version, releaseDate: '', path: 'test.exe', sha512: 'digest', releaseNotes: 'Fixes',
      files: [{ size: 1234, url: 'test.exe', sha512: 'digest' }] },
    revision: 1, canPause: true, downloadRoute: 'system' as const, installerExtension: '.exe',
    download: vi.fn(), install: vi.fn(), cancelDownload: vi.fn(), pause: vi.fn(), selectRoute: vi.fn(),
  }
  let blocked = false
  const center = new DesktopUpdateCenter({
    updates, installed: '2026.1218.1',
    preload: 'test', locale: () => resolveDesktopLocale('zh'), blocked: () => blocked, check: vi.fn(), downloading: vi.fn(),
  })
  onTestFinished(() => { center.dispose(); windows.length = 0 })
  const sender = () => {
    const contents = windows.at(-1)!.webContents
    return { sender: contents, senderFrame: contents.mainFrame }
  }
  const view = () => handlers.get(UPDATE_CENTER.status)!(sender()) as {
    revision: number
    actions: string[]
    heading: string
    version?: string
  }
  const request = (action: string, rev = view().revision, route = 'system') => handlers.get(UPDATE_CENTER.action)!(sender(), rev, action, route)
  return { updates, center, sender, view, request, block: () => { blocked = true } }
}

it('retains an active transfer across close, validates the sender and ignores stale approvals', async () => {
  const h = setup()
  await h.center.open(false)
  const old = h.sender()
  const initial = h.view()
  expect(initial).toMatchObject({ version: '2026.12.19.0', total: 1234, notes: 'Fixes' })
  expect(await h.request('install')).toBe(false)
  expect(await h.request('download')).toBe(true)
  expect(h.updates.download).toHaveBeenCalledExactlyOnceWith(version, 1)
  h.updates.state = { phase: 'downloading', version, percent: 21, bytesPerSecond: 100 }
  h.center.sync()
  expect(await h.request('download', initial.revision)).toBe(false)
  expect(h.view().actions).toContain('pause')
  h.center.close()
  expect(h.updates.cancelDownload).not.toHaveBeenCalled()
  await h.center.open(false)
  expect(() => handlers.get(UPDATE_CENTER.action)!(old, initial.revision, 'cancel')).toThrow('unowned')
  expect(h.view()).toMatchObject({ percent: 21, speed: 100 })
  await h.request('pause')
  expect(h.updates.pause).toHaveBeenCalledOnce()
  h.updates.state = { ...h.updates.state, paused: true }
  expect(h.view().actions).toContain('resume')
  await h.request('resume', h.view().revision, 'direct')
  expect(h.updates.selectRoute).toHaveBeenLastCalledWith('direct')
  h.block()
  h.center.sync()
  expect(h.center.isOpen).toBe(false)
  expect(h.updates.install).not.toHaveBeenCalled()
})

it('requires an explicit action on a ready release and opens only a pinned notes page', async () => {
  const h = setup()
  await h.center.open(false)
  await h.request('notes')
  expect(openExternal).toHaveBeenCalledWith('https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v2026.12.19.0')
  h.updates.state = { phase: 'verifying', version, percent: 100 }
  expect(await h.request('install')).toBe(false)
  h.updates.state = { phase: 'ready', version }
  await h.request('install')
  expect(h.center.isOpen).toBe(false)
  expect(h.updates.install).toHaveBeenCalledExactlyOnceWith(version, 1)
})

it('changes only the update language and rejects unsupported and unowned choices', async () => {
  const h = setup()
  await h.center.open(false)
  const select = handlers.get(UPDATE_CENTER.language)
  const sender = h.sender()
  for (const locale of ['en', 'zh-CN', 'ja', 'es', 'fr', 'de', 'ru', 'pt']) {
    expect(select?.(sender, locale)).toBe(true)
    expect(h.view()).toMatchObject({ locale, language: locale })
  }
  expect(select?.(sender, '__proto__')).toBe(false)
  expect(select?.(sender, '')).toBe(true)
  expect(h.view()).toMatchObject({ locale: 'zh-CN', language: '' })
  h.center.close()
  expect(() => select?.(sender, 'ja')).toThrow('unowned')
  expect(h.updates.download).not.toHaveBeenCalled()
})

it('applies the selected route before manual checks and rejects invalid routes', async () => {
  const h = setup()
  h.updates.state = { phase: 'idle' }
  await h.center.open(false)
  expect(h.updates.selectRoute).not.toHaveBeenCalled()
  await expect(h.request('check', h.view().revision, 'http://127.0.0.1:7890')).resolves.toBe(true)
  expect(h.updates.selectRoute).toHaveBeenCalledWith({ proxy: 'http://127.0.0.1:7890' })
  await expect(h.request('check', h.view().revision, 'direct')).resolves.toBe(true)
  expect(h.updates.selectRoute).toHaveBeenLastCalledWith('direct')
  await expect(h.request('check', h.view().revision, 'https://mirror.example')).rejects.toThrow('invalid local proxy')
})
