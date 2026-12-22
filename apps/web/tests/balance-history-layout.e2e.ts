/** Balance sample bubbles stay inside their plot while its layout changes. */
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type {} from '@deepseek-ai/dsh-balance'
import { BalanceEngine } from '../../../packages/credentials/balance/src/engine.ts'
import { launchWebScaffold } from './scaffold.ts'
import { openSettings, ZH_BROWSER_LOCALE } from './support.ts'

it('keeps sub-cent observations and a small rise visible in a dense history in both palettes', async () => {
  const scaffold = await launchWebScaffold({ developerTools: false,
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)) })
  onTestFinished(() => scaffold.close())
  await scaffold.ctx.settings.mutate('ui-settings-account', [
    { op: 'set', path: ['step'], value: 'done' }, { op: 'set', path: ['completion'], value: 'completed' },
  ])
  const amounts = Array.from({ length: 500 }, (_, index) =>
    ((63_889_919 - index * 20 + (index === 4 ? 40 : 0)) / 1_000_000).toFixed(6))
  const time = (index: number): number => Date.UTC(2026, 10, 17, 1, index)
  const samples = amounts.map((toppedUp, index) => ({ time: time(index),
    wallets: [{ currency: 'CNY' as const, toppedUp, granted: '0' }] }))
  const engine = new BalanceEngine({
    identify: async () => ({ key: 'balance-fixture', account: 'api-key', query: async () => null, current: async () => true }),
    read: () => samples, write: async () => {}, limit: samples.length, displayLimit: 240, timeoutMs: 1000, now: Date.now,
    retention: () => ({ mode: 'off', count: 2000, days: 30 }),
  })
  onTestFinished(() => engine.close())
  const balance = vi.spyOn(scaffold.ctx.uncensoredBalance, 'get').mockImplementation((client, view) => engine.read(client, 'local', view))
  onTestFinished(() => { balance.mockRestore() })
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, locale: ZH_BROWSER_LOCALE,
    timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce' })
  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  await openSettings(page, 'zh')
  const dialog = page.getByRole('dialog', { name: '设置', exact: true })
  await dialog.getByRole('navigation').getByRole('button', { name: '模型', exact: true }).click()
  const plot = dialog.getByRole('slider', { name: '总余额采样曲线' })
  await expect.poll(() => plot.getAttribute('aria-valuemax')).toBe('499')
  const rise = await plot.locator('path[class*="increase"]').getAttribute('d')
  const jump = /^M([\d.]+),[\d.]+ V[\d.]+$/u.exec(rise ?? '')
  expect(jump).not.toBeNull()
  expect(Number(jump?.[1])).toBeCloseTo(52 + 4 / (amounts.length - 1) * 252)
  const screenshots = fileURLToPath(new URL('../../../.artifacts/screenshots/balance-precision', import.meta.url))
  await mkdir(screenshots, { recursive: true })
  for (const preference of ['light', 'dark'] as const) {
    await scaffold.ctx.settings.update('ui-theme', { preference })
    const rect = await plot.boundingBox()
    if (rect === null) throw new Error('Balance plot is missing')
    for (const index of [0, 4, amounts.length - 1]) {
      const ratio = (6 + index / (amounts.length - 1) * 252) / 264
      await page.mouse.move(rect.x + rect.width * ratio, rect.y + rect.height / 2)
      await expect.poll(() => plot.getByRole('status').innerText()).toContain(`¥${amounts[index]}`)
      expect(await plot.getByRole('status').locator('time').getAttribute('datetime')).toBe(new Date(time(index)).toISOString())
    }
    expect(await plot.getAttribute('aria-valuemax')).toBe('499')
    expect(await dialog.getByText('-¥0.00998', { exact: true }).count()).toBe(1)
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    await dialog.screenshot({ path: join(screenshots, `${preference}.png`) })
  }
  const start = dialog.getByRole('slider', { name: '区间起点' })
  const end = dialog.getByRole('slider', { name: '区间终点' })
  await start.focus()
  await start.press('ArrowRight')
  await end.focus()
  await end.press('ArrowLeft')
  await expect.poll(() => plot.getAttribute('aria-valuemax')).toBe('497')
  await plot.focus()
  await plot.press('Home')
  expect(await plot.getByRole('status').locator('time').getAttribute('datetime')).toBe(new Date(time(1)).toISOString())
  await plot.press('End')
  expect(await plot.getByRole('status').locator('time').getAttribute('datetime')).toBe(new Date(time(498)).toISOString())
  const sidebar = dialog.getByRole('switch', { name: '侧栏显示余额' })
  await sidebar.click()
  await expect.poll(() => sidebar.getAttribute('aria-checked')).toBe('false')
  expect(await plot.isVisible()).toBe(true)
  await sidebar.click()
  const track = await start.boundingBox()
  if (!track) throw new Error('The history range control is missing')
  const y = track.y + track.height / 2
  await page.mouse.move(track.x + 9, y)
  await page.mouse.down()
  await page.mouse.move(track.x + track.width * .25, y, { steps: 6 })
  await page.mouse.up()
  await expect.poll(() => start.inputValue().then(Number)).toBeGreaterThan(100)
  await page.mouse.move(track.x + track.width - 9, y)
  await page.mouse.down()
  await page.mouse.move(track.x + track.width * .75, y, { steps: 6 })
  await page.mouse.up()
  await expect.poll(() => end.inputValue().then(Number)).toBeLessThan(400)
  const window = dialog.getByRole('button', { name: '侧栏曲线范围' })
  for (const label of ['半天', '一天', '半个月', '一个月', '一周']) {
    await window.click()
    if (label === '半天' || label === '半个月') {
      await page.getByRole('menuitem', { name: label, exact: true }).waitFor()
      await page.screenshot({ path: join(screenshots, 'sidebar-' + label + '.png') })
    }
    await page.getByRole('menuitem', { name: label, exact: true }).click()
    await expect.poll(() => window.innerText()).toContain(label)
  }
})

describe.each([{ name: 'Chromium', engine: chromium }, { name: 'WebKit', engine: webkit }])('balance history layout ($name)', ({ name, engine }) => {
  it('refits a retained sample bubble after a plot resize in both palettes and font sizes', async () => {
    const scaffold = await launchWebScaffold({ developerTools: false,
      extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)) })
    onTestFinished(() => scaffold.close())
    await scaffold.ctx.settings.mutate('ui-settings-account', [
      { op: 'set', path: ['step'], value: 'done' }, { op: 'set', path: ['completion'], value: 'completed' },
    ])
    const balance = vi.spyOn(scaffold.ctx.uncensoredBalance, 'get').mockResolvedValue({
      status: 'ready', source: 'api', account: 'api-key', sampleCount: 4,
      samples: ([[0, 128.50], [1, 128.40], [181, 128.40], [182, 128.30]] as const).map(([minute, amount]) => ({
        time: Date.UTC(2026, 10, 11, 0, minute),
        wallets: [{ currency: 'CNY', toppedUp: amount.toFixed(2), granted: '0' }] })),
    })
    onTestFinished(() => { balance.mockRestore() })
    const browser = await engine.launch()
    onTestFinished(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: ZH_BROWSER_LOCALE,
      timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce' })
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await openSettings(page, 'zh')
    const dialog = page.getByRole('dialog', { name: '设置', exact: true })
    await dialog.getByRole('navigation').getByRole('button', { name: '模型', exact: true }).click()
    const plot = dialog.getByRole('slider', { name: '总余额采样曲线' })
    await plot.waitFor()
    const screenshots = fileURLToPath(new URL('../../../.artifacts/screenshots/balance-history-layout', import.meta.url))
    await mkdir(screenshots, { recursive: true })
    for (const preference of ['light', 'dark'] as const) for (const fontSize of [14, 22]) for (const width of [1280, 390]) {
      await scaffold.ctx.settings.update('ui-theme', { preference, fontSize })
      await expect.poll(() => page.evaluate(() => document.body.style.getPropertyValue('--dsh-content-font-size'))).toBe(`${String(fontSize)}px`)
      await page.setViewportSize({ width, height: 900 })
      await plot.scrollIntoViewIfNeeded()
      const rect = await plot.boundingBox()
      if (rect === null) throw new Error('Balance plot is missing')
      await plot.dispatchEvent('pointermove', { pointerType: 'mouse', clientX: rect.x + 20, clientY: rect.y + 20 })
      const tip = plot.getByRole('status')
      await tip.waitFor()
      const selected = await plot.getAttribute('aria-valuenow')
      const connector = plot.locator('path[stroke-dasharray]')
      await connector.waitFor({ state: 'attached' })
      await plot.evaluate((node) => { node.style.width = '68px' })
      await connector.waitFor({ state: 'detached' })
      expect(await plot.locator('path[class*="line"]').first().getAttribute('d')).toMatch(/^M[^M]+$/u)
      await plot.evaluate((node) => { node.style.width = '100px' })
      await connector.waitFor({ state: 'attached' })
      await expect.poll(() => plot.evaluate((node) => {
        const bubble = node.querySelector('[role="status"]')
        if (bubble === null) return false
        const plot = node.getBoundingClientRect(), tip = bubble.getBoundingClientRect()
        return tip.left >= plot.left - 1 && tip.right <= plot.right + 1 && tip.top >= plot.top - 1 && tip.bottom <= plot.bottom + 1
      })).toBe(true)
      expect(await plot.getAttribute('aria-valuenow')).toBe(selected)
      expect(await tip.innerText()).toContain('¥128.50')
      await plot.evaluate((node) => { node.style.removeProperty('width') })
      await expect.poll(() => plot.evaluate((node) => {
        const bubble = node.querySelector('[role="status"]')!
        return bubble.getBoundingClientRect().right <= node.getBoundingClientRect().right + 1
      })).toBe(true)
      expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
      if (width === 390 && fontSize === 22) await plot.locator('xpath=ancestor::section[1]').screenshot({ path: join(screenshots, `${name}-${preference}.png`) })
      await plot.dispatchEvent('pointerout', { pointerType: 'mouse' })
      await tip.waitFor({ state: 'hidden' })
    }
    await dialog.getByRole('switch', { name: '显示余额并采样' }).click()
    await plot.waitFor({ state: 'hidden' })
    await dialog.getByText('余额显示与采样已关闭', { exact: true }).waitFor()
    await dialog.screenshot({ path: join(screenshots, `${name}-disabled.png`) })
  })
})
