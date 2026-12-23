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
  await panel.getByRole('heading', { name: '提示词内核与注入' }).waitFor()
  await panel.getByRole('heading', { name: '拒答自动重试' }).waitFor()
  await saveFailureShot(page, 'screenshots/armor-panel')

  const panelToggle = panel.getByRole('switch', { name: '模型来源提示' })
  expect(await panelToggle.getAttribute('aria-checked')).toBe('true')
  await panelToggle.click()
  await expect.poll(() => panelToggle.getAttribute('aria-checked')).toBe('false')

  // Edit live uncensored-armor and refusal-retry fields and save into cordis.patch.yml.
  await panel.getByRole('button', { name: '提示词内核' }).click()
  await page.getByRole('menuitem', { name: '历史 Fork 正文' }).click()
  await panel.getByRole('switch', { name: '结尾强化段（Boost）' }).click()
  await panel.getByLabel('自定义后置提示词').fill('e2e post note')
  await panel.getByLabel('Arm 4 · 最小组件').uncheck()
  await panel.getByLabel('每轮最大重试次数').fill('2')
  await panel.getByRole('button', { name: '保存策略' }).click()
  await panel.getByText('破甲策略已保存，下一次请求生效').waitFor()

  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await panelButton.waitFor()
  await expect.poll(() => toggle.getAttribute('aria-checked')).toBe('false')
  await page.reload()
  await openSettings(page, 'zh')
  await toggle.waitFor()
  expect(await toggle.getAttribute('aria-checked')).toBe('false')

  // Reopen the Armor panel after reload to confirm persisted settings and test Reset Defaults.
  await panelButton.click()
  await panel.waitFor()
  await expect.poll(() => panel.getByRole('button', { name: '提示词内核' }).innerText()).toContain('历史 Fork 正文')
  expect(await panel.getByRole('switch', { name: '结尾强化段（Boost）' }).getAttribute('aria-checked')).toBe('true')
  expect(await panel.getByLabel('自定义后置提示词').inputValue()).toBe('e2e post note')
  expect(await panel.getByLabel('Arm 4 · 最小组件').isChecked()).toBe(false)
  expect(await panel.getByLabel('每轮最大重试次数').inputValue()).toBe('2')

  await panel.getByRole('button', { name: '恢复默认' }).click()
  await panel.getByText('已恢复默认破甲策略').waitFor()
  await expect.poll(() => panel.getByRole('button', { name: '提示词内核' }).innerText()).toContain('Community 组合内核（默认）')
  await expect.poll(() => panel.getByRole('switch', { name: '结尾强化段（Boost）' }).getAttribute('aria-checked')).toBe('false')
  await expect.poll(() => panel.getByLabel('Arm 4 · 最小组件').isChecked()).toBe(true)
  await expect.poll(() => panel.getByLabel('每轮最大重试次数').inputValue()).toBe('4')

  await page.keyboard.press('Escape')
  await panel.waitFor({ state: 'detached' })
  await page.keyboard.press('Escape')
  await select('DeepSeek Flash')
  await select('Other model')
  expect(await alert.count()).toBe(0)
  expect(consoleWatch.pageErrors).toEqual([])
})
