/** Plugin-owned Settings pages embedded in the Plugins manager. */
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it, onTestFailed, onTestFinished } from 'vitest'
import { launchWebScaffold, watchConsole } from './scaffold.ts'
import { openPluginManager, saveFailureShot, ZH_BROWSER_LOCALE } from './support.ts'

it('opens a plugin row’s Settings section and returns to the bundle after applying it', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
    profile: { packages: [{ dir: fileURLToPath(new URL('./fixtures/plugins/fixture-settings-section', import.meta.url)) }] },
  })
  onTestFinished(() => scaffold.close())
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 860, height: 820 }, locale: ZH_BROWSER_LOCALE })
  onTestFailed(() => saveFailureShot(page, 'web-e2e-plugin-settings-section'))
  const tripwire = watchConsole(page)
  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  await openPluginManager(page, 'zh')
  const manager = page.locator('[data-plugin-panel]')
  await manager.getByRole('button', { name: '查看 @fixture/settings-section', exact: true }).click({ timeout: 20_000 })
  const detail = manager.locator('[data-plugin-detail="@fixture/settings-section"]')
  const configure = detail.getByRole('button', { name: '配置 @fixture/settings-section', exact: true })
  await expect.poll(() => configure.count()).toBe(0)
  await detail.getByRole('switch', { name: '启用 @fixture/settings-section', exact: true }).click()
  await configure.waitFor({ timeout: 30_000 })
  await configure.click()
  const row = manager.locator('[data-plugin-row-detail="@fixture/settings-section#fixture-settings-section"]')
  const form = row.getByRole('form', { name: '示例偏好', exact: true })
  await form.getByLabel('问候语').fill('你好')
  await form.getByRole('button', { name: '应用偏好', exact: true }).click()
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.fixtureGreeting)).toBe('你好')
  await detail.waitFor()
  expect(await row.count()).toBe(0)
  await page.getByRole('button', { name: '示例偏好', exact: true }).click()
  await page.getByRole('form', { name: '示例偏好', exact: true }).waitFor()
  expect(tripwire.pageErrors).toEqual([])
}, 120_000)
