/** Model source badges and the fenced-model notice follow committed choices without making an inference request. */
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it, onTestFinished } from 'vitest'
import { launchWebScaffold, watchConsole } from './scaffold.ts'
import { ZH_BROWSER_LOCALE, connectFreshWorkspaceZh, openSettings, saveFailureShot } from './support.ts'

it('badges each model source and blocks a switch to a fenced model until it is confirmed', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: ['default-model.overlay.yml', 'pin-browse-picker.overlay.yml'].map(path => fileURLToPath(new URL(path, import.meta.url))),
  })
  onTestFinished(() => scaffold.close())
  await scaffold.ctx.settings.update('llm-pi-ai', {
    providers: {
      'origin-gateway': {
        displayName: 'Origin', api: 'openai-completions', baseURL: 'https://origin.example/v1',
        models: [{ id: 'origin-large', name: 'Origin Large' }, { id: 'deepseek-flash', name: 'DeepSeek Flash' }],
      },
      'other-gateway': {
        displayName: 'Other', api: 'openai-completions', baseURL: 'https://other.example/v1',
        models: [{ id: 'openai/gpt-6.2', name: 'Other model' }],
      },
    },
  })
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: ZH_BROWSER_LOCALE, reducedMotion: 'reduce' })
  const consoleWatch = watchConsole(page)
  await page.goto(scaffold.authenticatedUrl)
  await connectFreshWorkspaceZh(page, scaffold.workspaceCwd)
  const trigger = page.getByRole('button', { name: /^选择模型/ })
  const openModels = async () => {
    await trigger.click()
    await page.getByRole('menuitem', { name: /^模型/ }).click()
  }

  // The route in use is a third-party one and its model is not a DeepSeek one.
  await expect.poll(() => trigger.innerText()).toContain('Origin Large')
  expect(await trigger.getByText('第三方渠道', { exact: true }).count()).toBe(1)
  expect(await trigger.getByText('非 DeepSeek', { exact: true }).count()).toBe(1)

  await openModels()
  const origin = page.getByRole('menuitemradio', { name: /^Origin Large/ })
  const proxied = page.getByRole('menuitemradio', { name: /^DeepSeek Flash/ })
  const fenced = page.getByRole('menuitemradio', { name: /^Other model/ })
  // A DeepSeek model on a third-party channel keeps the channel badge alone.
  expect(await proxied.locator('[data-tone]').count()).toBe(1)
  expect(await origin.locator('[data-tone]').count()).toBe(2)
  expect(await fenced.locator('[data-tone]').count()).toBe(2)
  expect(await fenced.getByText('安全围栏', { exact: true }).getAttribute('data-tone')).toBe('danger')

  // Choosing a fenced model closes the menu and waits on the notice.
  await fenced.click()
  const dialog = page.getByRole('dialog', { name: '破甲可能不可用' })
  await dialog.waitFor()
  expect(await dialog.innerText()).toContain('dsh-purge Community')
  expect(await dialog.getByText('Other model', { exact: true }).count()).toBe(1)
  await saveFailureShot(page, 'screenshots/model-source-notice')
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  await expect.poll(() => trigger.innerText()).toContain('Origin Large')

  // Confirming switches; the other rows switch on the picking gesture alone.
  await openModels()
  await page.getByRole('menuitemradio', { name: /^Other model/ }).click()
  await page.getByRole('dialog', { name: '破甲可能不可用' }).getByRole('button', { name: '仍要使用', exact: true }).click()
  await expect.poll(() => trigger.innerText()).toContain('Other model')
  await openModels()
  await page.getByRole('menuitemradio', { name: /^DeepSeek Flash/ }).click()
  await expect.poll(() => trigger.innerText()).toContain('DeepSeek Flash')
  expect(await page.getByRole('dialog').count()).toBe(0)

  // The setting that used to turn the notices off is gone with them.
  await openSettings(page, 'zh')
  expect(await page.getByRole('switch', { name: '模型来源提示' }).count()).toBe(0)
  expect(await page.getByRole('button', { name: '破甲', exact: true }).count()).toBe(0)
  await page.keyboard.press('Escape')
  expect(consoleWatch.pageErrors).toEqual([])
})
