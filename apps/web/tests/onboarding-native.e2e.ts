// The Host's native-onboarding setting must reach the assembled browser before its dialogs register.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import {
  acknowledgeReloadConnectionLoss, assertFixtureInventory, captureStableAria, compareOrRefreshGolden,
  launchWebScaffold, watchConsole, webSnapshotMode, WELCOME_NOTICE_COPY, type WebScaffold,
} from './scaffold.ts'
import { openSettings, ZH_BROWSER_LOCALE, saveFailureShot } from './support.ts'

const SNAPSHOT_DIR = fileURLToPath(new URL('./expected/onboarding-native', import.meta.url))
const SIGNED_OUT_MENU_EXPECTED = join(SNAPSHOT_DIR, 'signed-out-menu.expected.md')
const MODE = webSnapshotMode()

describe.skipIf(MODE === 'record').each([false, true])('web e2e: native credential onboarding (desktop marker: %s)', (desktop) => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    scaffold = await launchWebScaffold({
      deepSeekMissingCredential: true,
      welcomeNoticePending: true,
      extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
    })
    browser = await chromium.launch()
    page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: ZH_BROWSER_LOCALE,
      reducedMotion: desktop ? 'no-preference' : 'reduce' })
    // The shared menu golden uses the Linux shortcut profile on every test host.
    await page.addInitScript(() => { Object.defineProperty(navigator, 'platform', { value: 'Linux x86_64' }) })
    if (desktop) await page.addInitScript(() => { Object.defineProperty(globalThis, 'dshDesktop', { value: { protocolVersion: 1 } }) })
    tripwire = watchConsole(page)
  })

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('offers account login from the welcome page without changing credentials', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-onboarding-native'))
    const credentialPath = join(scaffold.harnessHome, '.credentials.yaml')
    // The token exchange registers a browser device before onboarding starts.
    const login = await page.request.get(scaffold.authenticatedUrl, { maxRedirects: 0 })
    expect(login.status()).toBe(303)
    await login.dispose()
    const credentials = await readFile(credentialPath, 'utf8')
    await page.goto(scaffold.baseUrl, { waitUntil: 'load' })
    const welcome = page.getByRole('dialog', { name: WELCOME_NOTICE_COPY.zh.title })
    await welcome.waitFor()
    await welcome.locator('[data-welcome-scene]').waitFor()
    expect(await welcome.locator('canvas[aria-hidden="true"]').count()).toBe(1)
    if (desktop) {
      await welcome.locator('[data-filling]').waitFor()
      expect(await welcome.getByRole('button').count()).toBe(0)
      await page.keyboard.press('Enter')
      await welcome.locator('[data-landed]').waitFor({ timeout: 16_000 })
      expect(await welcome.getByRole('button').count()).toBe(0)
    }
    await welcome.getByRole('button', { name: '登录' }).waitFor({ timeout: 3000 })
    expect(await welcome.getByRole('button').allTextContents()).toEqual(['登录'])
    expect(await welcome.locator('input,select,textarea').count()).toBe(0)
    const version = welcome.locator('span').filter({ hasText: /^\d{4}\.\d{2}\.\d{2}\.\d+$/u })
    expect(await version.count()).toBe(0)
    await saveFailureShot(page, desktop ? 'screenshots/welcome-desktop' : 'screenshots/welcome-web')
    await page.setViewportSize({ width: 390, height: 844 })
    await saveFailureShot(page, desktop ? 'screenshots/welcome-desktop-narrow' : 'screenshots/welcome-web-narrow')
    const enter = welcome.getByRole('button', { name: '登录' })
    const bounds = await enter.boundingBox()
    expect(bounds && bounds.y + bounds.height).toBeLessThanOrEqual(844)
    expect(await welcome.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    const clickedAt = await page.evaluate(() => performance.now())
    await enter.click()
    if (desktop) {
      await welcome.locator('[data-entering]').waitFor({ timeout: 2000 })
      expect(await enter.isDisabled()).toBe(true)
    }
    await welcome.waitFor({ state: 'detached' })
    if (desktop) expect(await page.evaluate(() => performance.now()) - clickedAt).toBeGreaterThanOrEqual(300)
    await page.setViewportSize({ width: 1440, height: 960 })

    const signIn = page.getByRole('dialog', { name: '开始使用', exact: true })
    await signIn.getByRole('button', { name: '添加 API Key' }).waitFor()
    await saveFailureShot(page, 'screenshots/welcome-sign-in')
    await signIn.getByRole('button', { name: '关闭' }).click()
    await signIn.waitFor({ state: 'detached' })

    for (const reload of [false, true]) {
      if (reload) {
        const warningsBefore = tripwire.warnings.length
        await page.reload({ waitUntil: 'load' })
        acknowledgeReloadConnectionLoss(tripwire, warningsBefore)
      }
      const accountMenu = page.getByRole('button', { name: '账号菜单', exact: true })
      await accountMenu.waitFor()
      expect(await accountMenu.textContent()).toBe('更多')
      const triggerBox = (await accountMenu.boundingBox())!
      expect(Math.abs(triggerBox.height - 32)).toBeLessThan(1)
      await accountMenu.click()
      const menu = page.getByRole('menu')
      await menu.waitFor()
      expect(await menu.getByRole('menuitem').count()).toBe(6)
      for (const name of ['设置', '费用', '提交 Issue', 'GitHub 仓库', '关于', '登录']) {
        expect(await menu.getByRole('menuitem', { name, exact: true }).count()).toBe(1)
      }
      const menuBox = (await menu.boundingBox())!
      expect(menuBox.width).toBeGreaterThanOrEqual(124)
      expect(menuBox.width).toBeLessThanOrEqual(280)
      expect(Math.abs(menuBox.height - 248)).toBeLessThan(1)
      expect(Math.abs(triggerBox.y - (menuBox.y + menuBox.height) - 4)).toBeLessThan(1)
      for (const row of await menu.getByRole('menuitem').all()) {
        const rowBox = (await row.boundingBox())!
        expect(Math.abs(rowBox.height - 40)).toBeLessThan(1)
        expect(Math.abs(menuBox.width - rowBox.width - 8)).toBeLessThan(1)
        const glyph = (await row.locator('svg').first().boundingBox())!
        expect(Math.abs(glyph.width - 16)).toBeLessThan(1)
        expect(Math.abs(glyph.height - 16)).toBeLessThan(1)
      }
      const menuAria = await captureStableAria(page, '[role="menu"]', scaffold.workspaceCwd)
      await compareOrRefreshGolden(SIGNED_OUT_MENU_EXPECTED, menuAria, MODE)
      await page.keyboard.press('Escape')
      await menu.waitFor({ state: 'detached' })
      expect(await page.getByRole('dialog', { name: '开始使用', exact: true }).count()).toBe(0)
      await openSettings(page, 'zh')
      const settings = page.getByRole('dialog', { name: '设置', exact: true })
      await settings.getByRole('button', { name: '模型', exact: true }).click()
      await settings.getByLabel('API 密钥', { exact: true }).waitFor()
      expect(await page.getByRole('dialog', { name: '添加一个 API Key 开始使用' }).count()).toBe(0)
      expect(await welcome.count()).toBe(0)
      expect(await readFile(credentialPath, 'utf8')).toBe(credentials)
      const aria = await captureStableAria(page, '[role="dialog"]', scaffold.workspaceCwd)
      await compareOrRefreshGolden(join(SNAPSHOT_DIR, desktop ? 'models.expected.md' : 'models-web.expected.md'), aria, MODE)
      await page.keyboard.press('Escape')
    }
    expect(tripwire.warnings).toEqual([])
    expect(tripwire.pageErrors).toEqual([])
    await assertFixtureInventory(SNAPSHOT_DIR, ['models.expected.md', 'models-web.expected.md', 'signed-out-menu.expected.md'])
  })
})
