/** Real owner session billing, live refresh, account history and filtered CSV. */
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { expect, it, onTestFailed, onTestFinished } from 'vitest'
import { createUserMessage, createMessage } from '@deepseek-ai/dsh-llm'
import { compareOrRefreshGolden, launchWebScaffold, watchConsole, webSnapshotMode } from './scaffold.ts'
import { ZH_BROWSER_LOCALE, connectFreshWorkspaceZh, saveFailureShot } from './support.ts'

it('reports usage on the conversation tab and opens the owner history from the account menu', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: ['default-model.overlay.yml', 'pin-browse-picker.overlay.yml'].map(path => fileURLToPath(new URL(path, import.meta.url))),
  })
  onTestFinished(() => scaffold.close())
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: ZH_BROWSER_LOCALE, reducedMotion: 'reduce' })
  page.setDefaultTimeout(9000)
  const tripwire = watchConsole(page)
  onTestFailed(async () => { await saveFailureShot(page, 'screenshots/costs-failed') })
  await page.addInitScript(() => { localStorage.setItem('dsh.uncensored.prediction', '0') })
  await page.goto(scaffold.authenticatedUrl)
  await connectFreshWorkspaceZh(page, scaffold.workspaceCwd)
  const session = scaffold.ctx.agents.list()[0]?.session
  if (!session) throw new Error('No active session')
  const append = async (turn: number, model = 'deepseek-flash') => {
    const config = { provider: 'deepseek-official', model }
    session.append('request/header', { header: { config }, reason: 'initial' })
    session.append('turn/start', { turn })
    session.append('user/message', createUserMessage({
      source: { kind: 'user' }, content: [{ type: 'text', text: 'Check a sample bill.' }],
    }), { surfaceOp: 'append' })
    session.append('step/start', { turn, step: 1 })
    session.append('assistant/message', {
      stream: [], turn, step: 1, usage: { inputTokens: 10000, cacheReadTokens: 20000, outputTokens: 2400 },
      message: createMessage({ role: 'assistant', content: [{ type: 'text', text: 'Receipt ready.' }], source: { kind: 'model', ...config } }),
    }, { surfaceOp: 'append' })
    session.append('step/end', { turn, step: 1 })
    session.append('turn/end', { turn, reason: { kind: 'completed' } })
    await scaffold.ctx.sessions.flush(session)
  }
  await append(1)
  await page.getByText('Receipt ready.').first().waitFor()
  const tab = page.getByRole('tab', { name: '费用', exact: true })
  await tab.click()
  await page.getByText('已定价费用占比').waitFor()
  await page.getByText('¥0.04', { exact: true }).first().waitFor()
  await append(2)
  await page.getByText('¥0.08', { exact: true }).first().waitFor()
  await append(3, 'no-price')
  await page.getByText('≥ ¥0.08', { exact: true }).first().waitFor()
  const share = page.locator('section').filter({ has: page.getByRole('heading', { name: '已定价费用占比' }) }).last()
  const golden = fileURLToPath(new URL('./expected/costs/share.expected.md', import.meta.url))
  await compareOrRefreshGolden(golden, await share.ariaSnapshot(), webSnapshotMode())
  const plot = page.getByRole('slider', { name: '累计费用', exact: true })
  await plot.press('Home')
  expect(await plot.getAttribute('aria-valuenow')).toBe('1')
  await plot.press('End')
  await saveFailureShot(page, 'screenshots/costs-session')
  await page.getByRole('button', { name: '分析', exact: true }).click()
  await page.getByText('逐轮费用', { exact: true }).waitFor()
  await saveFailureShot(page, 'screenshots/costs-analysis')
  await page.getByRole('button', { name: '明细', exact: true }).click()
  const search = page.getByPlaceholder('服务商、模型或会话')
  await search.fill('no-price')
  expect(await page.getByRole('row').count()).toBe(2)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 CSV' }).click()
  const text = await readFile(await (await download).path(), 'utf8')
  expect(text).toContain('no-price')
  expect(text).not.toContain('deepseek-flash')
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '费用', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '费用', exact: true })
  await dialog.getByText('对话费用排行').waitFor()
  await dialog.getByText('账本实际占用', { exact: false }).first().waitFor()
  expect(await dialog.getByRole('button', { pressed: true }).count()).toBeGreaterThanOrEqual(2)
  await dialog.getByRole('button', { name: /Check a sample bill/ }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '费用', exact: true }).click()
  await dialog.getByText('对话费用排行').waitFor()
  await saveFailureShot(page, 'screenshots/costs-account')
  await scaffold.ctx.settings.update('ui-theme', { preference: 'dark' })
  await expect.poll(() => page.evaluate(() => document.body.hasAttribute('data-ds-dark-theme'))).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 })
  await dialog.getByRole('button', { name: '明细' }).click()
  await dialog.getByRole('row').first().waitFor()
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
  await saveFailureShot(page, 'screenshots/costs-mobile')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 608, height: 900 })
  await page.getByRole('tab', { name: '对话', exact: true }).click()
  const dock = page.locator('[data-composer-dock]').first()
  const geometry = () => dock.evaluate((element) => {
    const input = document.querySelector('[data-composer-input][contenteditable=true]')
    const readings = element.querySelectorAll('[data-composer-stat], [data-composer-budget] button, [data-composer-pressure]')
    return [element.clientHeight, input?.getBoundingClientRect().y, ...Array.from(readings, item => item.getBoundingClientRect().x)]
  })
  await dock.getByRole('button', { name: /0\.08/u }).waitFor()
  const before = await geometry()
  await append(4)
  await dock.getByRole('button', { name: /0\.12/u }).waitFor()
  await expect.poll(geometry).toEqual(before)
  expect(tripwire.pageErrors).toEqual([])
})
