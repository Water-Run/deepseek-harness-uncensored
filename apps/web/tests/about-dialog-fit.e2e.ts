/** The About dialog fits a full-screen window without a vertical scrollbar. */
import manifest from '../../../product.json' with { type: 'json' }
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, type Locator } from 'playwright'
import { expect, it } from 'vitest'
import { launchWebScaffold, watchConsole } from './scaffold.ts'
import { configureConversationReplay } from './support.ts'

/** Scrollable descendants of the dialog, named by class for a readable failure. */
async function scrollableDescendants(dialog: Locator): Promise<string[]> {
  return dialog.evaluate((node: Element) => [node, ...node.querySelectorAll('*')]
    .filter((element): element is HTMLElement => element instanceof HTMLElement)
    .filter((element) => {
      const style = getComputedStyle(element)
      return (style.overflowY === 'auto' || style.overflowY === 'scroll') && element.scrollHeight > element.clientHeight + 1
    })
    .map(element => `${element.className || element.tagName}:${element.scrollHeight}/${element.clientHeight}`))
}

const nextVersion = '2099.01.01.0'

it.each([
  { locale: 'zh-CN', close: '关闭', account: '账号菜单', about: '关于', status: '有新版本', defenseHeading: 'PayloadsAllTheThings 知识文本', topics: '专题文档 104 篇', kuna: 'Kuna（桌面版）' },
  { locale: 'en-US', close: 'Close', account: 'Account menu', about: 'About', status: 'A new version is available', defenseHeading: 'PayloadsAllTheThings knowledge text', topics: '104 topic articles', kuna: 'Kuna (desktop)' },
  ...[
    { locale: 'ja-JP', close: '閉じる', account: 'アカウントメニュー', topics: 'トピック 104 件', kuna: 'Kuna（デスクトップ版）' },
    { locale: 'es-ES', close: 'Cerrar', account: 'Menú de cuenta', topics: '104 temas', kuna: 'Kuna (escritorio)' },
    { locale: 'fr-FR', close: 'Fermer', account: 'Menu du compte', topics: '104 sujets', kuna: 'Kuna (bureau)' },
    { locale: 'de-DE', close: 'Schließen', account: 'Kontomenü', topics: '104 Themen', kuna: 'Kuna (Desktop)' },
    { locale: 'ru-RU', close: 'Закрыть', account: 'Меню аккаунта', topics: '104 тем', kuna: 'Kuna (настольная версия)' },
    { locale: 'pt-BR', close: 'Fechar', account: 'Menu da conta', topics: '104 tópicos', kuna: 'Kuna (desktop)' },
  ].map(labels => ({ ...labels, about: 'About', status: 'A new version is available', defenseHeading: 'PayloadsAllTheThings knowledge text' })),
])('keeps the About dialog scroll-free at full-screen heights ($locale)', async (labels) => {
  const languagePack = fileURLToPath(new URL('./fixtures/plugins/fixture-language-pack', import.meta.url))
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
    ...(labels.locale === 'zh-CN' || labels.locale === 'en-US' ? {} : {
      profile: { packages: [{ dir: languagePack, enabled: true }] },
    }),
  })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ locale: labels.locale, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
    await configureConversationReplay(page)
    const checks: string[] = []
    await page.route('https://api.github.com/repos/Water-Run/deepseek-harness-uncensored/releases**', async (route) => {
      checks.push(route.request().url())
      await route.fulfill({ json: {
        tag_name: `v${nextVersion}`, prerelease: false,
        html_url: `https://github.com/Water-Run/deepseek-harness-uncensored/releases/tag/v${nextVersion}`,
      } })
    })
    const consoleWatch = watchConsole(page)
    await scaffold.ctx.settings.update('ui-theme', { preference: 'light' })
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.getByRole('button', { name: labels.account, exact: true }).click()
    await page.getByRole('menuitem', { name: labels.about, exact: true }).click()
    const dialog = page.getByRole('dialog', { name: labels.about, exact: true })
    await dialog.waitFor()
    await dialog.getByText(`${labels.status} · ${nextVersion}`, { exact: true }).waitFor()
    expect(await dialog.getByText(labels.about, { exact: true }).count()).toBe(0)

    const { version, repository, commit } = manifest.purge
    expect(await dialog.getByText(version, { exact: true }).count()).toBe(1)
    const source = dialog.getByRole('link', { name: commit.slice(0, 12), exact: true })
    expect(await source.getAttribute('href')).toBe(`${repository}/commit/${commit}`)
    await dialog.getByRole('heading', { name: labels.defenseHeading, exact: true }).waitFor()
    expect(await dialog.getByText(labels.kuna, { exact: false }).count()).toBe(1)
    expect(await dialog.getByRole('link', { name: manifest.kuna.version, exact: true }).getAttribute('href')).toBe(manifest.kuna.repository)
    expect(await dialog.getByText(manifest.payloads.commit.slice(0, 12), { exact: true }).count()).toBe(1)
    expect(await dialog.getByText(labels.topics, { exact: false }).count()).toBe(1)
    expect(await dialog.getByRole('tab').count()).toBe(0)

    const shots = fileURLToPath(new URL('../../../.artifacts/screenshots/about', import.meta.url))
    await mkdir(shots, { recursive: true })
    for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }]) {
      await page.setViewportSize(viewport)
      await expect.poll(() => scrollableDescendants(dialog), { timeout: 5000 }).toEqual([])
      expect(await dialog.evaluate(el => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      const frame = await dialog.boundingBox()
      const brand = await dialog.getByRole('region').first().boundingBox()
      if (!frame || !brand) throw new Error('About layout is missing')
      expect(brand.x).toBeCloseTo(frame.x, 0)
      expect(brand.y).toBeCloseTo(frame.y, 0)
      expect(brand.height).toBeCloseTo(frame.height, 0)
      await dialog.screenshot({ path: join(shots, `${labels.locale}-${viewport.width}.png`) })
    }
    await page.setViewportSize({ width: 390, height: 760 })
    await scaffold.ctx.settings.update('ui-theme', { preference: 'dark' })
    await expect.poll(() => page.evaluate(() => document.body.hasAttribute('data-ds-dark-theme'))).toBe(true)
    const banner = dialog.getByRole('region').first()
    const frame = await dialog.boundingBox()
    const brand = await banner.boundingBox()
    if (!frame || !brand) throw new Error('About banner is missing')
    expect(brand.width).toBeCloseTo(frame.width, 0)
    await dialog.screenshot({ path: join(shots, labels.locale + '-390.png') })
    await dialog.getByRole('link', { name: /^REA /u }).scrollIntoViewIfNeeded()
    await dialog.getByRole('button', { name: labels.close, exact: true }).click()
    await dialog.waitFor({ state: 'detached' })
    expect(checks).toEqual(['https://api.github.com/repos/Water-Run/deepseek-harness-uncensored/releases/latest'])
    expect(consoleWatch.pageErrors).toEqual([])
  } finally {
    await browser.close()
    await scaffold.close()
  }
})
