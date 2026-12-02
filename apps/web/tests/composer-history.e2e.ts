/** Keyboard recall in a mounted Web composer backed by a recorded two-turn Session. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it, onTestFailed, onTestFinished } from 'vitest'
import { fixtureUserPrompts, launchWebScaffold, seedSession, watchConsole } from './scaffold.ts'
import { newConversationReplayPage, saveFailureShot, writeComposerDraft } from './support.ts'

it('recalls only from an empty draft, supports undo, and reads the Session again after reload', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
  })
  onTestFinished(() => scaffold.close())
  const recorded = await readFile(new URL('../../../snapshots/sdk/session-resume/session.v4.jsonl', import.meta.url), 'utf8')
  const prompts = fixtureUserPrompts(recorded)
  expect(prompts).toHaveLength(2)
  const [older, newer] = prompts
  const workspace = await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd)
  const sessionId = await seedSession(scaffold, recorded, 'composer-history-session')
  await workspace.attachSession(sessionId)
  const title = 'Draft history test conversation'
  await scaffold.ctx.sessionController.rename({ sessionId, title })

  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await newConversationReplayPage(browser, 800)
  const console = watchConsole(page)
  onTestFailed(() => saveFailureShot(page, 'web-e2e-composer-history'))
  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  const row = page.getByRole('treeitem').filter({ has: page.getByText(title, { exact: true }) })
  await row.click()
  const composer = page.locator('[data-composer-input][contenteditable="true"]').last()
  await writeComposerDraft(page, composer, 'unsent draft')
  const draft = () => composer.textContent()
  await composer.press('ArrowUp')
  expect(await draft()).toBe('unsent draft')
  await composer.press('ControlOrMeta+a')
  await composer.press('Backspace')
  await expect.poll(draft).toBe('')

  await composer.press('ArrowUp')
  await expect.poll(draft).toBe(newer)
  await composer.press('ArrowUp')
  await expect.poll(draft).toBe(older)
  await composer.press('ControlOrMeta+z')
  await expect.poll(draft).toBe(newer)
  await composer.press('ControlOrMeta+a')
  await composer.press('Backspace')

  await page.reload({ waitUntil: 'load' })
  await page.getByText(newer!, { exact: true }).first().waitFor()
  await composer.click()
  await composer.press('ArrowUp')
  await expect.poll(draft).toBe(newer)
  await composer.press('ArrowDown')
  await expect.poll(draft).toBe('')
  expect(console.pageErrors).toEqual([])
})
