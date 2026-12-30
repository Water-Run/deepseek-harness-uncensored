/** The owner sees the same session and quick-question charges in the dock, tab and account dialog. */
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it, onTestFailed, onTestFinished, vi } from 'vitest'
import { createUserMessage, createMessage } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { launchWebScaffold, watchConsole } from './scaffold.ts'
import { ZH_BROWSER_LOCALE, connectFreshWorkspace, connectFreshWorkspaceZh, saveFailureShot } from './support.ts'

it('moves both range handles across a ten-thousand-request ledger without mounting the full list', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: ['default-model.overlay.yml', 'pin-browse-picker.overlay.yml'].map(path => fileURLToPath(new URL(path, import.meta.url))),
  })
  onTestFinished(() => scaffold.close())
  const watch = vi.spyOn(scaffold.ctx.spendLimit, 'watch')
  const histories = vi.spyOn(scaffold.ctx.spendLimit, 'windowHistory')
  onTestFinished(() => { watch.mockRestore() })
  onTestFinished(() => { histories.mockRestore() })
  const sessionId = SessionId('billing-window-sample')
  const now = Date.now()
  const requests = Array.from({ length: 10_000 }, (_, seq) => ({
    seq, time: now - (10_000 - seq) * 30_000, turn: 1 + Math.floor(seq / 3), step: 1 + seq % 3, kind: 'answer' as const,
    provider: 'deepseek-official', model: 'deepseek-flash', input: 100, output: 20, cacheRead: 50, cacheWrite: 0,
    firstTokenMs: 75, durationMs: 800, searches: 0, cost: 170,
    parts: { input: 100, output: 60, cacheRead: 10, cacheWrite: 0, search: 0 },
  }))
  const pages = vi.spyOn(scaffold.ctx.spendLimit, 'costPage').mockImplementation((cursor) => {
    const offset = cursor?.offset ?? 0
    const next = offset + 500
    return Promise.resolve({
      series: [{ sessionId, billingId: sessionId, requests: requests.slice(offset, next) }],
      unavailable: [], next: next < requests.length ? { sessionId, offset: next } : null,
    })
  })
  onTestFinished(() => { pages.mockRestore() })
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'en-US', reducedMotion: 'reduce' })
  const tripwire = watchConsole(page)
  onTestFailed(() => saveFailureShot(page, 'cost-range'))
  await page.goto(scaffold.authenticatedUrl)
  await connectFreshWorkspace(page, scaffold.workspaceCwd)
  const activeSession = scaffold.ctx.agents.list()[0]?.session
  if (!activeSession) throw new Error('No active session')
  const billingId = activeSession.id
  const config = { provider: 'deepseek-official', model: 'deepseek-flash' }
  activeSession.append('request/header', { header: { config }, reason: 'initial' })
  activeSession.append('turn/start', { turn: 1 })
  activeSession.append('user/message', createUserMessage({
    source: { kind: 'user' }, content: [{ type: 'text', text: 'Check range ledger.' }],
  }), { surfaceOp: 'append' })
  activeSession.append('step/start', { turn: 1, step: 1 })
  activeSession.append('assistant/message', {
    stream: [], turn: 1, step: 1, usage: { inputTokens: 100, cacheReadTokens: 50, outputTokens: 20 },
    message: createMessage({ role: 'assistant', content: [{ type: 'text', text: 'Ledger ready.' }], source: { kind: 'model', ...config } }),
  }, { surfaceOp: 'append' })
  activeSession.append('step/end', { turn: 1, step: 1 })
  activeSession.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
  await scaffold.ctx.sessions.flush(activeSession)
  await page.getByText('Ledger ready.').first().waitFor()
  pages.mockImplementation((cursor) => {
    const offset = cursor?.offset ?? 0
    const next = offset + 500
    return Promise.resolve({
      series: [{ sessionId: billingId, billingId, requests: requests.slice(offset, next) }],
      unavailable: [], next: next < requests.length ? { sessionId: billingId, offset: next } : null,
    })
  })
  const start = Date.now()
  await page.getByRole('tab', { name: 'Costs', exact: true }).click()
  const dialog = page.locator('[data-conversation-composer-overlay]')
  const stream = dialog.getByRole('region', { name: 'Billing stream', exact: true })
  const all = stream.getByText(/^Requests shown below: \d+ of 10000$/u)
  await all.waitFor()
  const loaded = Date.now() - start
  await dialog.getByRole('group', { name: 'Time range' }).getByRole('button', { name: 'All', exact: true }).click()
  const quota = dialog.locator('[data-widget-id="quota-usage"]')
  const summary = dialog.locator('[data-widget-id="reserved-settled"]')
  const period = summary.getByRole('button', { name: 'Reserved and settled', exact: true })
  const streamTop = await stream.evaluate(node => node.getBoundingClientRect().top)
  const rows = stream.locator('[data-kind="row"]')
  const expectLatestVisible = async () => {
    await expect.poll(() => rows.last().evaluate((node) => {
      const row = node.getBoundingClientRect()
      return row.height > 0 && row.bottom <= innerHeight &&
        node.contains(document.elementFromPoint(row.left + row.width / 2, row.top + row.height / 2))
    })).toBe(true)
  }
  await quota.getByRole('button', { name: /^1 hour/u }).click()
  await expect.poll(() => period.getAttribute('value')).toBe('1h')
  await period.click()
  await page.getByRole('menuitem', { name: '5 hours', exact: true }).click()
  await expect.poll(() => quota.getByRole('button', { name: /^5 hours/u }).getAttribute('aria-pressed')).toBe('true')
  await expect.poll(() => histories.mock.calls.at(-1)?.[0]).toBe('5h')
  const historyReads = histories.mock.calls.length
  await summary.scrollIntoViewIfNeeded()
  expect(await stream.evaluate(node => node.getBoundingClientRect().top)).toBeCloseTo(streamTop, 0)
  expect(await summary.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight)).toBe(true)
  await expectLatestVisible()
  if (process.env['DSH_COST_SCREENSHOTS']) {
    await page.screenshot({ path: `${process.env['DSH_COST_SCREENSHOTS']}/selected-period.png`, animations: 'disabled' })
  }
  await stream.getByRole('button', { name: 'Requests', exact: true }).click()
  await rows.first().waitFor()
  expect(await rows.count()).toBeLessThan(100)
  const reads = pages.mock.calls.length
  const from = dialog.getByRole('slider', { name: 'Start of range' })
  const to = dialog.getByRole('slider', { name: 'End of range' })
  await from.press('PageUp')
  await all.waitFor({ state: 'hidden' })
  expect(await from.inputValue()).toBe('10')
  await to.press('PageDown')
  expect(await to.inputValue()).toBe('90')
  const track = await from.boundingBox()
  if (!track) throw new Error('Time range is missing')
  const y = track.y + track.height / 2
  await page.mouse.move(track.x + track.width / 2, y)
  await page.mouse.down()
  try {
    await page.mouse.move(track.x + track.width * .55, y, { steps: 12 })
  } finally {
    await page.mouse.up()
  }
  await expect.poll(async () => Number(await from.inputValue())).toBeGreaterThan(10)
  expect(Number(await to.inputValue()) - Number(await from.inputValue())).toBe(80)
  await from.press('Home')
  await to.press('End')
  await all.waitFor()
  await expectLatestVisible()
  expect(pages.mock.calls.length).toBe(reads)
  expect(histories.mock.calls.length).toBe(historyReads)
  expect(tripwire.pageErrors).toEqual([])
  if (process.env['DSH_COST_SCREENSHOTS']) {
    console.log('Billing view measurements', { loaded, reads, rendered: await rows.count() })
    await page.screenshot({ path: `${process.env['DSH_COST_SCREENSHOTS']}/history.png`, animations: 'disabled' })
  }
  const activeWatches = () => watch.mock.calls.filter(([signal]) => !signal.aborted).length
  expect(activeWatches()).toBe(1)
  await page.getByRole('tab', { name: 'Chat', exact: true }).click()
  await expect.poll(activeWatches).toBe(0)
})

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

  await page.getByRole('tab', { name: '费用', exact: true }).click()
  const panel = page.locator('[data-conversation-composer-overlay]')
  const widgets = panel.getByRole('region', { name: '费用组件' })
  const accountStream = panel.getByRole('region', { name: '计费流', exact: true })
  await accountStream.getByText('下方明细已筛选 4 / 4 条', { exact: true }).waitFor()
  expect((await widgets.boundingBox())!.x).toBeLessThan((await accountStream.boundingBox())!.x)
  if (process.env['DSH_COST_SCREENSHOTS']) {
    await page.screenshot({ path: `${process.env['DSH_COST_SCREENSHOTS']}/zh-account-1280-light.png`, animations: 'disabled' })
    await scaffold.ctx.settings.update('ui-theme', { preference: 'dark' })
    await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).toBe('')
    await page.screenshot({ path: `${process.env['DSH_COST_SCREENSHOTS']}/zh-account-1280-dark.png`, animations: 'disabled' })
    await scaffold.ctx.settings.update('ui-theme', { preference: 'light' })
    await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).toBeNull()
  }
  await page.setViewportSize({ width: 1040, height: 844 })
  await expect.poll(async () => (await widgets.boundingBox())!.x < (await accountStream.boundingBox())!.x).toBe(true)
  expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  if (process.env['DSH_COST_SCREENSHOTS']) {
    await page.screenshot({ path: `${process.env['DSH_COST_SCREENSHOTS']}/zh-account-1040-light.png`, animations: 'disabled' })
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await accountStream.getByRole('button', { name: '逐请求' }).click()
  const filterToggle = accountStream.getByRole('button', { name: '筛选' })
  if (await filterToggle.isVisible()) await filterToggle.click()
  await accountStream.getByRole('button', { name: '仅看未定价' }).click()
  await accountStream.getByText('下方明细已筛选 1 / 4 条', { exact: true }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  await page.getByRole('tab', { name: '对话', exact: true }).click()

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
