/** Quote visible message text when a renderer supplies DOM from a second window. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import { chromium } from 'playwright'
import { expect, it, onTestFinished } from 'vitest'
import { fixtureUserPrompts, launchWebScaffold, seedSession, watchConsole } from './scaffold.ts'
import { newConversationReplayPage } from './support.ts'

it('quotes a recorded message through markup adopted from another document', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
  })
  onTestFinished(() => scaffold.close())
  const recording = await readFile(new URL('../../../snapshots/web/seeded-history/session.v3.jsonl', import.meta.url), 'utf8')
  const [prompt] = fixtureUserPrompts(recording)
  if (!prompt) throw new Error('The recorded Session needs a user message to quote')
  const workspace = await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd)
  const id = await seedSession(scaffold, recording, 'cross-document-quote')
  await workspace.attachSession(id)
  const title = 'Cross-document quotation'
  await scaffold.ctx.sessionController.rename({ sessionId: id, title })

  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await newConversationReplayPage(browser)
  const console = watchConsole(page)
  await page.goto(scaffold.authenticatedUrl)
  await page.getByRole('treeitem').filter({ has: page.getByText(title, { exact: true }) }).click()
  const source = page.locator('[data-text-interaction-source]').filter({ hasText: prompt }).first()
  await source.scrollIntoViewIfNeeded()
  const adopted = await source.evaluate((element, text) => {
    const doc = element.ownerDocument
    const walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()
    while (node && node.textContent !== text) node = walker.nextNode()
    if (!node?.parentNode) throw new Error('The recorded message text was not rendered')
    const frame = doc.createElement('iframe')
    frame.hidden = true
    doc.body.append(frame)
    const span = frame.contentDocument!.createElement('span')
    span.dataset.quoteRealmFixture = ''
    node.parentNode.insertBefore(span, node)
    span.append(node)
    return span.ownerDocument === doc && !(span instanceof Element)
  }, prompt)
  expect(adopted).toBe(true)

  const renderedText = source.locator('[data-quote-realm-fixture]')
  const action = page.getByRole('button', { name: 'Quote text', exact: true })
  await renderedText.dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 })
  await renderedText.evaluate((span) => {
    const range = document.createRange()
    range.selectNodeContents(span)
    const selection = document.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  })
  expect(await action.count()).toBe(0)
  await renderedText.dispatchEvent('pointerup', { pointerId: 1, pointerType: 'mouse', button: 0 })
  await action.click()
  const quote = page.locator('[data-composer-input] [data-quote-preview-text]')
  await expect.poll(() => quote.textContent()).toBe(prompt)
  expect(console.pageErrors).toEqual([])
})
