/** Inspect the owner billing controls with the additional language pack at both responsive layouts. */
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { expect, it, onTestFinished } from 'vitest'
import { launchWebScaffold, watchConsole } from './scaffold.ts'

const cases = [
  ['en-US', 'Account menu', 'Costs', 'Cost widgets', 'Billing stream', '1 hour', 'Start of range', 'End of range'],
  ['zh-CN', '账号菜单', '费用', '费用组件', '计费流', '1 小时', '区间起点', '区间终点'],
  ['ja-JP', 'アカウントメニュー', '費用', '費用ウィジェット', '課金ストリーム', '1時間', '期間の開始', '期間の終了'],
  ['es-ES', 'Menú de cuenta', 'Costes', 'Widgets de coste', 'Flujo de facturación', '1 hora', 'Inicio del intervalo', 'Fin del intervalo'],
  ['fr-FR', 'Menu du compte', 'Coûts', 'Widgets de coût', 'Flux de facturation', '1 heure', 'Début de la période', 'Fin de la période'],
  ['de-DE', 'Kontomenü', 'Kosten', 'Kosten-Widgets', 'Abrechnungsstrom', '1 Stunde', 'Anfang des Zeitraums', 'Ende des Zeitraums'],
  ['ru-RU', 'Меню аккаунта', 'Расходы', 'Виджеты расходов', 'Поток начислений', '1 час', 'Начало периода', 'Конец периода'],
  ['pt-PT', 'Menu da conta', 'Custos', 'Widgets de custo', 'Fluxo de faturação', '1 hora', 'Início do período', 'Fim do período'],
] as const

it('keeps localized account billing regions accessible on wide and narrow screens', async () => {
  const scaffold = await launchWebScaffold({
    firstUse: true,
    profile: { packages: [{
      dir: fileURLToPath(new URL('./fixtures/plugins/fixture-language-pack', import.meta.url)), enabled: true,
    }] },
    extraOverlayPath: ['default-model.overlay.yml', 'pin-browse-picker.overlay.yml']
      .map(name => fileURLToPath(new URL(name, import.meta.url))),
  })
  onTestFinished(() => scaffold.close())
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  for (const [locale, account, title, widgets, stream, hour, start, end] of cases) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale, reducedMotion: 'reduce' })
    const warnings = watchConsole(page)
    try {
      await page.goto(scaffold.authenticatedUrl)
      await page.getByRole('button', { name: account, exact: true }).click()
      await page.getByRole('menuitem', { name: title, exact: true }).click()
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      const left = dialog.getByRole('region', { name: widgets, exact: true })
      const right = dialog.getByRole('region', { name: stream, exact: true })
      await Promise.all([left.waitFor(), right.waitFor()])
      await left.locator('[data-widget-id="quota-usage"]').getByText(hour, { exact: false }).first().waitFor()
      for (const name of [start, end]) {
        const slider = dialog.getByRole('slider', { name, exact: true })
        expect(await slider.getAttribute('aria-valuetext'), locale).toBeTruthy()
      }
      for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 844 })
        await expect.poll(async () => {
          const [a, b] = await Promise.all([left.boundingBox(), right.boundingBox()])
          return !!a && !!b && (width > 390 ? a.x + a.width <= b.x + 1 : a.y + a.height <= b.y + 1)
        }).toBe(true)
        expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1), locale).toBe(true)
        expect(await left.locator('[data-widget-id] h3').evaluateAll(headings =>
          headings.length > 0 && headings.every(node => node.scrollWidth <= node.clientWidth + 1),
        ), locale).toBe(true)
        const breakdown = left.locator('[data-widget-id="reserved-settled"]')
        await breakdown.getByRole('button', { expanded: false }).first().waitFor()
        expect(await breakdown.evaluate(node => node.scrollWidth <= node.clientWidth + 1), locale).toBe(true)
        const directory = process.env['DSH_COST_SCREENSHOTS']
        if (directory) await page.screenshot({ path: join(directory, `${locale}-${width}.png`), animations: 'disabled' })
      }
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      expect(warnings.pageErrors, locale).toEqual([])
    } finally {
      await page.close()
    }
  }
})
