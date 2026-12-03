/** Browser-owned draft files across Session switches and a page reload. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it, onTestFailed, onTestFinished } from 'vitest'
import { launchWebScaffold, seedSession, watchConsole } from './scaffold.ts'
import { newConversationReplayPage, saveFailureShot, writeComposerDraft } from './support.ts'

it('keeps pending attachments when switching conversations and reports their loss on reload', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
  })
  onTestFinished(() => scaffold.close())
  const recorded = await readFile(new URL('../../../snapshots/sdk/session-resume/session.v4.jsonl', import.meta.url), 'utf8')
  const workspace = await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd)
  const first = await seedSession(scaffold, recorded, 'attachment-draft-first')
  const second = await seedSession(scaffold, recorded, 'attachment-draft-second')
  const firstTitle = 'Attachment draft'
  const secondTitle = 'Other conversation'
  await workspace.attachSession(first)
  await workspace.attachSession(second)
  await scaffold.ctx.sessionController.rename({ sessionId: first, title: firstTitle })
  await scaffold.ctx.sessionController.rename({ sessionId: second, title: secondTitle })

  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await newConversationReplayPage(browser, 850)
  const tripwire = watchConsole(page)
  onTestFailed(() => saveFailureShot(page, 'web-e2e-composer-draft-retention'))
  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  const row = (title: string) => page.getByRole('treeitem').filter({ has: page.getByText(title, { exact: true }) })
  const composer = page.locator('[data-composer-input][contenteditable="true"]').last()
  const draft = 'Keep this draft body'
  const attachment = 'pending-draft.txt'
  await row(firstTitle).click({ timeout: 20_000 })
  await writeComposerDraft(page, composer, draft)
  await page.locator('input[type="file"]').last().setInputFiles({
    name: attachment, mimeType: 'text/plain', buffer: Buffer.from('unsent fixture'),
  })
  await page.getByTitle(attachment, { exact: true }).waitFor()
  await row(secondTitle).click()
  await expect.poll(() => composer.textContent()).toBe('')
  expect(await page.getByTitle(attachment, { exact: true }).count()).toBe(0)

  await row(firstTitle).click()
  await expect.poll(() => composer.textContent()).toBe(draft)
  await page.getByTitle(attachment, { exact: true }).waitFor()
  await page.reload({ waitUntil: 'load' })
  await expect.poll(() => composer.textContent()).toBe(draft)
  await page.getByText('Some draft attachments are no longer available. Add them again.', { exact: true }).waitFor()
  expect(await page.getByTitle(attachment, { exact: true }).count()).toBe(0)
  expect(tripwire.pageErrors).toEqual([])
}, 120_000)
