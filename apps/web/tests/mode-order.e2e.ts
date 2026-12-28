/** Specialized mode ordering: card drag, fixed Default slot, gray forbidden drop, menus, tabs, and persistence. */
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { expect, it, onTestFailed, onTestFinished } from 'vitest'
import { launchWebScaffold, watchConsole } from './scaffold.ts'
import { newConversationReplayPage, openSettings, saveFailureShot } from './support.ts'

const SHOTS = fileURLToPath(new URL('../../../.artifacts/mode-order/', import.meta.url))

async function dragPointer(
  page: Page,
  cardId: string,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await expect.poll(() => page.locator(`[data-agent-preset-id="${cardId}"]`).getAttribute('data-dragging'), { timeout: 5_000 }).toBe('true')
  await page.mouse.move(to.x, to.y, { steps: 14 })
}

async function cardCenters(page: Page): Promise<Record<string, { x: number; y: number; left: number; width: number }>> {
  return await page.locator('[data-agent-preset-id]').evaluateAll((cards) => {
    const result: Record<string, { x: number; y: number; left: number; width: number }> = {}
    for (const card of cards) {
      const id = card.getAttribute('data-agent-preset-id')
      if (id === null) continue
      const rect = card.getBoundingClientRect()
      result[id] = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, left: rect.left, width: rect.width }
    }
    return result
  })
}

async function menuOrder(page: Page): Promise<string[]> {
  const menu = page.getByRole('menu')
  await menu.waitFor()
  return await menu.getByRole('menuitem').evaluateAll((items) => {
    const labels = ['Default', 'Security', 'Reverse engineering', 'Writing']
    return items.map((item) => {
      const text = item.textContent ?? ''
      return labels.find(label => text.startsWith(label)) ?? text
    })
  })
}

it('persists specialized mode drag order and applies it to cards, tabs, and mode menus while Default stays fixed', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
  })
  onTestFinished(() => scaffold.close())
  const browser: Browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await newConversationReplayPage(browser, 1050)
  const tripwire = watchConsole(page)
  await mkdir(SHOTS, { recursive: true })
  onTestFailed(() => saveFailureShot(page, 'mode-order-failure'))

  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  await openSettings(page, 'en')
  const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
  await settings.getByRole('button', { name: 'Modes', exact: true }).click()
  await settings.getByRole('heading', { name: 'Modes', exact: true }).waitFor()

  const cardIds = async (): Promise<string[]> =>
    settings.locator('[data-agent-preset-id]').evaluateAll(cards => cards.map(card => card.getAttribute('data-agent-preset-id') ?? ''))
  const pollCards = (expected: string[]) => expect.poll(cardIds, { timeout: 10_000 }).toEqual(expected)
  const positions = async (): Promise<(string | null)[]> =>
    settings.locator('[data-agent-preset-id]').evaluateAll(cards => cards.map(card => card.querySelector('[data-mode-position]')?.getAttribute('data-mode-position') ?? null))

  await pollCards(['standard', 'security', 'reverse', 'writing'])
  await expect.poll(positions).toEqual(['1', '2', '3', '4'])
  await scaffold.ctx.settings.update('ui-theme', { preference: 'light' })
  await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).toBeNull()
  await page.waitForTimeout(600)
  await page.screenshot({ path: join(SHOTS, 'modes-default-light.png') })

  // Dragging onto Default marks it gray and refuses the drop.
  let centers = await cardCenters(page)
  await dragPointer(page, 'security', { x: centers.security!.x, y: centers.security!.y }, { x: centers.standard!.x, y: centers.standard!.y })
  await expect.poll(() => settings.locator('[data-agent-preset-id="standard"]').getAttribute('data-drop-forbidden')).toBe('true')
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(SHOTS, 'modes-default-forbidden-gray.png') })
  await page.mouse.up()
  await pollCards(['standard', 'security', 'reverse', 'writing'])
  expect(await settings.locator('[data-agent-preset-id="standard"]').getAttribute('data-drop-forbidden')).toBeNull()
  expect(scaffold.ctx.agentPresets.defaultId).toBe('standard')

  // Drag Writing onto Security's slot by long-pressing its card body; Default stays in place.
  centers = await cardCenters(page)
  await dragPointer(
    page,
    'writing',
    { x: centers.writing!.x, y: centers.writing!.y },
    { x: centers.security!.x, y: centers.security!.y },
  )
  await expect.poll(() => settings.locator('[data-agent-preset-id="writing"] [data-mode-position]').textContent()).toBe('2')
  await page.waitForTimeout(350)
  await page.screenshot({ path: join(SHOTS, 'modes-drag-preview.png') })
  await page.mouse.up()
  await pollCards(['standard', 'writing', 'security', 'reverse'])
  await expect.poll(positions).toEqual(['1', '2', '3', '4'])
  expect(await settings.locator('[data-agent-preset-id="writing"] [data-mode-position]').textContent()).toBe('2')
  const tabNames = () => settings.getByRole('tablist', { name: 'Modes with configuration' }).getByRole('tab').allTextContents()
  await expect.poll(tabNames).toEqual(['Writing', 'Security', 'Reverse engineering'])

  // Hero dropdown shares the roster order; reload keeps the order.
  await settings.getByRole('button', { name: 'Close', exact: true }).last().click()
  await page.getByRole('button', { name: 'Default', exact: true }).click()
  await expect.poll(() => menuOrder(page)).toEqual(['Default', 'Writing', 'Security', 'Reverse engineering'])
  await page.keyboard.press('Escape')
  await page.reload()
  await page.getByRole('button', { name: 'Default', exact: true }).waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Default', exact: true }).click()
  await expect.poll(() => menuOrder(page)).toEqual(['Default', 'Writing', 'Security', 'Reverse engineering'])
  await page.keyboard.press('Escape')

  // Keyboard card-body reorder and external Host settings edits both converge open surfaces.
  await openSettings(page, 'en')
  await settings.getByRole('button', { name: 'Modes', exact: true }).click()
  await pollCards(['standard', 'writing', 'security', 'reverse'])
  const reverseCard = settings.locator('[data-agent-preset-id="reverse"] [data-mode-card-body]')
  await reverseCard.press('ArrowLeft')
  await pollCards(['standard', 'writing', 'reverse', 'security'])
  await page.keyboard.press('ArrowLeft')
  await pollCards(['standard', 'reverse', 'writing', 'security'])
  await scaffold.ctx.settings.update('agent-preset-registry', { modeOrder: ['reverse', 'security', 'writing'] })
  await pollCards(['standard', 'reverse', 'security', 'writing'])

  // Dark theme and a narrow window keep the badges and cards aligned without horizontal overflow.
  await scaffold.ctx.settings.update('ui-theme', { preference: 'dark' })
  await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).not.toBeNull()
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(SHOTS, 'modes-dark-wide.png') })
  await page.setViewportSize({ width: 560, height: 1000 })
  await page.waitForTimeout(350)
  const overflow = await settings.evaluate(el => el.scrollWidth - el.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  await page.screenshot({ path: join(SHOTS, 'modes-dark-narrow.png') })

  expect(tripwire.pageErrors).toEqual([])
})
