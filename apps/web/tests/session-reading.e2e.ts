/** The shipped Web Host shares reading records across followers and reconnects. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type {} from '@deepseek-ai/dsh-client-ui-session-status'
import { chromium, type Page } from 'playwright'
import { expect, it } from 'vitest'
import { launchWebScaffold, seedSession } from './scaffold.ts'
import { newEnglishPage } from './support.ts'

it('shares a reading mark across the Web gateway and clears it on permanent deletion', async () => {
  const scaffold = await launchWebScaffold()
  try {
    const fixture = new URL('../../../snapshots/web/fresh-round-trip/session.v3.jsonl', import.meta.url)
    const id = await seedSession(scaffold, await readFile(fixture, 'utf8'), 'session-reading')
    const service = scaffold.ctx.sessionStatus
    const lifetime = new AbortController()
    const left = service.follow(lifetime.signal)[Symbol.asyncIterator]()
    const right = service.follow(lifetime.signal)[Symbol.asyncIterator]()
    try {
      expect((await left.next()).value).toEqual({ type: 'baseline', items: [] })
      expect((await right.next()).value).toEqual({ type: 'baseline', items: [] })
      const response = await scaffold.hostFetch('/api/sessionStatus/mark', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          type: 'client-request', rpcId: 'reading-mark', method: 'sessionStatus/mark',
          payload: { args: { sessionId: id, action: { type: 'unread' } } },
        }),
      })
      expect(response.ok).toBe(true)
      expect(await response.json()).toMatchObject({ result: { ok: true } })
      const state = { sessionId: id, completedTurn: 0, readTurn: 0, failed: false, manualUnread: true }
      expect((await left.next()).value).toEqual({ type: 'changed', state })
      expect((await right.next()).value).toEqual({ type: 'changed', state })
      await right.return?.()
      const reopened = service.follow(lifetime.signal)[Symbol.asyncIterator]()
      try {
        expect((await reopened.next()).value).toEqual({ type: 'baseline', items: [state] })
        const deleted = await scaffold.ctx.sessionController.delete({ sessionId: id })
        expect(deleted.deletedSessionIds).toEqual([id])
        const reset = { type: 'changed', state: { ...state, manualUnread: false } }
        expect((await left.next()).value).toEqual(reset)
        expect((await reopened.next()).value).toEqual(reset)
        const afterDeletion = service.follow(lifetime.signal)[Symbol.asyncIterator]()
        try { expect((await afterDeletion.next()).value).toEqual({ type: 'baseline', items: [] }) }
        finally { await afterDeletion.return?.() }
      }
      finally { await reopened.return?.() }
    } finally {
      lifetime.abort()
      await Promise.all([left.return?.(), right.return?.()])
    }
  } finally { await scaffold.close() }
}, 30_000)

/** Open a Session row's context menu without selecting the conversation. */
async function readingMenu(page: Page, id: string) {
  const row = page.locator(`[data-row-key="session:${id}"]`)
  await expect.poll(async () => {
    if (await row.isVisible()) return true
    const group = page.locator('[role="treeitem"][aria-expanded]').first()
    if (await group.count() && await group.getAttribute('aria-expanded') === 'false') await group.click()
    return row.isVisible()
  }).toBe(true)
  await row.click({ button: 'right' })
  return page.getByRole('menuitem', { name: /^Mark as (?:unread|read)$/u })
}

it('synchronizes read and unread actions in two browser pages and after reload', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
  })
  try {
    const fixture = new URL('../../../snapshots/web/fresh-round-trip/session.v3.jsonl', import.meta.url)
    const id = await seedSession(scaffold, await readFile(fixture, 'utf8'), 'session-reading-ui')
    const browser = await chromium.launch()
    try {
      const [left, right] = await Promise.all([newEnglishPage(browser), newEnglishPage(browser)])
      await Promise.all([left.goto(scaffold.authenticatedUrl), right.goto(scaffold.authenticatedUrl)])
      const first = await readingMenu(left, id)
      await expect.poll(() => first.isEnabled()).toBe(true)
      expect(await first.innerText()).toContain('Mark as unread')
      const second = await readingMenu(right, id)
      await expect.poll(() => second.isEnabled()).toBe(true)
      await first.click()
      await expect.poll(() => second.innerText()).toContain('Mark as read')

      await right.reload()
      const reopened = await readingMenu(right, id)
      await expect.poll(() => reopened.isEnabled()).toBe(true)
      expect(await reopened.innerText()).toContain('Mark as read')
      await reopened.click()
      const confirmed = await readingMenu(left, id)
      await expect.poll(() => confirmed.innerText()).toContain('Mark as unread')

      await confirmed.click()
      const beforeOpen = await readingMenu(right, id)
      await expect.poll(() => beforeOpen.innerText()).toContain('Mark as read')
      await right.keyboard.press('Escape')
      await right.bringToFront()
      await right.locator(`[data-row-key="session:${id}"]`).click()
      await right.locator('[data-chat-flow]').first().waitFor()
      const afterOpen = await readingMenu(left, id)
      await expect.poll(() => afterOpen.innerText()).toContain('Mark as unread')
    } finally { await browser.close() }
  } finally { await scaffold.close() }
}, 60_000)
