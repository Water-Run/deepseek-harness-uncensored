/** Security entry and optional owner rules in the shipped Web profile. @module */
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { expect, it, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createWebConnectionRpc } from '@deepseek-ai/dsh-client-connection/src/client/rpc.ts'
import type { TargetRuleId } from '@deepseek-ai/dsh-target-protection/types'
import type {} from '@deepseek-ai/dsh-target-protection/settings'
import { BUNDLED_COUNTRY_SOURCE } from '../../../packages/guard/target-protection/src/country-source.ts'
import { launchWebScaffold } from './scaffold.ts'
import { newEnglishPage, openSettings, saveFailureShot } from './support.ts'

const patch = fileURLToPath(new URL('../../cli/config/examples/target-protection.yml', import.meta.url))
const cliManifest = fileURLToPath(new URL('../../cli/package.json', import.meta.url))
const picker = fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url))

it('delivers guarded file changes and withdraws the watch on a new production rule', async () => {
  const scaffold = await launchWebScaffold({ extraOverlayPath: [patch, picker], extraInstallAnchors: [cliManifest] })
  const caller = new AbortController()
  try {
    const fixture = join(scaffold.workspaceCwd, 'guarded-files')
    await mkdir(fixture)
    const path = join(fixture, 'watched.txt')
    await writeFile(path, 'before')
    const target = await scaffold.ctx.fs.resolve(path)
    const directory = await scaffold.ctx.fs.resolve(fixture)
    await expect(scaffold.ctx.fs.readText(target)).resolves.toBe('before')
    await expect(scaffold.ctx.fs.listDir(directory)).resolves.toEqual(expect.arrayContaining([expect.objectContaining({ name: 'watched.txt' })]))
    const changed = vi.fn<(error?: Error) => void>()
    const close = await scaffold.ctx.fs.watch(target, changed, caller.signal)
    try {
      await writeFile(path, 'updated')
      await vi.waitFor(() => { expect(changed).toHaveBeenCalledWith() }, { timeout: 10_000 })
      const previous = await scaffold.ctx.targetProtection.snapshot()
      const rpc = createWebConnectionRpc((path, init) => scaffold.hostFetch(String(path), init))
      const configured = await rpc.call('/api', 'targetProtectionSettings/configure', { args: { update: {
        expectedRevision: previous.revision,
        preferences: { mainlandEnabled: false, rules: [{ id: brandString<TargetRuleId>(randomUUID()),
          name: 'Owned file', address: path, match: 'path', enabled: true, kind: 'server', environment: 'production', protection: 'full' }] },
      } } }, caller.signal)
      expect(configured).toMatchObject({ ok: true, value: { snapshot: { revision: previous.revision + 1 } } })
      expect(changed).toHaveBeenLastCalledWith(expect.objectContaining({ code: 'TARGET_SETTINGS_CHANGED' }))
      await expect(scaffold.ctx.fs.watch(target, vi.fn(), caller.signal)).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
      await expect(scaffold.ctx.fs.readText(target)).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
      await expect(scaffold.ctx.fs.listDir(directory)).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
    } finally { await close() }
  } finally {
    caller.abort()
    await scaffold.close()
  }
})

it('keeps the independent proxy in Security settings without mounting the owner rule editor', async () => {
  const scaffold = await launchWebScaffold({ extraOverlayPath: [picker] })
  try {
    expect(scaffold.ctx.get('targetProtectionSettings')).toBeUndefined()
    expect(scaffold.ctx.get('securityProxy')).toBeDefined()
    const browser = await chromium.launch()
    try {
      const page = await newEnglishPage(browser)
      await page.goto(scaffold.authenticatedUrl)
      await openSettings(page, 'en')
      const settings = page.getByRole('dialog', { name: 'Settings' })
      await settings.getByRole('button', { name: 'Modes', exact: true }).click()
      const panel = settings.getByRole('tabpanel', { name: 'Security', exact: true })
      await expect.poll(() => settings.locator('[data-agent-preset-id]').count()).toBe(4)
      const proxy = panel.getByRole('region', { name: 'Security proxy', exact: true })
      await proxy.scrollIntoViewIfNeeded()
      await saveFailureShot(page, 'screenshots/security-settings-proxy')
      expect(await panel.getByText(/target protection|admission audit/iu).count()).toBe(0)
    } finally { await browser.close() }
  } finally { await scaffold.close() }
})

it('keeps the authorization challenge and draft across optional provider changes', async () => {
  // Pin only country-data age. The reading interval uses a real monotonic clock.
  const realNow = Date.now
  const start = realNow(), validAt = Date.parse(BUNDLED_COUNTRY_SOURCE.buildTime) + 86_400_000
  const clock = vi.spyOn(Date, 'now').mockImplementation(() => validAt + realNow() - start)
  try {
    const scaffold = await launchWebScaffold({ firstUse: true, preservePresetRegistryConfig: true,
      extraOverlayPath: [patch, picker], extraInstallAnchors: [cliManifest] })
    try {
      const setMainland = async (mainlandEnabled: boolean): Promise<void> => {
        const snapshot = await scaffold.ctx.targetProtection.snapshot()
        await scaffold.ctx.targetProtection.configure({ ...snapshot.preferences, mainlandEnabled }, snapshot.revision)
      }
      await setMainland(true)
      expect(scaffold.ctx.securityProtection.read().state).toBe('enabled')
      expect(scaffold.ctx.agentPresets.securityEntryState()).toEqual({ required: true, preset: 'security', acknowledged: false })
      const browser = await chromium.launch()
      try {
        const page = await newEnglishPage(browser)
        await page.goto(scaffold.authenticatedUrl)
        // First-use workspace preparation replaces the temporary sessionless hero.
        await page.locator('[data-conversation-session]').waitFor()
        const modePicker = page.getByRole('button', { name: 'Default', exact: true })
          .and(page.getByTitle('Choose the agent preset for your new task'))
        await modePicker.click()
        const modes = page.getByRole('menu')
        await modes.waitFor({ timeout: 5_000 })
        expect(await modes.getByRole('menuitem').allTextContents()).toContainEqual(expect.stringMatching(/Security/u))
        await modes.getByRole('menuitem', { name: /^Security/u }).click()
        const dialog = page.getByRole('dialog', { name: 'Before entering Security mode' })
        const acknowledgement = dialog.getByRole('textbox', { name: 'Acknowledgement' })
        await acknowledgement.waitFor()
        expect(await dialog.getByText(/protection/iu).count()).toBe(0)
        const statement = await acknowledgement.getAttribute('placeholder')
        expect(statement).toBe('I am authorized to perform these actions and will stay within the agreed scope')
        await acknowledgement.fill('I am authorized')
        await saveFailureShot(page, 'screenshots/security-entry-progress')
        await scaffold.ctx.settings.update('ui-theme', { preference: 'dark' })
        await page.setViewportSize({ width: 390, height: 760 })
        await expect.poll(() => page.evaluate(() => document.body.hasAttribute('data-ds-dark-theme'))).toBe(true)
        await setMainland(false)
        expect(scaffold.ctx.securityProtection.read().state).toBe('disabled')
        await setMainland(true)
        const confirm = dialog.getByRole('button', { name: 'Confirm and enter', exact: true })
        await confirm.waitFor({ timeout: 20_000 })
        expect(await acknowledgement.inputValue()).toBe('I am authorized')
        expect(await confirm.isDisabled()).toBe(true)
        expect(scaffold.ctx.agentPresets.securityEntryState().acknowledged).toBe(false)
        if (statement === null) throw new Error('Missing authorization statement')
        await acknowledgement.fill(statement)
        await expect.poll(() => confirm.isEnabled()).toBe(true)
        expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
        await saveFailureShot(page, 'screenshots/security-entry-ready')
        await confirm.click()
        await dialog.waitFor({ state: 'hidden' })
        expect(scaffold.ctx.agentPresets.securityEntryState().acknowledged).toBe(true)
        await page.getByRole('button', { name: 'Security', exact: true }).waitFor()
      } finally { await browser.close() }
    } finally { await scaffold.close() }
  } finally { clock.mockRestore() }
})
