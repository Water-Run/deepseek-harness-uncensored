/** Owner editing and actual persistence through the Web settings surface. @module */
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright'
import { expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createWebConnectionRpc } from '@deepseek-ai/dsh-client-connection/src/client/rpc.ts'
import type { TargetRuleId } from '@deepseek-ai/dsh-target-protection/types'
import type {} from '@deepseek-ai/dsh-target-protection/settings'
import { BUNDLED_COUNTRY_SOURCE } from '../../../packages/guard/target-protection/src/country-source.ts'
import { launchWebScaffold } from './scaffold.ts'
import { newEnglishPage, openSettings } from './support.ts'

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

it('shows configured database counts and unready SSH in expanded narrow coverage', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dshu-database-settings-'))
  try {
    const bindings = join(root, 'bindings.yml')
    const database = { name: 'fixture', hostname: 'database.invalid', database: 'fixture', username: 'fixture', passwordRef: 'FIXTURE_PASSWORD' }
    await writeFile(bindings, JSON.stringify([{ insert: [
      { id: 'sqlite-status', name: '@deepseek-ai/dsh-target-protection/sqlite', config: {
        databases: [{ name: 'fixture', path: join(root, 'fixture.sqlite') }],
      } },
      { id: 'postgres-status', name: '@deepseek-ai/dsh-target-protection/postgres', config: { databases: [database] } },
      { id: 'mysql-status', name: '@deepseek-ai/dsh-target-protection/mysql', config: { databases: [{ ...database, accountHost: '%' }] } },
    ] }]))
    const scaffold = await launchWebScaffold({ extraOverlayPath: [patch, bindings, picker], extraInstallAnchors: [cliManifest] })
    try {
      const browser = await chromium.launch()
      try {
        const page = await newEnglishPage(browser)
        await page.goto(scaffold.authenticatedUrl)
        await openSettings(page, 'en')
        const settings = page.getByRole('dialog', { name: 'Settings' })
        await settings.getByRole('button', { name: 'Modes', exact: true }).click()
        await settings.getByRole('tabpanel', { name: 'Security', exact: true }).waitFor()
        const target = settings.getByRole('region', { name: 'Target protection', exact: true })
        const gateway = createWebConnectionRpc((path, init) => scaffold.hostFetch(String(path), init))
        const query = await gateway.call('/api', 'targetProtectionSettings/get', { args: {} }, AbortSignal.timeout(8000))
        expect(query.ok).toBe(true)
        expect(JSON.stringify(query)).not.toContain(database.hostname)
        await expect.poll(() => target.textContent()).toContain('SSH and databases')
        await target.getByText('SSH and databases', { exact: true }).click()
        await target.getByText('Configured bindings · 1', { exact: true }).first().waitFor()
        expect(await target.getByText('Configured bindings · 1', { exact: true }).count()).toBe(3)
        await target.getByText('Not ready', { exact: true }).waitFor()
        await page.setViewportSize({ width: 390, height: 844 })
        expect(await target.textContent()).not.toContain(database.hostname)
        await target.getByRole('button', { name: 'Show targets from existing connections' }).click()
        await target.getByText('database.invalid · 5432 · fixture', { exact: true }).waitFor()
        expect(await target.textContent()).not.toContain(database.passwordRef)
        expect(await target.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
        const postgres = target.getByText('database.invalid · 5432 · fixture', { exact: true }).locator('../..')
        await postgres.getByRole('button', { name: 'Create rule' }).click()
        const editor = page.getByRole('dialog', { name: 'Add rule' })
        expect(await editor.getByLabel('Address or pattern').inputValue()).toBe(database.hostname)
        expect(await editor.getByLabel('Port (optional)').inputValue()).toBe('5432')
        expect(await editor.getByLabel('Database name (optional)').inputValue()).toBe(database.database)
        await editor.getByRole('button', { name: 'Apply to draft' }).click()
        expect((await scaffold.ctx.targetProtection.snapshot()).revision).toBe(1)
        await target.getByRole('button', { name: 'Save rules' }).click()
        await target.getByText('Rules saved').waitFor()
        expect((await scaffold.ctx.targetProtection.snapshot()).preferences.rules).toMatchObject([{
          match: 'host', address: database.hostname, port: 5432, database: database.database, protection: 'full', kind: 'database',
        }])
      } finally { await browser.close() }
    } finally { await scaffold.close() }
  } finally { await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) }
})

it.skipIf(process.platform !== 'win32').each(['gateway', 'disabled'] as const)(
  'reports the mounted native %s executor in narrow Security settings', async (network) => {
    const root = await mkdtemp(join(tmpdir(), 'dshu-native-settings-'))
    try {
      const native = join(root, 'native.yml')
      await writeFile(native, `- id: target-protected-subprocess
  disabled: true
- insert:
    - id: native-settings-subprocess
      name: '@deepseek-ai/dsh-target-protection/subprocess-native'
      config:
        readonlyPaths: [${JSON.stringify(dirname(process.execPath))}]
        readwritePaths: []
        temporaryRoot: ${JSON.stringify(join(root, 'private'))}
        network: ${network}
`)
      const scaffold = await launchWebScaffold({ extraOverlayPath: [patch, native, picker], extraInstallAnchors: [cliManifest] })
      try {
        expect(scaffold.ctx.get('targetProtectedSubprocess')).toBe(network === 'gateway' ? 'native-gateway' : 'native-offline')
        const browser = await chromium.launch()
        try {
          const page = await newEnglishPage(browser)
          await page.goto(scaffold.authenticatedUrl)
          await openSettings(page, 'en')
          const settings = page.getByRole('dialog', { name: 'Settings' })
          await settings.getByRole('button', { name: 'Modes', exact: true }).click()
          await settings.getByRole('tabpanel', { name: 'Security', exact: true }).waitFor()
          const target = settings.getByRole('region', { name: 'Target protection', exact: true })
          await target.getByText(network === 'gateway' ? 'Native confinement · gateway' : 'Native confinement · network disabled', { exact: true }).waitFor()
          await page.setViewportSize({ width: 390, height: 844 })
          expect(await target.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
        } finally { await browser.close() }
      } finally { await scaffold.close() }
    } finally { await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) }
  },
)

it('saves a real production rule and fits the editor at the narrow settings width', async () => {
  const scaffold = await launchWebScaffold({ extraOverlayPath: [patch, picker], extraInstallAnchors: [cliManifest] })
  try {
    const browser = await chromium.launch()
    try {
      const page = await newEnglishPage(browser)
      await page.goto(scaffold.authenticatedUrl)
      await openSettings(page, 'en')
      const settings = page.getByRole('dialog', { name: 'Settings' })
      await settings.getByRole('button', { name: 'Modes', exact: true }).click()
      await settings.getByRole('tabpanel', { name: 'Security', exact: true }).waitFor()
      const target = settings.getByRole('region', { name: 'Target protection', exact: true })
      await target.getByText('Rule revision 1').waitFor()
      expect(await target.getByText('Mounted', { exact: true }).count()).toBe(3)
      await target.getByText('Guarded local files', { exact: true }).waitFor()
      await target.getByText('Admission checks', { exact: true }).waitFor()
      expect(await target.getByRole('button', { name: 'Check for update' }).isEnabled()).toBe(true)
      await page.setViewportSize({ width: 390, height: 844 })
      expect(await target.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      await target.getByRole('button', { name: 'Add rule' }).click()
      const editor = page.getByRole('dialog', { name: 'Add rule' })
      await editor.getByLabel('Rule name').fill('Production database')
      await editor.getByRole('button', { name: 'Resource' }).click()
      await page.getByRole('menuitem', { name: 'Database', exact: true }).click()
      await editor.getByLabel('Address or pattern').fill('db.example.test')
      await editor.getByLabel('Port (optional)').fill('5432')
      await editor.getByLabel('Database name (optional)').fill('production')
      await editor.getByRole('button', { name: 'Apply to draft' }).click()
      expect((await scaffold.ctx.targetProtection.snapshot()).revision).toBe(1)
      await target.getByRole('button', { name: 'Save rules' }).click()
      await target.getByText('Rules saved').waitFor()
      const saved = await scaffold.ctx.targetProtection.snapshot()
      expect(saved.revision).toBe(2)
      expect(saved.preferences.rules).toMatchObject([{
        name: 'Production database', kind: 'database', environment: 'production', protection: 'full',
        match: 'host', address: 'db.example.test', port: 5432, database: 'production',
      }])
      await target.getByRole('button', { name: 'Edit rule', exact: true }).click()
      const edit = page.getByRole('dialog', { name: 'Edit rule' })
      await edit.getByLabel('Rule name').fill('Unsubmitted database edit')
      await scaffold.ctx.targetProtection.configure({ ...saved.preferences, mainlandEnabled: true }, saved.revision)
      await expect.poll(() => page.getByText('Rule revision 3', { exact: true }).count()).toBe(1)
      expect(await edit.getByLabel('Rule name').inputValue()).toBe('Unsubmitted database edit')
      await edit.getByRole('button', { name: 'Apply to draft' }).click()
      await target.getByText('Unsubmitted database edit').waitFor()
      await target.getByText(/The rule revision changed/u).waitFor()
      expect(await target.getByRole('button', { name: 'Save rules' }).isEnabled()).toBe(false)
      await target.getByRole('button', { name: 'Discard edits' }).click()
      const initiator = await scaffold.ctx.agents.create({ sessionId: SessionId('target-audit-web-fixture') })
      await scaffold.ctx.agents.withInitiator(initiator.agent, () =>
        scaffold.ctx.targetProtection.checkConnection('db.example.test', 5432, undefined, 'endpoint', 'mutate',
          new AbortController().signal, 'production'))
      const audit = settings.getByRole('region', { name: 'Admission audit', exact: true })
      await audit.getByRole('button', { name: 'View audit records' }).click()
      await audit.getByText('Fully protected target').first().waitFor()
      expect(await audit.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      expect(await audit.textContent()).not.toContain('db.example.test')
      const refusal = audit.getByRole('listitem').filter({ hasText: 'Fully protected target' }).first()
      await refusal.getByRole('button', { name: 'Decision details' }).click()
      const recorded = scaffold.ctx.targetProtection.auditHistory().entries.find(entry => entry.code === 'TARGET_FULLY_PROTECTED')
      if (recorded?.target == null || recorded.fingerprint == null) throw new Error('Missing persisted production refusal')
      await audit.getByText(recorded.target, { exact: true }).waitFor()
      await audit.getByText(initiator.agent.id, { exact: true }).waitFor()
      const auditWriter = new DatabaseSync(join(scaffold.harnessHome, 'storages', 'target-audit.sqlite'))
      try {
        auditWriter.exec('BEGIN IMMEDIATE')
        await expect(scaffold.ctx.targetProtection.checkLocalFile(join(scaffold.workspaceCwd, 'audit-refresh-fixture'),
          'metadata', new AbortController().signal)).rejects.toMatchObject({ code: 'unavailable' })
      } finally { auditWriter.close() }
      await audit.getByText('Recording unavailable', { exact: true }).waitFor()
      await audit.getByText(recorded.target, { exact: true }).waitFor()
      expect(await audit.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
    } finally { await browser.close() }
  } finally { await scaffold.close() }
})

it('switches the guarded rows of the default product on and off from the Security settings', async () => {
  const scaffold = await launchWebScaffold({ extraOverlayPath: [picker], extraInstallAnchors: [cliManifest] })
  try {
    const patchPath = join(scaffold.harnessHome, 'profiles', 'scaffold', 'cordis.patch.yml')
    const before = await readFile(patchPath, 'utf8')
    // The guarded rows in composition order; REA is inserted switched off.
    const GUARDED = ['target-protection', 'target-protection-country', 'target-protected-http', 'target-protected-security-proxy',
      'target-protected-fs', 'target-protected-subprocess', 'target-protected-ptc', 'target-protected-rea', 'target-protected-cordis',
      'target-protected-plugin-manager']
    const ORDINARY = ['web-fetch-http', 'security-proxy', 'subprocess']
    const mounted = (): string[] => scaffold.ctx.configEditor.entries()
      .filter(entry => !entry.disabled).map(entry => entry.options.id).filter(id => GUARDED.includes(id))
    const enabledRows = (): boolean[] => scaffold.ctx.configEditor.entries()
      .filter(entry => ORDINARY.includes(entry.options.id)).map(entry => !entry.disabled)
    expect(mounted()).toEqual([])
    expect(enabledRows()).toEqual([true, true, true])
    expect(scaffold.ctx.get('targetProtection') === undefined).toBe(true)
    const ordinaryProxy = scaffold.ctx.get('securityProxy')
    const browser = await chromium.launch()
    try {
      const page = await newEnglishPage(browser)
      await page.goto(scaffold.authenticatedUrl)
      await openSettings(page, 'en')
      const settings = page.getByRole('dialog', { name: 'Settings' })
      await settings.getByRole('button', { name: 'Modes', exact: true }).click()
      await settings.getByRole('tabpanel', { name: 'Security', exact: true }).waitFor()
      const target = settings.getByRole('region', { name: 'Target protection', exact: true })
      const proxy = settings.getByRole('region', { name: 'Security proxy', exact: true })
      const turnOn = target.getByRole('button', { name: 'Turn on target protection', exact: true })
      await proxy.waitFor()
      expect(await turnOn.isEnabled()).toBe(true)
      expect(await target.textContent()).not.toContain('is not part of this profile')
      await turnOn.click()
      await target.getByText('Turning it on ends running commands and terminals in every conversation on this Host.', { exact: true }).waitFor()
      expect(scaffold.ctx.get('targetProtection') === undefined).toBe(true)
      await target.getByRole('button', { name: 'Turn on', exact: true }).click()
      await target.getByText('Rule revision 1', { exact: true }).waitFor()
      expect(scaffold.ctx.get('targetProtection') !== undefined).toBe(true)
      expect(scaffold.ctx.get('targetProtectedHttp')).toBe(true)
      expect(scaffold.ctx.get('targetProtectedProxy')).toBe(true)
      expect((await scaffold.ctx.targetProtection.snapshot()).preferences).toEqual({ mainlandEnabled: false, rules: [] })
      // The guarded proxy serves the same Remote namespace, so the proxy settings stay and change hands.
      const guardedProxy = scaffold.ctx.get('securityProxy')
      expect(guardedProxy !== ordinaryProxy).toBe(true)
      await proxy.waitFor()
      expect(await target.getByText('Mounted', { exact: true }).count()).toBe(3)
      const enabled = await readFile(patchPath, 'utf8')
      expect(enabled).not.toBe(before)
      expect(mounted()).toEqual(GUARDED.filter(id => id !== 'target-protected-rea'))
      expect(enabledRows()).toEqual([false, false, false])
      for (const id of GUARDED) expect(enabled).toContain(`id: ${id}\n`)
      const rule = { id: brandString<TargetRuleId>(randomUUID()), name: 'Saved host', enabled: true,
        kind: 'server', environment: 'production', protection: 'full', match: 'host', address: 'protected.example.test' } as const
      await scaffold.ctx.targetProtection.configure({ mainlandEnabled: false, rules: [rule] }, 1)
      await target.getByText('Rule revision 2', { exact: true }).waitFor()
      await target.getByRole('button', { name: 'Turn off target protection', exact: true }).click()
      await target.getByText('Turning it off stops enforcement and restores the usual tools. Saved rules and audit records are kept.', { exact: true }).waitFor()
      await target.getByRole('button', { name: 'Turn off', exact: true }).click()
      await expect.poll(() => scaffold.ctx.get('targetProtection') === undefined).toBe(true)
      expect(scaffold.ctx.get('securityProxy') !== guardedProxy).toBe(true)
      await proxy.waitFor()
      await turnOn.waitFor()
      expect(mounted()).toEqual([])
      expect(enabledRows()).toEqual([true, true, true])
      expect(await readFile(patchPath, 'utf8')).toBe(before)
      await page.setViewportSize({ width: 390, height: 844 })
      expect(await target.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
      await turnOn.click()
      await target.getByRole('button', { name: 'Turn on', exact: true }).click()
      await target.getByText('Rule revision 2', { exact: true }).waitFor()
      await target.getByText('Saved host', { exact: true }).waitFor()
      expect(await scaffold.ctx.targetProtection.checkConnection(rule.address, 443, undefined, 'endpoint', 'mutate',
        new AbortController().signal)).toMatchObject({ allowed: false, code: 'TARGET_FULLY_PROTECTED' })
      expect(scaffold.ctx.targetProtection.auditHistory().entries.some(entry => entry.code === 'TARGET_FULLY_PROTECTED')).toBe(true)
    } finally { await browser.close() }
  } finally { await scaffold.close() }
})

it('reissues the real first-entry challenge as the optional protection changes', async () => {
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
      expect(scaffold.ctx.agentPresets.securityEntryState()).toMatchObject({ required: true, protection: { state: 'enabled' } })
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
        await dialog.getByText('Enabled and available', { exact: true }).waitFor()
        await dialog.getByRole('button', { name: /^Read and confirm/u }).waitFor()
        expect(await acknowledgement.count()).toBe(0)

        await setMainland(false)
        await dialog.getByText('Off', { exact: true }).waitFor()
        await acknowledgement.waitFor()
        expect(await acknowledgement.getAttribute('placeholder')).toBeTruthy()
        expect(scaffold.ctx.agentPresets.securityEntryState().acknowledged).toBe(false)

        await setMainland(true)
        await dialog.getByText('Enabled and available', { exact: true }).waitFor()
        await acknowledgement.waitFor({ state: 'detached' })
        await dialog.getByRole('button', { name: 'Confirm and enter Security mode' }).click()
        await dialog.waitFor({ state: 'hidden' })
        expect(scaffold.ctx.agentPresets.securityEntryState().acknowledged).toBe(true)
        await page.getByRole('button', { name: 'Security', exact: true }).waitFor()
      } finally { await browser.close() }
    } finally { await scaffold.close() }
  } finally { clock.mockRestore() }
})
