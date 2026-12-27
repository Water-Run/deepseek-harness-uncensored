/** Independent task preferences survive provider replacement, reactivation and shared default edits. */
import { fileURLToPath } from 'node:url'
import { chromium, type Locator } from 'playwright'
import { expect, it, onTestFailed, onTestFinished } from 'vitest'
import { launchWebScaffold, watchConsole, webSnapshotMode } from './scaffold.ts'
import { openSettings, PLUGIN_TOGGLE_SETTLE_MS, saveFailureShot } from './support.ts'

it.skipIf(webSnapshotMode() === 'record')('edits task models in Plugins and keeps only the shared default in Models', async () => {
  const packages = ['auto-review', 'timeline', 'cot-translation-bundle', 'session-titles-bundle'].map(name => ({
    dir: fileURLToPath(new URL(`../../../packages/experimental/${name}`, import.meta.url)),
    enabled: name !== 'session-titles-bundle',
  }))
  const scaffold = await launchWebScaffold({
    keepSessionTitle: true, profile: { packages },
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
    replayFixture: fileURLToPath(new URL('./fixtures/model-badge/session.v4.jsonl', import.meta.url)),
    replayProvidersOnly: true,
  })
  onTestFinished(() => scaffold.close())
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 1440, height: 1000 } })
  onTestFailed(() => saveFailureShot(page, 'auxiliary-model-settings'))
  page.setDefaultTimeout(15_000)
  const choose = async (trigger: Locator, label: string) => {
    await trigger.click()
    await page.getByRole('menuitem', { name: label, exact: true }).click()
  }
  const errors = watchConsole(page)
  await page.goto(scaffold.authenticatedUrl)
  await openSettings(page, 'en')
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
  await dialog.getByRole('button', { name: 'Plugins', exact: true }).click()
  await dialog.getByRole('tab', { name: 'Plugins', exact: true }).click()
  const panel = dialog.locator('[data-plugin-panel]')
  const back = () => panel.getByRole('button', { name: 'Back to plugins', exact: true }).click()
  const more = () => panel.getByRole('button', { name: 'More', exact: true }).click()
  const backToExperimental = () => panel.getByRole('button', { name: 'Back to Experimental plugins', exact: true }).click()
  const settle = { timeout: PLUGIN_TOGGLE_SETTLE_MS }
  const preferences = (ns: string) => {
    const row = scaffold.ctx.settings.describe().find(entry => entry.ns === ns)
    if (!row) throw new Error(`Missing model settings for ${ns}`)
    return { revision: row.revision, value: row.value }
  }
  const shared = () => preferences('auxiliary-model')
  const titles = () => preferences('auxiliary-model-session-title')
  const reviews = () => preferences('auxiliary-model-auto-review')
  const builtin = panel.locator('[data-plugin-item="auxiliary-model:session-title"]')
  const title = panel.locator('[data-plugin-item-detail="auxiliary-model:session-title"] [data-auxiliary-slot="session-title"]')
  const bundle = (name: string) => panel.locator(`[data-plugin-package="@deepseek-ai/dsh-${name}"]`)
  const open = async (name: string, task: string) => {
    const tab = panel.locator(`[data-plugin-detail="@deepseek-ai/dsh-${name}"]`)
    if (!await tab.isVisible()) await bundle(name).getByRole('button').first().click()
    const row = tab.locator(`[data-auxiliary-slot="${task}"]`)
    await row.waitFor({ state: 'visible' })
    expect(await tab.locator('[data-auxiliary-slot]').count()).toBe(1)
    return row.locator('button[aria-haspopup="menu"]').first()
  }
  const toggle = async (name: string, enabled: boolean) => {
    const detail = panel.locator(`[data-plugin-detail="@deepseek-ai/dsh-${name}"]`)
    if (!await detail.isVisible()) await bundle(name).getByRole('button').first().click()
    const control = detail.getByRole('switch').first()
    await control.click()
    await expect.poll(() => control.getAttribute('aria-checked'), settle).toBe(String(enabled))
  }

  await builtin.getByRole('button').first().click()
  const initialDefault = shared()
  const initialReview = reviews()
  await title.waitFor()
  if (process.env['DSH_AUX_SCREENSHOTS']) {
    await page.screenshot({ path: `${process.env['DSH_AUX_SCREENSHOTS']}/title.png`, animations: 'disabled' })
  }
  await choose(title.locator('button[aria-haspopup="menu"]').first(), 'DeepSeek-V4-Flash-Vision-Exp · DeepSeek')
  await choose(title.locator('button[aria-haspopup="menu"]').last(), 'low')
  await expect.poll(() => titles().value, settle).toMatchObject({
    model: { provider: 'deepseek-official', model: 'deepseek-v4-flash-vision-exp' }, reasoningEffort: 'low',
  })
  expect(reviews()).toEqual(initialReview)

  await back()
  await more()
  const following = 'experimental-session-titles-bundle'
  await toggle(following, true)
  await builtin.waitFor({ state: 'detached' })
  const allPrompts = await open(following, 'session-title')
  expect(await panel.locator('[data-auxiliary-slot="session-title"]').locator('button[aria-haspopup="menu"]').last().getAttribute('value')).toBe('low')
  await choose(allPrompts, 'Use primary model')
  await expect.poll(() => titles().value, settle).toEqual({ model: 'primary' })
  await toggle(following, false)
  await backToExperimental()
  await back()
  await builtin.getByRole('button').first().click()
  expect(await title.locator('button[aria-haspopup="menu"]').first().getAttribute('value')).toBe('primary')
  expect(await title.locator('button[aria-haspopup="menu"]').last().getAttribute('value')).toBe('')

  await back()
  await more()
  const auto = 'experimental-auto-review'
  const review = await open(auto, 'auto-review')
  expect(await review.getAttribute('value')).toBe('primary')
  const savedTitle = titles()
  await choose(review, 'Use auxiliary model')
  await expect.poll(() => reviews().value, settle).toEqual({ model: 'auxiliary' })
  expect(titles()).toEqual(savedTitle)
  expect(shared()).toEqual(initialDefault)
  await toggle(auto, false)
  await review.waitFor({ state: 'detached' })
  await toggle(auto, true)
  expect(await review.getAttribute('value')).toBe('auxiliary')
  await backToExperimental()
  expect(await (await open('timeline', 'timeline-report')).getAttribute('value')).toBe('auxiliary')
  await backToExperimental()
  expect(await (await open('experimental-cot-translation-bundle', 'translation')).getAttribute('value')).toBe('auxiliary')

  await dialog.getByRole('button', { name: 'Models', exact: true }).click()
  const section = dialog.getByRole('region', { name: 'Auxiliary models' })
  const defaultModel = section.getByLabel('Default auxiliary model', { exact: true })
  expect(await defaultModel.getAttribute('value')).toBe('primary')
  expect(await section.locator('button[aria-haspopup="menu"]').count()).toBe(2)
  expect(await dialog.locator('[data-auxiliary-slot]').count()).toBe(0)
  if (process.env['DSH_AUX_SCREENSHOTS']) {
    await page.screenshot({ path: `${process.env['DSH_AUX_SCREENSHOTS']}/models.png`, animations: 'disabled' })
  }
  await defaultModel.click()
  const automatic = page.getByRole('menuitem', { name: /^Automatic/ })
  expect(await automatic.textContent()).toContain('profile order')
  await page.keyboard.press('Escape')
  expect(await defaultModel.getAttribute('aria-expanded')).toBe('false')
  const savedReview = reviews()
  await choose(defaultModel, 'DeepSeek-V4-Flash-Vision-Exp · DeepSeek')
  await expect.poll(() => shared().value, settle).toMatchObject({
    model: { provider: 'deepseek-official', model: 'deepseek-v4-flash-vision-exp' },
  })
  expect(titles()).toEqual(savedTitle)
  expect(reviews()).toEqual(savedReview)
  const narrow = await browser.newPage({
    locale: 'zh-CN', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce',
  })
  const narrowErrors = watchConsole(narrow)
  await narrow.goto(scaffold.authenticatedUrl)
  await openSettings(narrow, 'zh')
  const mobileDialog = narrow.getByRole('dialog', { name: '设置', exact: true })
  await mobileDialog.getByRole('button', { name: '模型', exact: true }).click()
  const mobileSection = mobileDialog.getByRole('region', { name: '辅助模型' })
  const persisted = mobileSection.locator('button[aria-haspopup="menu"]').first()
  await expect.poll(() => persisted.getAttribute('value'), settle).toBe(
    JSON.stringify(['deepseek-official', 'deepseek-v4-flash-vision-exp']),
  )
  await mobileSection.scrollIntoViewIfNeeded()
  expect(await mobileSection.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
  await persisted.click()
  const menu = narrow.getByRole('menu')
  await menu.waitFor()
  const bounds = await menu.boundingBox()
  if (!bounds) throw new Error('The auxiliary model menu must be visible')
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390)
  if (process.env['DSH_AUX_SCREENSHOTS']) {
    await narrow.screenshot({ path: `${process.env['DSH_AUX_SCREENSHOTS']}/mobile.png`, animations: 'disabled' })
  }
  await narrow.keyboard.press('Escape')
  await expect.poll(() => persisted.evaluate(node => node.ownerDocument.activeElement === node)).toBe(true)
  expect(narrowErrors.pageErrors).toEqual([])
  expect(errors.warnings).toEqual([])
  expect(errors.pageErrors).toEqual([])
})
