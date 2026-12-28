import { readFileSync } from 'node:fs'
import { runInContext } from 'node:vm'
import { JSDOM } from 'jsdom'
import { expect, it, onTestFinished } from 'vitest'
import { resolveDesktopLocale } from '../src/locale.ts'

const VERSION = '2026.12.19.0'

function page() {
  const dom = new JSDOM(readFileSync(new URL('../renderer/update-center.html', import.meta.url), 'utf8'), { runScripts: 'outside-only' })
  onTestFinished(() => {
    dom.window.dispatchEvent(new dom.window.Event('pagehide'))
    dom.window.close()
  })
  const run = (name: string): void => { runInContext(readFileSync(new URL(`../renderer/${name}.js`, import.meta.url), 'utf8'), dom.getInternalVMContext()) }
  return { dom, document: dom.window.document, run }
}

/** A main-owned snapshot with the copy the card needs to render one release. */
function view(notes: string) {
  const locale = resolveDesktopLocale('zh-CN')
  const m = locale.messages
  return {
    revision: 1, locale: locale.id, phase: 'available', heading: m.transferAvailable,
    labels: { check: m.updateCheckTitle, notes: m.transferFullNotes, download: m.updateDownload, pause: m.transferPause,
      resume: m.transferResume, cancel: m.transferCancel, restart: m.transferRestart, install: m.installAndRestart, close: m.updateClose },
    actions: ['close', 'download'], version: VERSION, installed: '2026.12.18.1', total: 1024, transferred: 0, speed: 0,
    percent: 0, paused: false, route: 'system', notes, released: '2026-12-19T00:00:00.000Z', detail: '',
    text: { product: m.transferProduct, perSecond: m.transferPerSecond, title: m.updateTitle, close: m.updateClose,
      now: m.transferNow, versionChange: m.transferVersionChange, wordmark: m.transferWordmark,
      size: m.transferSize, notes: m.transferNotes, released: m.transferReleased, speed: m.transferSpeed,
      eta: m.transferEta, remaining: m.transferRemaining, connecting: m.transferConnecting, route: m.transferRoute,
      system: m.transferSystem, direct: m.transferDirect, proxy: m.transferProxy, invalidProxy: m.transferInvalidProxy,
      error: m.updateFailedTitle },
  }
}

function mount(notes: string) {
  const p = page()
  const state = view(notes)
  Object.defineProperty(p.dom.window, 'dshuUpdates', { value: {
    status: async () => state, action: async () => true, subscribe: () => () => {},
  } })
  p.run('update-markdown')
  p.run('update-center')
  const notesElement = p.document.getElementById('notes')!
  return { ...p, state, notes: notesElement }
}

it('renders release notes as structured nodes and keeps untrusted markup inert', async () => {
  const source = [
    `## ${VERSION}`, '',
    '### 新增',
    '- 支持 **暂停** 与 `续传`',
    '- 详见 [发行说明](https://example.com/notes)',
    '', '```', 'dsh --version', '```', '',
    '<img src=x onerror="window.compromised=true">', '',
    '> 更新期间请勿重复启动应用。',
  ].join('\n')
  const p = mount(source)
  await expect.poll(() => p.notes.childElementCount).toBeGreaterThan(0)
  expect(p.document.querySelectorAll('#notes img, #notes script, #notes a[href]')).toHaveLength(0)
  expect((p.dom.window as { compromised?: boolean }).compromised).toBeUndefined()
  // The version heading already appears above the notes.
  expect([...p.notes.querySelectorAll('h2')]).toHaveLength(0)
  expect([...p.notes.querySelectorAll('h3')].map(node => node.textContent)).toEqual(['新增'])
  expect([...p.notes.querySelectorAll('li')].map(node => node.textContent))
    .toEqual(['支持 暂停 与 续传', '详见 发行说明 https://example.com/notes'])
  expect(p.notes.querySelector('strong')?.textContent).toBe('暂停')
  expect(p.notes.querySelector('li code')?.textContent).toBe('续传')
  expect(p.notes.querySelector('pre code')?.textContent).toBe('dsh --version')
  expect(p.notes.querySelector('blockquote')?.textContent).toBe('更新期间请勿重复启动应用。')
  expect(p.notes.querySelector('.md-link')?.textContent).toBe('发行说明')
  expect(p.notes.querySelector('.md-url')?.textContent).toBe(' https://example.com/notes')
  expect(p.notes.textContent).toContain('<img src=x onerror="window.compromised=true">')
})

it('leaves an empty release note empty and hides its section', async () => {
  const p = mount('')
  await expect.poll(() => p.notes.hidden).toBe(true)
  expect(p.notes.childElementCount).toBe(0)
  expect(p.document.getElementById('release')!.hidden).toBe(true)
})

it('fills the brand panel with the version change and the release facts', async () => {
  const p = mount('### 新增\n- 支持暂停与续传')
  await expect.poll(() => p.document.getElementById('next')!.textContent).toBe(VERSION)
  expect(p.document.getElementById('installed')!.textContent).toBe('2026.12.18.1')
  expect(p.document.getElementById('version-arrow')!.hidden).toBe(false)
  expect(p.document.getElementById('released-side')!.textContent).not.toBe('')
  expect(p.document.getElementById('size-side')!.textContent).toBe('1 KiB')
  expect(p.document.getElementById('wordmark')!.textContent).toBe('更新')
  expect(p.document.getElementById('wordmark')!.dataset.size).toBe('xl')
  expect(p.document.getElementById('released-row')!.hidden).toBe(false)
  expect(p.document.getElementById('size-row')!.hidden).toBe(false)
})

it('closes cleanly on Escape before the initial status read settles and keeps longer outer code fences intact', async () => {
  const p = page()
  const state = view(['````', '```', 'nested fence line', '```', '````'].join('\n'))
  const statusGate = Promise.withResolvers<typeof state>()
  const actions: Array<[number, string, string]> = []
  Object.defineProperty(p.dom.window, 'dshuUpdates', { value: {
    status: () => statusGate.promise,
    action: async (revision: number, id: string, selected: string) => { actions.push([revision, id, selected]); return true },
    subscribe: () => () => {},
  } })
  p.run('update-markdown')
  p.run('update-center')
  p.dom.window.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'Escape' }))
  statusGate.resolve(state)
  await expect.poll(() => actions).toEqual([[1, 'close', 'system']])
  expect(p.document.querySelector('#notes pre code')?.textContent).toBe('```\nnested fence line\n```')
})

it('moves focus to close without throwing when footer actions clear, hides blank speed/eta row, and deduplicates DSHU title', async () => {
  const p = page()
  const initial = view(`DSHU ${VERSION}\n\n- 优化了断点续传`)
  let push: ((next: typeof initial) => void) | undefined
  Object.defineProperty(p.dom.window, 'dshuUpdates', { value: {
    status: async () => initial,
    action: async () => true,
    subscribe: (listener: (next: typeof initial) => void) => { push = listener; return () => {} },
  } })
  p.run('update-markdown')
  p.run('update-center')
  await expect.poll(() => p.document.querySelectorAll('footer button').length).toBe(1)
  expect(p.document.querySelector('#notes p')).toBeNull()
  expect([...p.document.querySelectorAll('#notes li')].map(node => node.textContent)).toEqual(['优化了断点续传'])

  const primary = p.document.querySelector('footer button.primary') as HTMLButtonElement
  primary.focus()
  expect(p.document.activeElement).toBe(primary)

  // Transition into verifying (empty footer, no speed/eta) while focus is inside footer.
  push!({
    ...initial,
    revision: 2,
    phase: 'verifying',
    actions: ['close'],
    percent: 100,
    transferred: 1024,
    speed: 0,
  })
  expect(p.document.querySelectorAll('footer button')).toHaveLength(0)
  expect(p.document.activeElement).toBe(p.document.getElementById('close'))
  expect(p.document.getElementById('speed')!.parentElement!.hidden).toBe(true)
})

it('shows the up-to-date checkmark state without download route controls when idle, and hides the checkmark once a download is available', async () => {
  const p = page()
  const base = view('')
  type Snapshot = Omit<typeof base, 'version' | 'total'> & { version: string | undefined; total: number | undefined }
  const idle: Snapshot = {
    ...base,
    revision: 1,
    phase: 'idle',
    heading: resolveDesktopLocale('zh-CN').messages.updateCurrent,
    actions: ['close', 'check'],
    version: undefined,
    total: undefined,
    released: '',
  }
  let push: ((next: Snapshot) => void) | undefined
  Object.defineProperty(p.dom.window, 'dshuUpdates', { value: {
    status: async () => idle,
    action: async () => true,
    subscribe: (listener: (next: Snapshot) => void) => { push = listener; return () => {} },
  } })
  p.run('update-markdown')
  p.run('update-center')

  await expect.poll(() => p.document.getElementById('up-to-date')!.hidden).toBe(false)
  expect(p.document.getElementById('up-to-date-title')!.textContent).toBe('你当前是最新的')
  expect(p.document.getElementById('up-to-date-version')!.textContent).toBe('当前版本 · 2026.12.18.1')
  expect(p.document.querySelector('#up-to-date .up-to-date-check')).not.toBeNull()
  expect(p.document.getElementById('installed-label')!.textContent).toBe('当前版本')
  expect(p.document.getElementById('network')!.hidden).toBe(true)
  expect(p.document.getElementById('checking-state')!.hidden).toBe(true)
  expect(p.document.querySelector('select')).toBeNull()

  push!({ ...idle, revision: 2, phase: 'checking', actions: ['close'] })
  expect(p.document.getElementById('up-to-date')!.hidden).toBe(true)
  expect(p.document.getElementById('checking-state')!.hidden).toBe(false)
  expect(p.document.getElementById('network')!.hidden).toBe(true)

  push!({ ...base, revision: 3, phase: 'available', actions: ['close', 'download'] })
  expect(p.document.getElementById('up-to-date')!.hidden).toBe(true)
  expect(p.document.getElementById('checking-state')!.hidden).toBe(true)
  expect(p.document.getElementById('installed-label')!.textContent).toBe('版本变化')
  expect(p.document.getElementById('network')!.hidden).toBe(false)
})

it('uses a custom listbox for route selection without a native select, closes menu on Escape before closing the card, and validates local proxy', async () => {
  const p = page()
  const state = view('### 新增\n- 支持切换下载线路')
  const actions: Array<[number, string, unknown]> = []
  Object.defineProperty(p.dom.window, 'dshuUpdates', { value: {
    status: async () => state,
    action: async (revision: number, id: string, selected: unknown) => { actions.push([revision, id, selected]); return true },
    subscribe: () => () => {},
  } })
  p.run('update-markdown')
  p.run('update-center')

  const trigger = p.document.getElementById('route') as HTMLButtonElement
  const menu = p.document.getElementById('route-menu') as HTMLElement
  const proxy = p.document.getElementById('proxy') as HTMLInputElement
  const alert = p.document.querySelector('[role="alert"]') as HTMLElement

  await expect.poll(() => p.document.getElementById('route-value')!.textContent).toBe('系统代理')
  expect(p.document.querySelector('select')).toBeNull()
  expect(menu.hidden).toBe(true)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(proxy.hidden).toBe(true)

  // Open menu and press Escape: closes menu and returns focus without closing the update card.
  trigger.click()
  expect(menu.hidden).toBe(false)
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  p.dom.window.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'Escape' }))
  expect(menu.hidden).toBe(true)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(p.document.activeElement).toBe(trigger)
  expect(actions).toEqual([])

  // Keyboard navigation selects direct, then outside pointerdown dismisses an open menu.
  trigger.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  expect(menu.hidden).toBe(false)
  const options = [...menu.querySelectorAll('.route-option')] as HTMLButtonElement[]
  expect(p.document.activeElement).toBe(options[0])
  options[0]!.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  expect(p.document.activeElement).toBe(options[1])
  options[1]!.click()
  expect(menu.hidden).toBe(true)
  expect(p.document.getElementById('route-value')!.textContent).toBe('直连')
  expect(options[1]!.getAttribute('aria-selected')).toBe('true')
  expect(proxy.hidden).toBe(true)

  const downloadButton = p.document.querySelector('footer button.primary') as HTMLButtonElement
  downloadButton.click()
  await expect.poll(() => actions).toEqual([[1, 'download', 'direct']])

  // Selecting local proxy reveals the proxy input and validates before download.
  trigger.click()
  expect(menu.hidden).toBe(false)
  p.document.body.dispatchEvent(new p.dom.window.Event('pointerdown', { bubbles: true }))
  expect(menu.hidden).toBe(true)

  trigger.click()
  options[2]!.click()
  expect(p.document.getElementById('route-value')!.textContent).toBe('本地代理')
  expect(proxy.hidden).toBe(false)
  proxy.value = 'not-a-proxy'
  downloadButton.click()
  expect(alert.hidden).toBe(false)
  expect(actions).toHaveLength(1)

  proxy.value = 'http://127.0.0.1:7890'
  downloadButton.click()
  await expect.poll(() => actions).toHaveLength(2)
  expect(actions[1]).toEqual([1, 'download', 'http://127.0.0.1:7890'])

  // Keyboard re-selection of 'proxy' keeps focus on #proxy instead of dropping to body.
  trigger.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }))
  expect(p.document.activeElement).toBe(options[2])
  options[2]!.click()
  expect(menu.hidden).toBe(true)
  expect(p.document.activeElement).toBe(proxy)

  // IME composing Escape does not close the menu or update card.
  trigger.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  expect(menu.hidden).toBe(false)
  p.dom.window.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'Escape', isComposing: true }))
  expect(menu.hidden).toBe(false)
  expect(actions).toHaveLength(2)

  // Home/End navigation and Tab restoring focus to trigger before closing.
  options[2]!.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
  expect(p.document.activeElement).toBe(options[0])
  options[0]!.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'End', bubbles: true }))
  expect(p.document.activeElement).toBe(options[2])
  options[2]!.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
  expect(menu.hidden).toBe(true)
  expect(p.document.activeElement).toBe(trigger)

  // Clicking label focuses trigger and opens menu; mouse Tab on trigger closes it.
  p.document.getElementById('route-label')!.click()
  expect(menu.hidden).toBe(false)
  expect(p.document.activeElement).toBe(trigger)
  trigger.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
  expect(menu.hidden).toBe(true)
})

it('shows the error message and route controls on a check error so users can switch proxy and retry, and recovers focus when #network hides', async () => {
  const p = page()
  const base = view('')
  type Snapshot = Omit<typeof base, 'version' | 'total'> & { version: string | undefined; total: number | undefined }
  const checkError: Snapshot = {
    ...base,
    revision: 1,
    phase: 'error',
    heading: '检查更新失败，请稍后重试',
    actions: ['close', 'check'],
    version: undefined,
    total: undefined,
    released: '',
    detail: '',
  }
  const actions: Array<[number, string, unknown]> = []
  let push: ((next: Snapshot) => void) | undefined
  Object.defineProperty(p.dom.window, 'dshuUpdates', { value: {
    status: async () => checkError,
    action: async (revision: number, id: string, selected: unknown) => { actions.push([revision, id, selected]); return true },
    subscribe: (listener: (next: Snapshot) => void) => { push = listener; return () => {} },
  } })
  p.run('update-markdown')
  p.run('update-center')

  await expect.poll(() => p.document.getElementById('network')!.hidden).toBe(false)
  expect(p.document.getElementById('detail')!.hidden).toBe(false)
  expect(p.document.getElementById('detail')!.textContent).toBe('检查更新失败，请稍后重试')

  const trigger = p.document.getElementById('route') as HTMLButtonElement
  const menu = p.document.getElementById('route-menu') as HTMLElement
  const options = [...menu.querySelectorAll('.route-option')] as HTMLButtonElement[]
  const proxy = p.document.getElementById('proxy') as HTMLInputElement
  const retryButton = p.document.querySelector('footer button.primary') as HTMLButtonElement

  // Invalid local proxy blocks check retry with an alert.
  trigger.click()
  options[2]!.click()
  proxy.value = 'invalid'
  retryButton.click()
  expect((p.document.querySelector('[role="alert"]') as HTMLElement).hidden).toBe(false)
  expect(actions).toHaveLength(0)

  proxy.value = 'http://127.0.0.1:7890'
  retryButton.click()
  await expect.poll(() => actions).toEqual([[1, 'check', 'http://127.0.0.1:7890']])

  // Hiding #network while focus sits inside #route-menu restores focus to footer/close instead of body.
  trigger.dispatchEvent(new p.dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
  expect(menu.contains(p.document.activeElement)).toBe(true)
  push!({ ...checkError, revision: 2, phase: 'checking', actions: ['close'] })
  expect(menu.hidden).toBe(true)
  expect(p.document.activeElement).toBe(p.document.getElementById('close'))
})
