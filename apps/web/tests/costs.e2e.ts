/** The owner sees the same session and quick-question charges in the dock, tab and account dialog. */
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it, onTestFailed, onTestFinished } from 'vitest'
import { createUserMessage, createMessage } from '@deepseek-ai/dsh-llm'
import { launchWebScaffold, watchConsole } from './scaffold.ts'
import { ZH_BROWSER_LOCALE, connectFreshWorkspaceZh, saveFailureShot } from './support.ts'

it('updates the owner cost stream and includes quick questions in the parent bill', async () => {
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
  const dock = page.locator('[data-composer-dock]').first()
  await dock.getByRole('button', { name: /￥0\.04/u }).waitFor()
  await page.getByRole('tab', { name: '费用', exact: true }).click()
  const stream = page.getByRole('region', { name: '计费流', exact: true })
  await stream.getByText('下方明细已筛选 1 / 1 条', { exact: true }).waitFor()
  await append(2)
  await stream.getByText('下方明细已筛选 2 / 2 条', { exact: true }).waitFor({ timeout: 1000 })
  await page.getByRole('tab', { name: '对话', exact: true }).click()
  await dock.getByRole('button', { name: /￥0\.08/u }).waitFor()
  await append(3, 'no-price')
  await dock.getByRole('button', { name: /≥ ￥0\.08/u }).waitFor()

  // The Host's quick-question path bills the parent conversation directly.
  const { sessionId: quickId } = await scaffold.ctx.sessionController.aside({ sessionId: session.id, kind: 'btw' })
  const quick = scaffold.ctx.sessions.get(quickId)
  if (!quick) throw new Error('The quick question is not open')
  await append(1, 'deepseek-flash', quick)
  const spendButton = dock.getByRole('button', { name: /≥ ￥0\.12/u })
  await spendButton.waitFor()
  await spendButton.click()
  await page.getByText('本对话费用', { exact: true }).waitFor()
  await page.getByText('模型调用尝试 4 次', { exact: true }).waitFor()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: '账号菜单', exact: true }).click()
  await page.getByRole('menuitem', { name: '设置', exact: false }).first().waitFor()
  await page.getByRole('menuitem', { name: '费用', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '费用' })
  const widgets = dialog.getByRole('region', { name: '费用组件' })
  const accountStream = dialog.getByRole('region', { name: '计费流', exact: true })
  await accountStream.getByText('下方明细已筛选 4 / 4 条', { exact: true }).waitFor()
  expect((await widgets.boundingBox())!.x).toBeLessThan((await accountStream.boundingBox())!.x)
  await accountStream.getByRole('button', { name: '逐请求' }).click()
  await accountStream.getByRole('button', { name: '仅看未定价' }).click()
  await accountStream.getByText('下方明细已筛选 1 / 4 条', { exact: true }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect.poll(async () => (await widgets.boundingBox())!.y < (await accountStream.boundingBox())!.y).toBe(true)
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'hidden' })

  await page.setViewportSize({ width: 608, height: 900 })
  const geometry = () => dock.evaluate((element) => {
    const input = document.querySelector('[data-composer-input][contenteditable=true]')
    const readings = element.querySelectorAll('[data-composer-stat], [data-composer-budget] button, [data-composer-pressure]')
    return [element.clientHeight, input?.getBoundingClientRect().y, ...Array.from(readings, item => item.getBoundingClientRect().x)]
  })
  await dock.getByRole('button', { name: /0\.12/u }).waitFor()
  const before = await geometry()
  await append(4)
  await dock.getByRole('button', { name: /0\.16/u }).waitFor()
  await expect.poll(geometry).toEqual(before)
  expect(tripwire.pageErrors).toEqual([])
})
