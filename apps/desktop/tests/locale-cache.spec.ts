import { UpdateLanguage } from '../src/update-languages.ts'
import { SHIPPED_LOCALE_IDS } from '../../../scripts/shipped-locales.ts'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { readDesktopLocaleCache, writeDesktopLocaleCache } from '../src/locale-cache.ts'
import { resolveDesktopLocale, resolveDesktopStartupLocale } from '../src/locale.ts'

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'desktop-locale-'))
  onTestFinished(() => { rmSync(directory, { recursive: true, force: true }) })
  return directory
}

it('uses the confirmed Chinese language for recovery before Host settings are available', () => {
  const directory = fixture()
  expect(readDesktopLocaleCache(directory)).toBeUndefined()
  writeDesktopLocaleCache(directory, 'zh-CN')
  const cached = readDesktopLocaleCache(directory)
  const locale = cached === undefined ? resolveDesktopStartupLocale(null, ['en-US']) : resolveDesktopLocale(cached)
  expect(locale.messages.fatalSummary).toBe('应用无法启动或已意外停止。')
  writeDesktopLocaleCache(directory, 'en')
  expect(readDesktopLocaleCache(directory)).toBe('en')
})

it('falls back when a prior installation cached a language DSHU does not ship', () => {
  const directory = fixture()
  writeDesktopLocaleCache(directory, 'en')
  writeFileSync(join(directory, 'desktop', 'locale-cache'), 'ja\n')
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
  onTestFinished(() => { warning.mockRestore() })
  const cached = readDesktopLocaleCache(directory)
  expect(cached).toBeUndefined()
  const locale = cached === undefined ? resolveDesktopStartupLocale(null, ['en-US']) : resolveDesktopLocale(cached)
  expect(locale.id).toBe('en')
})

it.each(SHIPPED_LOCALE_IDS)('restores the confirmed shipped language %s before Host settings are available', (id) => {
  const directory = fixture()
  const selected = resolveDesktopLocale(id)
  writeDesktopLocaleCache(directory, selected.id)
  const cached = readDesktopLocaleCache(directory)
  expect(cached).toBe(selected.id)
  expect(resolveDesktopLocale(cached!).messages.getDiagnosticReport).toBe(selected.messages.getDiagnosticReport)
})

it.each(['', 'it', '{invalid'])('falls back to system language for an invalid cache: %s', (value) => {
  const directory = fixture()
  writeDesktopLocaleCache(directory, 'en')
  writeFileSync(join(directory, 'desktop', 'locale-cache'), value)
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  onTestFinished(() => { warn.mockRestore() })
  expect(readDesktopLocaleCache(directory)).toBeUndefined()
  expect(warn).toHaveBeenCalled()
})

it('keeps read and write failures from blocking recovery', () => {
  const directory = fixture()
  writeFileSync(join(directory, 'desktop'), 'not a directory')
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  onTestFinished(() => { warn.mockRestore() })
  expect(() => { writeDesktopLocaleCache(directory, 'zh-CN') }).not.toThrow()
  expect(readDesktopLocaleCache(directory)).toBeUndefined()
  expect(warn).toHaveBeenCalled()
})

it('persists the optional update language separately from the Desktop language', () => {
  const profile = fixture()
  writeDesktopLocaleCache(profile, 'zh-CN')
  const selected = new UpdateLanguage(profile)
  expect(selected.value).toBe('')
  expect(selected.set('pt')).toBe(true)
  expect(new UpdateLanguage(profile).value).toBe('pt')
  expect(readDesktopLocaleCache(profile)).toBe('zh-CN')
  expect(selected.set('')).toBe(true)
  expect(new UpdateLanguage(profile).value).toBe('')
})
