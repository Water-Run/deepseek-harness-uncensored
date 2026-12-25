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
