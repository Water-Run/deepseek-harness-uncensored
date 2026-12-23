/** Model notices follow committed choices without making an inference request. */
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it, onTestFinished } from 'vitest'
import { launchWebScaffold, watchConsole } from './scaffold.ts'
import { ZH_BROWSER_LOCALE, connectFreshWorkspaceZh, openSettings, saveFailureShot } from './support.ts'

it('warns about external models and remembers the preference after reload', async () => {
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
  const select = async (name: string) => {
    await trigger.click()
    await page.getByRole('menuitem', { name: /^模型/ }).click()
    await page.getByRole('menuitemradio', { name, exact: true }).click()
    await expect.poll(() => trigger.innerText()).toContain(name)
  }
  await select('Other model')
  const alert = page.getByRole('alert').filter({ hasText: '当前为 GPT' })
  await alert.waitFor()
  expect(await alert.innerText()).toContain('非 DeepSeek 官方渠道')
  await saveFailureShot(page, 'screenshots/model-source-warning')
  await alert.waitFor({ state: 'detached' })
  await openSettings(page, 'zh')
  const toggle = page.getByRole('switch', { name: '模型来源提示' })
  await toggle.scrollIntoViewIfNeeded()
  await saveFailureShot(page, 'screenshots/model-source-setting')
  const panelButton = page.getByRole('button', { name: '破甲', exact: true })
  await panelButton.click()
  const panel = page.getByRole('dialog', { name: '破甲', exact: true })
  await panel.getByText(/实际转发/).waitFor()
  const panelToggle = panel.getByRole('switch', { name: '模型来源提示' })
  expect(await panelToggle.getAttribute('aria-checked')).toBe('true')
  await panelToggle.click()
  await expect.poll(() => panelToggle.getAttribute('aria-checked')).toBe('false')
  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await panelButton.waitFor()
  await expect.poll(() => toggle.getAttribute('aria-checked')).toBe('false')
  await page.reload()
  await openSettings(page, 'zh')
  await toggle.waitFor()
  expect(await toggle.getAttribute('aria-checked')).toBe('false')
  await page.keyboard.press('Escape')
  await select('DeepSeek Flash')
  await select('Other model')
  expect(await alert.count()).toBe(0)
  expect(consoleWatch.pageErrors).toEqual([])
})
