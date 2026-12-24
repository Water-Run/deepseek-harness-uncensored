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
  const append = async (turn: number, model = 'deepseek-flash', target = session) => {
    const config = { provider: 'deepseek-official', model }
    target.append('request/header', { header: { config }, reason: 'initial' })
    target.append('turn/start', { turn })
    target.append('user/message', createUserMessage({
      source: { kind: 'user' }, content: [{ type: 'text', text: 'Check a sample bill.' }],
    }), { surfaceOp: 'append' })
    target.append('step/start', { turn, step: 1 })
    target.append('assistant/message', {
      stream: [], turn, step: 1, usage: { inputTokens: 10000, cacheReadTokens: 20000, outputTokens: 2400 },
      message: createMessage({ role: 'assistant', content: [{ type: 'text', text: 'Receipt ready.' }], source: { kind: 'model', ...config } }),
    }, { surfaceOp: 'append' })
    target.append('step/end', { turn, step: 1 })
    target.append('turn/end', { turn, reason: { kind: 'completed' } })
    await scaffold.ctx.sessions.flush(target)
  }
  await append(1)
  await page.getByText('Receipt ready.').first().waitFor()
  const tab = page.getByRole('tab', { name: '费用', exact: true })
  await tab.click()
  await page.getByRole('tab', { name: '轨迹', exact: true }).waitFor()
  await page.getByRole('button', { name: /轮次 1/u }).waitFor()
  await page.getByText('¥0.04', { exact: true }).first().waitFor()
  await append(2)
  await page.getByText('¥0.08', { exact: true }).first().waitFor()
  await append(3, 'no-price')
  await page.getByText('≥ ¥0.08', { exact: true }).first().waitFor()
  await page.getByRole('tab', { name: '分析', exact: true }).click()
  await page.getByRole('img', { name: '已定价费用占比: 100.0%' }).waitFor()
  const plot = page.getByRole('slider', { name: '累计费用', exact: true })
  await plot.press('Home')
  expect(await plot.getAttribute('aria-valuenow')).toBe('1')
  await plot.press('End')
  await saveFailureShot(page, 'screenshots/costs-session')
  // The Host's own quick-question path decides which conversation pays.
  const { sessionId: quickId } = await scaffold.ctx.sessionController.aside({ sessionId: session.id, kind: 'btw' })
  const quick = scaffold.ctx.sessions.get(quickId)
  if (!quick) throw new Error('The quick question is not open')
  await append(1, 'deepseek-flash', quick)
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  const sources = page.getByRole('region', { name: '来源拆分' })
  const tile = sources.getByRole('button', { name: /^随问/u })
  await tile.getByText('¥0.04', { exact: true }).waitFor()
  await compareOrRefreshGolden(fileURLToPath(new URL('./expected/costs/sources.expected.md', import.meta.url)),
    await sources.ariaSnapshot(), webSnapshotMode())
  await tile.click()
  await page.getByRole('button', { name: '查看明细' }).click()
  await page.getByRole('button', { name: '逐请求', exact: true }).click()
  const requests = page.getByRole('table', { name: '明细' }).getByRole('row')
  await expect.poll(() => requests.count()).toBe(2)
  const chip = page.getByRole('button', { name: '随问', exact: true })
  expect(await chip.getAttribute('aria-pressed')).toBe('true')
  await page.getByRole('button', { name: '清除筛选' }).click()
  expect(await chip.getAttribute('aria-pressed')).toBe('false')
  await expect.poll(() => requests.count()).toBe(5)
  const search = page.getByPlaceholder('服务商、模型或会话')
  await search.fill('no-price')
  await expect.poll(() => requests.count()).toBe(2)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 CSV' }).click()
  const text = await readFile(await (await download).path(), 'utf8')
  expect(text).toContain('no-price')
  expect(text).not.toContain('deepseek-flash')
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '费用', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '费用', exact: true })
  await dialog.getByRole('tab', { name: '轨迹', exact: true }).waitFor()
  await dialog.getByRole('button', { name: '按会话', exact: true }).waitFor()
  await dialog.getByRole('button', { name: '打开', exact: true }).first().click()
  await dialog.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '费用', exact: true }).click()
  await dialog.getByRole('tab', { name: '分析', exact: true }).click()
  await dialog.getByText('对话费用排行').waitFor()
  await dialog.getByText('账本实际占用', { exact: false }).first().waitFor()
  expect(await dialog.getByRole('button', { pressed: true }).count()).toBeGreaterThanOrEqual(1)
  await saveFailureShot(page, 'screenshots/costs-account')
  await scaffold.ctx.settings.update('ui-theme', { preference: 'dark' })
  await expect.poll(() => page.evaluate(() => document.body.hasAttribute('data-ds-dark-theme'))).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 })
  await dialog.getByRole('tab', { name: '轨迹', exact: true }).click()
  await dialog.getByRole('button', { name: '逐请求', exact: true }).click()
  await dialog.getByRole('table', { name: '明细' }).waitFor()
  for (const width of [390, 520, 940, 1200]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await dialog.evaluate(node => [node, ...node.querySelectorAll('[data-cost-section]')]
      .filter(item => item.scrollWidth > item.clientWidth).map(item => item.getAttribute('data-cost-section')))).toEqual([])
  }
  await page.setViewportSize({ width: 390, height: 844 })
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
  await dock.getByRole('button', { name: /0\.16/u }).waitFor()
  await expect.poll(geometry).toEqual(before)
  expect(tripwire.pageErrors).toEqual([])
})
