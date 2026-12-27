/** Dedicated questions and goals leave the main message and its attachments untouched. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from 'playwright'
import { expect, it } from 'vitest'
import type {} from '@deepseek-ai/dsh-goal'
import { MockAdapter, textResponse } from '../../../packages/core/agent-loop/tests/mock-adapter.ts'
import { assertFixtureInventory, captureStableAria, compareOrRefreshGolden, launchWebScaffold, watchConsole, webSnapshotMode } from './scaffold.ts'
import { newEnglishPage, saveFailureShot } from './support.ts'

class QuestionAdapter extends MockAdapter {
  override listModels(provider: string) {
    return Promise.resolve([{ provider, id: 'mock', name: 'Question fixture', contextWindow: 128000 }])
  }
}

it('asks separately, edits the goal with its original revision and preserves the main draft', async () => {
  const scaffold = await launchWebScaffold({ extraOverlayPath: [
    fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
    fileURLToPath(new URL('./goal-bar.overlay.yml', import.meta.url)),
  ] })
  try {
    const adapter = new QuestionAdapter([textResponse('Quick reply 273'), textResponse('Side reply 472')])
    scaffold.ctx.llm.registerAdapter(['question-fixture'], adapter)
    const api = scaffold.ctx.sessionController
    const { sessionId } = await api.create({ cwd: scaffold.workspaceCwd })
    const workspace = await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd)
    await workspace.setTitle('mobile-project')
    await workspace.attachSession(sessionId)
    await api.selectModel({ sessionId, provider: 'question-fixture', model: 'mock' })
    const agent = scaffold.ctx.agents.get(sessionId)!
    const browser = await chromium.launch()
    let failurePage: Page | undefined
    try {
      const page = await newEnglishPage(browser)
      failurePage = page
      const tripwire = watchConsole(page)
      await page.addInitScript((id) => {
        localStorage.setItem('dsh.sessions.current', JSON.stringify({ sessionId: id }))
        localStorage.setItem('dsh.uncensored.prediction', '0')
      }, sessionId)
      await page.setViewportSize({ width: 393, height: 770 })
      await page.goto(scaffold.authenticatedUrl)
      const input = page.locator('[data-composer-input][contenteditable="true"]').first()
      const actions = page.locator('[data-composer-shortcuts]')
      const quick = actions.getByRole('button', { name: 'Quick ask' })
      const side = actions.getByRole('button', { name: 'Side chat' })
      const goal = actions.getByRole('button', { name: 'Goal' })
      const dialog = page.getByRole('dialog')
      await input.waitFor()
      await quick.waitFor({ timeout: 15_000 })
      await expect.poll(() => actions.getByRole('button').count()).toBe(3)
      const labels = await captureStableAria(page, '[data-composer-shortcuts]', scaffold.workspaceCwd)
      await compareOrRefreshGolden(fileURLToPath(new URL('./expected/composer-questions/actions.expected.md',
        import.meta.url)), labels, webSnapshotMode())
      await assertFixtureInventory(fileURLToPath(new URL('./expected/composer-questions', import.meta.url)), ['actions.expected.md'])
      await scaffold.ctx.settings.update('ui-theme', { preference: 'light' })
      const phone = await browser.newPage({ locale: 'zh-CN', hasTouch: true, isMobile: true,
        viewport: { width: 393, height: 742 }, colorScheme: 'light' })
      try {
        await phone.addInitScript((id) => {
          localStorage.setItem('dsh.sessions.current', JSON.stringify({ sessionId: id }))
          localStorage.setItem('dsh.uncensored.prediction', '0')
        }, sessionId)
        await phone.goto(scaffold.authenticatedUrl)
        const tools = phone.locator('[data-composer-shortcuts]')
        await tools.getByRole('button', { name: '随问' }).waitFor({ timeout: 15_000 })
        expect(await tools.getByRole('button').allTextContents()).toEqual(['随问', '旁问', '目标'])
        for (const [name, width, height] of [
          ['随问', 393, 388], ['旁问', 393, 318], ['目标', 756, 196],
          ['随问', 610, 133], ['旁问', 610, 133], ['目标', 610, 133],
        ] as const) {
          await tools.getByRole('button', { name }).tap()
          const modal = phone.getByRole('dialog')
          const field = modal.getByRole('textbox').first()
          await expect.poll(() => field.evaluate(box => box === document.activeElement)).toBe(true)
          await phone.setViewportSize({ width, height })
          await field.fill('正在编辑中的内容')
          // The automatic focus marker yields the ring to explicit keyboard navigation.
          await field.press('End')
          expect(await field.evaluate((box) => {
            const style = getComputedStyle(box)
            return document.activeElement === box && style.outlineStyle !== 'none'
              && Number.parseFloat(style.outlineWidth) > 0 && style.outlineColor !== 'rgba(0, 0, 0, 0)'
          })).toBe(true)
          expect(await modal.evaluate(box => box.scrollWidth <= box.clientWidth)).toBe(true)
          const submit = modal.getByRole('button', { name: name === '目标' ? '保存目标' : '提问', exact: true })
          for (const control of [field, submit]) {
            await expect.poll(() => control.evaluate((element) => {
              const rect = element.getBoundingClientRect()
              return rect.top >= 0 && rect.bottom <= innerHeight && rect.width > 0 && rect.height > 0
                && element.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))
            })).toBe(true)
          }
          const directory = process.env['DSH_QUESTION_SCREENSHOTS']
          if (directory) await phone.screenshot({ path: `${directory}/${name}-${height}.png`, animations: 'disabled' })
          await modal.getByRole('button', { name: '取消' }).tap({ timeout: 5000 })
          await modal.waitFor({ state: 'hidden' })
          await phone.setViewportSize({ width: 393, height: 742 })
        }
      } catch (error) {
        await saveFailureShot(phone, 'composer-questions-zh')
        throw error
      } finally {
        await phone.close()
      }
      await scaffold.ctx.settings.update('ui-theme', { preference: 'dark' })
      for (const width of [320, 393, 820]) {
        await page.setViewportSize({ width, height: 770 })
        expect(await actions.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
      }
      await page.setViewportSize({ width: 393, height: 770 })
      await input.fill('private main draft 398')
      const image = await readFile(new URL('../../../snapshots/session/read-image/workspace/red.png', import.meta.url))
      await page.locator('[data-composer-card] input[type=file]').first().setInputFiles({
        name: 'main-only.png', mimeType: 'image/png', buffer: image,
      })
      const attachment = page.getByRole('img', { name: 'main-only.png' })
      await page.locator('button[aria-busy="false"]', { has: attachment }).waitFor()
      await quick.click()
      const question = dialog.getByRole('textbox', { name: 'Question' })
      const effort = dialog.getByRole('button', { name: 'Low', exact: true })
      await effort.click({ timeout: 10_000 })
      await page.getByRole('menuitem', { name: 'High', exact: true }).click()
      const changed = dialog.getByRole('button', { name: 'High', exact: true })
      await expect.poll(() => changed.isEnabled()).toBe(true)
      await question.fill('Quick draft 273')
      const directory = process.env['DSH_QUESTION_SCREENSHOTS']
      if (directory) await page.screenshot({ path: `${directory}/quick-dark.png`, animations: 'disabled' })
      await question.press('Enter')
      expect(await question.inputValue()).toBe('Quick draft 273\n')
      await question.press('Escape')
      await side.click()
      expect(await question.inputValue()).toBe('')
      const history = dialog.getByRole('switch', { name: 'Clear history when closing the side tab' })
      await history.click()
      await expect.poll(() => history.getAttribute('aria-checked')).toBe('true')
      await question.fill('Side draft 472')
      await question.press('Escape')
      expect(adapter.requests).toHaveLength(0)
      await goal.click()
      const objective = dialog.getByRole('textbox', { name: 'Goal objective' })
      const limit = dialog.getByRole('textbox', { name: 'Round limit' })
      const save = dialog.getByRole('button', { name: 'Save goal' })
      await objective.fill('First objective')
      await limit.fill('0')
      expect(await save.isDisabled()).toBe(true)
      await limit.fill('7')
      await save.click()
      await dialog.waitFor({ state: 'hidden' })
      const bar = page.locator('[data-goal-bar]')
      await bar.getByText('First objective').waitFor()
      expect(scaffold.ctx.goals.get(agent)).toMatchObject({ objective: 'First objective', maxGoalRounds: 7 })
      await goal.click()
      expect(await objective.inputValue()).toBe('First objective')
      await objective.fill('New objective')
      await objective.press('Control+Enter')
      await bar.getByText('New objective').waitFor()
      await goal.click()
      await objective.fill('Keep this edit')
      scaffold.ctx.goals.edit(agent, scaffold.ctx.goals.get(agent)!, { objective: 'Other client' })
      await expect.poll(() => save.isDisabled()).toBe(true)
      expect(await objective.inputValue()).toBe('Keep this edit')
      await objective.press('Escape')
      scaffold.ctx.goals.clear(agent, scaffold.ctx.goals.get(agent)!)
      await bar.waitFor({ state: 'hidden' })
      await quick.click()
      expect(await question.inputValue()).toBe('Quick draft 273\n')
      await changed.waitFor()
      await dialog.getByRole('button', { name: 'Ask', exact: true }).click()
      await page.locator('[data-aside="btw"]').getByText('Quick reply 273', { exact: true }).waitFor()
      await page.setViewportSize({ width: 1280, height: 900 })
      await side.click()
      expect(await question.inputValue()).toBe('Side draft 472')
      await expect.poll(() => history.getAttribute('aria-checked')).toBe('true')
      await history.click()
      await expect.poll(() => history.getAttribute('aria-checked')).toBe('false')
      await dialog.getByRole('button', { name: 'Ask', exact: true }).click()
      const panel = page.locator('[data-aside="side"]:visible')
      await panel.getByText('Side reply 472', { exact: true }).waitFor()
      expect(await panel.locator('[data-composer-shortcuts]').count()).toBe(0)
      await side.click()
      await dialog.getByRole('button', { name: 'Open side chat' }).click()
      await dialog.waitFor({ state: 'hidden' })
      await panel.getByText('Side reply 472', { exact: true }).waitFor()
      expect(await input.textContent()).toBe('private main draft 398')
      expect(await attachment.count()).toBe(1)
      expect(adapter.requests).toHaveLength(2)
      for (const [index, text] of ['Quick draft 273', 'Side draft 472'].entries()) {
        const messages = JSON.stringify(adapter.requests[index]?.messages)
        expect(messages).toContain(text)
        expect(messages).not.toContain('private main draft 398')
        expect(messages).not.toContain('main-only.png')
      }
      expect(tripwire.pageErrors).toEqual([])
    } catch (error) {
      if (failurePage !== undefined) await saveFailureShot(failurePage, 'composer-questions')
      throw error
    } finally {
      await browser.close()
    }
  } finally {
    await scaffold.close()
  }
})
