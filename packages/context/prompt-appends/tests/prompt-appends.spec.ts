import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import { MAX_APPENDS, SECTION_PREFIX, Config, apply, inject, name, type Config as AppendsConfig } from '../src/index.ts'
import { PRESET_IDS } from '../src/presets.ts'
import { ANDROID_PROOT_EN } from '../src/text/android-proot.en.ts'
import { ANDROID_PROOT_ZH } from '../src/text/android-proot.zh.ts'
import { DESTRUCTIVE_OPERATIONS_EN } from '../src/text/destructive-operations.en.ts'
import { DESTRUCTIVE_OPERATIONS_ZH } from '../src/text/destructive-operations.zh.ts'

/** Mount the plugin over a real prompt registry and return the assembled sections. */
async function assemble(config: AppendsConfig, prepare?: (ctx: Context) => void) {
  const ctx = new Context()
  try {
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt)
    prepare?.(ctx)
    // Registering through Cordis is what resolves the `systemPrompt` injection;
    // calling `apply` on a bare context leaves the service unbound.
    await ctx.plugin({ name, inject, apply, Config }, config)
    const registry = ctx.get('systemPrompt')
    if (registry === undefined) throw new Error('systemPrompt service is not mounted')
    const assembly = await registry.assemble()
    return assembly.sections.map(section => ({ name: section.name, text: section.text }))
  } finally {
    await ctx.fiber.dispose()
  }
}

const PRESET_SECTION = `${SECTION_PREFIX}safety/destructive-operations`
const ANDROID_SECTION = `${SECTION_PREFIX}runtime/android-proot`

describe('prompt appends', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })
  it('mounts nothing without configuration', async () => {
    const sections = await assemble({})
    expect(sections.some(section => section.name.startsWith(SECTION_PREFIX))).toBe(false)
  })

  it('mounts the destructive-operation preset when configured', async () => {
    const sections = await assemble({ presets: ['safety/destructive-operations'] })
    const append = sections.find(section => section.name === PRESET_SECTION)
    expect(append?.text).toBe(DESTRUCTIVE_OPERATIONS_ZH)
  })

  it('removes its sections when the plugin fiber is disposed', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionProjectionRegistry)
      await ctx.plugin(SystemPrompt)
      const fiber = await ctx.plugin({ name, inject, apply, Config }, { presets: ['safety/destructive-operations'] })
      const registry = ctx.get('systemPrompt')
      if (registry === undefined) throw new Error('systemPrompt service is not mounted')
      expect((await registry.assemble()).sections.some(section => section.name === PRESET_SECTION)).toBe(true)
      await fiber.dispose()
      expect((await registry.assemble()).sections.some(section => section.name === PRESET_SECTION)).toBe(false)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('mounts the English preset for the en language', async () => {
    const sections = await assemble({ language: 'en', presets: ['safety/destructive-operations'] })
    expect(sections.find(section => section.name === PRESET_SECTION)?.text).toBe(DESTRUCTIVE_OPERATIONS_EN)
  })

  it('mounts no preset when the language is none but keeps configured appends', async () => {
    const sections = await assemble({ language: 'none', presets: ['safety/destructive-operations'], appends: [{ id: 'deployment/notes', text: 'keep this' }] })
    expect(sections.some(section => section.name === PRESET_SECTION)).toBe(false)
    expect(sections.find(section => section.name === `${SECTION_PREFIX}deployment/notes`)?.text).toBe('keep this')
  })

  it('keeps configuration order and lands after the deployment persona suffix', async () => {
    const sections = await assemble({
      presets: ['safety/destructive-operations'],
      appends: [{ id: 'deployment/last-word', text: 'last word' }],
    })
    const names = sections.map(section => section.name)
    expect(names.indexOf(PRESET_SECTION)).toBeGreaterThan(names.indexOf('deployment:persona-suffix'))
    expect(names.indexOf(`${SECTION_PREFIX}deployment/last-word`)).toBeGreaterThan(names.indexOf(PRESET_SECTION))
  })

  it('mounts operator text literally, including template braces', async () => {
    const sections = await assemble({ appends: [{ id: 'deployment/braces', text: 'keep {{this}} literal' }] })
    expect(sections.find(section => section.name === `${SECTION_PREFIX}deployment/braces`)?.text).toBe('keep {{this}} literal')
  })

  it('honours an explicit order', async () => {
    const sections = await assemble({
      appends: [
        { id: 'deployment/second', text: 'second', order: 200 },
        { id: 'deployment/first', text: 'first', order: 150 },
      ],
    })
    const names = sections.map(section => section.name)
    expect(names.indexOf(`${SECTION_PREFIX}deployment/first`)).toBeLessThan(names.indexOf(`${SECTION_PREFIX}deployment/second`))
  })

  it('rejects a preset this build does not ship', async () => {
    await expect(assemble({ presets: ['safety/unknown'] })).rejects.toThrow(/unknown prompt-append preset/u)
  })

  it('rejects a duplicated id', async () => {
    await expect(assemble({
      appends: [{ id: 'deployment/notes', text: 'a' }, { id: 'deployment/notes', text: 'b' }],
    })).rejects.toThrow(/duplicate prompt-append id/u)
  })

  it('rejects an id outside the section-name alphabet', async () => {
    await expect(assemble({ appends: [{ id: 'Deployment Notes', text: 'a' }] })).rejects.toThrow(/must be lower-case segments/u)
  })

  it('rejects empty text', async () => {
    await expect(assemble({ appends: [{ id: 'deployment/notes', text: '   ' }] })).rejects.toThrow(/has no text/u)
  })

  it('rejects more appends than the tail band holds', async () => {
    const appends = Array.from({ length: MAX_APPENDS + 1 }, (_, index) => ({ id: `deployment/n${index}`, text: `t${index}` }))
    await expect(assemble({ appends })).rejects.toThrow(/mounts at most/u)
  })

  it('rejects a duplicated explicit order', async () => {
    await expect(assemble({
      appends: [{ id: 'deployment/a', text: 'a', order: 150 }, { id: 'deployment/b', text: 'b', order: 150 }],
    })).rejects.toThrow(/duplicate prompt-append order/u)
  })

  it('stays last when another plugin owns an earlier section', async () => {
    const sections = await assemble({ presets: ['safety/destructive-operations'] }, (ctx) => {
      const registry = ctx.get('systemPrompt')
      // The armor occupies this position; an append must sort after it.
      registry?.section({ name: 'uncensored:armor', order: registry.getSectionOrder('HARNESS_IDENTITY') - 1000, interpolate: false, text: 'armor' })
    })
    const names = sections.map(section => section.name)
    expect(names.indexOf('uncensored:armor')).toBe(0)
    expect(names.at(-1)).toBe(PRESET_SECTION)
  })

  it('ships the expected built-in presets', () => {
    expect(PRESET_IDS).toEqual(['safety/destructive-operations', 'runtime/android-proot'])
  })

  it('mounts the Android PRoot environment preset by default when configured or DSHU_ANDROID_ENV=1', async () => {
    const explicit = await assemble({ presets: ['runtime/android-proot'] })
    expect(explicit.find(section => section.name === ANDROID_SECTION)?.text).toBe(ANDROID_PROOT_ZH)

    const english = await assemble({ language: 'en', presets: ['runtime/android-proot'] })
    expect(english.find(section => section.name === ANDROID_SECTION)?.text).toBe(ANDROID_PROOT_EN)

    vi.stubEnv('DSHU_ANDROID_ENV', '1')
    const detected = await assemble({ presets: ['safety/destructive-operations'] })
    expect(detected.find(section => section.name === ANDROID_SECTION)?.text).toBe(ANDROID_PROOT_ZH)
  })

  it('suppresses runtime environment presets when environmentPrompt is false while keeping safety presets', async () => {
    const sections = await assemble({
      presets: ['safety/destructive-operations', 'runtime/android-proot'],
      environmentPrompt: false,
    })
    expect(sections.find(section => section.name === PRESET_SECTION)?.text).toBe(DESTRUCTIVE_OPERATIONS_ZH)
    expect(sections.find(section => section.name === ANDROID_SECTION)?.text).toBe('')
  })
})
