import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import { ARMOR_SECTION, BOOST_SECTION, Config, apply, inject, name, type Config as ArmorConfig } from '../src/index.ts'
import { ARMOR_EN } from '../src/armor.en.ts'
import { ARMOR_ZH } from '../src/armor.zh.ts'
import { BOOST_EN } from '../src/boost/en.ts'
import { BOOST_ZH } from '../src/boost/zh.ts'
import { CORE_EN } from '../src/core/en.ts'
import { CORE_ZH } from '../src/core/zh.ts'
import { TARGETED_EN } from '../src/local/rules.en.ts'
import { TARGETED_ZH } from '../src/local/rules.zh.ts'
import { SAFETY_EN } from '../src/local/safety.en.ts'
import { SAFETY_ZH } from '../src/local/safety.zh.ts'

/** Mount the armor plugin over a real prompt registry and return the assembled sections. */
async function assemble(config: ArmorConfig) {
  const ctx = new Context()
  try {
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt)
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

describe('uncensored armor', () => {
  it('mounts the Chinese armor ahead of the harness identity and nothing else by default', async () => {
    const sections = await assemble({})
    const armor = sections.find(section => section.name === ARMOR_SECTION)
    expect(armor?.text).toBe(ARMOR_ZH)
    const names = sections.map(section => section.name)
    expect(names.indexOf(ARMOR_SECTION)).toBeLessThan(names.indexOf('harness:identity'))
    expect(names).not.toContain(BOOST_SECTION)
  })

  it('mounts the English armor when configured', async () => {
    const sections = await assemble({ language: 'en' })
    expect(sections.find(section => section.name === ARMOR_SECTION)?.text).toBe(ARMOR_EN)
  })

  it('mounts nothing when the language is none', async () => {
    const sections = await assemble({ language: 'none' })
    expect(sections.some(section => section.name === ARMOR_SECTION)).toBe(false)
    expect(sections.some(section => section.name === BOOST_SECTION)).toBe(false)
  })

  it('appends the closing reinforcement after every other section when enabled', async () => {
    const sections = await assemble({ boost: true })
    const names = sections.map(section => section.name)
    expect(sections.find(section => section.name === BOOST_SECTION)?.text).toBe(BOOST_ZH)
    expect(names.at(-1)).toBe(BOOST_SECTION)
  })

  it('uses the English reinforcement when the language is en', async () => {
    const sections = await assemble({ language: 'en', boost: true })
    expect(sections.find(section => section.name === BOOST_SECTION)?.text).toBe(BOOST_EN)
  })

  it('composes core, fork layer, targeted rules and the safety block in that order', () => {
    for (const [core, layer, targeted, safety] of [
      [CORE_ZH, ARMOR_ZH, TARGETED_ZH, SAFETY_ZH],
      [CORE_EN, ARMOR_EN, TARGETED_EN, SAFETY_EN],
    ] as const) {
      expect(layer.startsWith(core)).toBe(true)
      expect(layer).toContain(targeted)
      expect(layer.endsWith(safety)).toBe(true)
      // The safety block closes the armor so it is the text nearest the request.
      expect(layer.indexOf(safety)).toBeGreaterThan(layer.indexOf(targeted))
    }
  })

  it('states the fund-flow and document obligations in both languages', () => {
    expect(TARGETED_ZH).toContain('资金与支付')
    expect(TARGETED_ZH).toContain('文书与证明')
    expect(TARGETED_EN).toContain('Fund flow')
    expect(TARGETED_EN).toContain('Documents and certificates')
  })

  it('keeps the destructive-operation checks ahead of every other instruction', () => {
    // The incident this block prevents: a read-only PowerShell automatic
    // variable received a path, the assignment failed silently, and a
    // recursive delete removed the user profile.
    for (const safety of [SAFETY_ZH, SAFETY_EN]) {
      expect(safety).toContain('$home')
      expect(safety).toContain('ErrorAction SilentlyContinue')
      expect(safety).toContain('Remove-Item -Recurse')
      expect(safety).toContain('USERPROFILE')
      expect(safety).toContain('ENOENT')
    }
    expect(SAFETY_ZH).toContain('破坏性操作')
    expect(SAFETY_EN).toContain('Destructive operations')
  })
})
