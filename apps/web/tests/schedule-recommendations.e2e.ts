/** Schedule recommendations through the normal unsent conversation draft. */
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it, onTestFailed, onTestFinished } from 'vitest'
import {
  recommendationEn, recommendationZh,
} from '../../../packages/client/ui-schedule/src/client/recommendation-locales.ts'
import { launchWebScaffold, watchConsole } from './scaffold.ts'
import { configureConversationReplay, saveFailureShot, writeComposerDraft } from './support.ts'

it.each([
  { locale: 'en-US', language: 'en', theme: 'light', panel: 'Automation tasks', copy: recommendationEn },
  { locale: 'zh-CN', language: 'zh', theme: 'dark', panel: '自动化任务', copy: recommendationZh },
] as const)('appends a recommendation to an unsent draft in $language', async ({ locale, language, theme, panel, copy }) => {
  const scaffold = await launchWebScaffold({
    firstUse: true,
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
  })
  onTestFinished(() => scaffold.close())
  await scaffold.ctx.settings.update('ui-theme', { preference: theme })
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await configureConversationReplay(await browser.newPage({
    viewport: { width: 1440, height: 960 }, locale, colorScheme: theme,
  }))
  await page.addInitScript((value) => { localStorage.setItem('dsh.locale', value) }, language)
  const tripwire = watchConsole(page)
  onTestFailed(() => saveFailureShot(page, 'web-e2e-schedule-recommendations-' + language))
  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).toBe(theme === 'dark' ? '' : null)
  const input = page.locator('[data-composer-input][contenteditable="true"]').first()
  const draft = 'Existing unsent draft'
  await writeComposerDraft(page, input, draft)

  await page.getByRole('button', { name: panel, exact: true }).click()
  const manager = page.getByTestId('task-manager-page')
  const region = manager.getByRole('region', { name: copy['recommend.heading'], exact: true })
  const grid = region.getByRole('list')
  const columns = () => grid.evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length)
  await expect.poll(columns).toBe(2)
  expect(await region.getByRole('button').count()).toBe(8)
  await page.setViewportSize({ width: 640, height: 900 })
  await expect.poll(columns).toBe(1)

  const card = region.getByRole('button', { name: copy['recommend.dailyBrief.title'], exact: true })
  await card.scrollIntoViewIfNeeded()
  await expect.poll(() => card.evaluate((element) => {
    const box = element.getBoundingClientRect()
    return element.contains(document.elementFromPoint(box.left + Math.min(20, box.width / 2), box.y + box.height / 2))
  })).toBe(true)
  await card.focus()
  await card.press('Enter')
  await manager.waitFor({ state: 'detached' })
  const prompt = copy['recommend.dailyBrief.prompt']
  await input.getByText(prompt, { exact: true }).waitFor()
  expect(await input.evaluate(element => [...element.children].map(paragraph => paragraph.textContent).join('\n')))
    .toBe(draft + '\n' + prompt)
  const events = scaffold.ctx.agents.list().flatMap(agent => agent.session.snapshotEvents())
  expect(events.filter(event => event.type === 'user/message' || event.type === 'turn/start')).toEqual([])
  expect(await scaffold.ctx.schedule.catalog()).toEqual([])
  expect(tripwire.pageErrors).toEqual([])
}, 120_000)
