/** Session panel docking, overlay dismissal and working folder in the shipped Web profile. */
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import { captureStableAria, compareOrRefreshGolden, launchWebScaffold, seedSession } from './scaffold.ts'
import { newConversationReplayPage, saveFailureShot } from './support.ts'

it('keeps the working folder beside a wide transcript and makes it available on a narrow screen', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
  })
  try {
    const fixture = new URL('../../../snapshots/web/fresh-round-trip/session.v3.jsonl', import.meta.url)
    const id = await seedSession(scaffold, await readFile(fixture, 'utf8'), 'panel-layout')
    const browser = await chromium.launch()
    try {
      const page = await newConversationReplayPage(browser)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
      const row = page.locator(`[data-row-key="session:${id}"]`)
      await expect.poll(async () => {
        if (await row.isVisible()) return true
        const group = page.locator('[role="treeitem"][aria-expanded]').first()
        if (await group.count() && await group.getAttribute('aria-expanded') === 'false') await group.click()
        return row.isVisible()
      }).toBe(true)
      await row.click()

      const toggle = page.getByRole('button', { name: /^Session panel(?:\s|$)/u })
      const panel = page.locator('[data-session-panel]')
      const project = panel.locator('[data-session-panel-project]')
      await expect.poll(() => panel.getAttribute('data-session-panel')).toBe('docked')
      await expect.poll(() => project.innerText()).toContain(basename(scaffold.workspaceCwd))
      expect(await toggle.getAttribute('aria-controls')).toBe(await panel.getAttribute('id'))
      const [folder, parent] = (await project.innerText()).split('\n')
      if (!folder || !parent) throw new Error('Expected the working folder and its parent')
      const aria = await captureStableAria(page, '[data-session-panel]', scaffold.workspaceCwd, {
        replacements: [[folder, '{{folder}}'], [parent, '{{parent}}']],
      })
      const golden = fileURLToPath(new URL('./expected/session-panel-layout/panel.expected.md', import.meta.url))
      await compareOrRefreshGolden(golden, aria, scaffold.mode)
      const column = page.locator('[data-chat-flow]:not([data-chat-flow] [data-chat-flow])')
      const flow = await column.boundingBox()
      const docked = await panel.boundingBox()
      const composer = await page.locator('[data-composer-card]').boundingBox()
      const handle = await page.locator('[data-width-handle="left"]').boundingBox()
      if (!flow || !docked || !composer || !handle) throw new Error('Expected transcript, panel, composer and width handle')
      expect(docked.x).toBeGreaterThanOrEqual(flow.x + flow.width)
      expect(Math.abs(composer.x + composer.width / 2 - flow.x - flow.width / 2)).toBeLessThan(2)
      const x = handle.x + handle.width / 2
      await page.mouse.move(x, 400)
      await page.mouse.down()
      await page.mouse.move(x - 16, 400)
      await page.mouse.up()
      await expect.poll(async () => (await column.boundingBox())?.width).toBeCloseTo(flow.width + 16, 0)
      await toggle.click()
      await panel.waitFor({ state: 'detached' })
      await toggle.click()
      await panel.waitFor({ state: 'visible' })

      await page.locator('[data-sidebar-right-expand]').click()
      await page.getByRole('button', { name: 'Collapse right sidebar', exact: true }).click()
      await expect.poll(() => panel.getAttribute('data-session-panel')).toBe('docked')

      await page.setViewportSize({ width: 390, height: 844 })
      await panel.waitFor({ state: 'detached' })
      await toggle.click()
      await expect.poll(() => panel.getAttribute('data-session-panel')).toBe('overlay')
      expect(await project.isVisible()).toBe(true)
      const overlay = await panel.boundingBox()
      if (!overlay) throw new Error('Visible overlay is required')
      expect(overlay.x).toBeGreaterThanOrEqual(0)
      expect(overlay.x + overlay.width).toBeLessThanOrEqual(390)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
      await project.locator('[tabindex="0"]').focus()
      await page.keyboard.press('Escape')
      await panel.waitFor({ state: 'detached' })
      await expect.poll(() => toggle.evaluate(element => element === document.activeElement)).toBe(true)
      expect(await toggle.getAttribute('aria-expanded')).toBe('false')
    } catch (error) {
      const page = browser.contexts()[0]?.pages()[0]
      if (page) await saveFailureShot(page, 'session-panel-layout')
      throw error
    } finally { await browser.close() }
  } finally { await scaffold.close() }
}, 120_000)
