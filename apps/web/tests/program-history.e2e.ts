/** A cold session renders recorded Computer Use source and image metadata through the Web client. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import { compareOrRefreshGolden, launchWebScaffold, seedSession, webSnapshotMode } from './scaffold.ts'
import { expandOwningTurnProcess, newEnglishPage } from './support.ts'

const fixture = fileURLToPath(new URL('../../../snapshots/sdk/cua-run-code/session.v4.jsonl', import.meta.url))
const expected = fileURLToPath(new URL('./expected/program-history/source-row.expected.md', import.meta.url))

it('opens the recorded program source and shows an image label beside its text output', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
  })
  try {
    await seedSession(scaffold, await readFile(fixture, 'utf8'), 'program-history')
    const browser = await chromium.launch()
    try {
      const page = await newEnglishPage(browser)
      await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
      await page.getByRole('treeitem').first().click()
      await page.getByRole('treeitem').nth(1).click()
      const program = page.locator('[data-program-call="cua_run_code"]').first()
      await expandOwningTurnProcess(page, program)
      await program.locator('[aria-expanded="false"]').first().click()
      const source = program.locator('[data-variant="code"]')
      await source.getByText('Source code', { exact: true }).click()
      await expect.poll(() => source.textContent()).toContain('win.getAccessibilityTree')
      const output = await source.textContent()
      expect(output).toContain('fixture-app')
      expect(output).toContain('sha256:999f1d1527ee7e79266f16add5430fff76b1225d742464a5b1ff1f02971bb8ee (1x1px, 90 bytes)')
      await compareOrRefreshGolden(expected, await source.ariaSnapshot(), webSnapshotMode())
    } finally {
      await browser.close()
    }
  } finally {
    await scaffold.close()
  }
}, 120_000)
