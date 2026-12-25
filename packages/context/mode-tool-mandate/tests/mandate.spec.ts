import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { createVolatile, updateVolatile } from '@deepseek-ai/cosmokit'
import { publishMemorySession } from '@deepseek-ai/dsh-agent-loop-testkit'
import { SessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import { Config, apply, inject, name, type Config as MandateConfig } from '../src/index.ts'
import {
  MANDATE_FIELDS,
  MANDATES,
  MANDATE_ORDER_OFFSET,
  MANDATE_ORDER_STEP,
  PAYLOADS_MANDATE,
  PAYLOADS_SECTION,
  REA_MANDATE,
  REA_SECTION,
  SEEP_MANDATE,
  SEEP_SECTION,
  mandateText,
  presetIdOf,
  type MandateAssemblyContext,
} from '../src/mandates.ts'

/** One assembled section reduced to what a prompt comparison needs. */
interface Section {
  readonly name: string
  readonly text: string
}

/**
 * Assemble one session's prompt with the plugin mounted, or without it when no
 * configuration is supplied.
 * @param config - plugin configuration; `undefined` mounts no plugin at all.
 * @param preset - preset id recorded on the session header.
 * @returns the assembled sections that carry text, in assembly order.
 */
async function sectionsOf(config: MandateConfig | undefined, preset: string): Promise<Section[]> {
  const ctx = new Context()
  try {
    await ctx.plugin(SessionStore)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt)
    if (config !== undefined) await ctx.plugin({ name, inject, apply, Config }, config)
    const registry = ctx.get('systemPrompt')
    if (registry === undefined) throw new Error('systemPrompt service is not mounted')
    const session = publishMemorySession(ctx, SessionId(`s-${preset}`), { meta: { agentPreset: preset } })
    const assembly = await registry.assemble({ session })
    return assembly.sections
      .map(section => ({ name: section.name, text: section.text }))
      .filter(section => section.text.length > 0)
  } finally {
    await ctx.fiber.dispose()
  }
}

/** One assembly context whose preset comes from the session header. */
function headerContext(preset?: string): MandateAssemblyContext {
  return preset === undefined ? {} : { session: { header: { agentPreset: preset } } }
}

describe('mode tool mandates', () => {
  it('leaves the assembled prompt untouched while every switch is off', async () => {
    const baseline = await sectionsOf(undefined, 'reverse')
    expect(await sectionsOf({}, 'reverse')).toEqual(baseline)
    expect(await sectionsOf({ reaTools: false, seepKnowledge: false, payloadsKnowledge: false }, 'security')).toEqual(baseline)
  })

  it('mounts the reverse mandates only for the reverse preset', async () => {
    const sections = await sectionsOf({ reaTools: true, seepKnowledge: true, payloadsKnowledge: true }, 'reverse')
    expect(sections.find(section => section.name === REA_SECTION)?.text).toBe(REA_MANDATE)
    expect(sections.find(section => section.name === SEEP_SECTION)?.text).toBe(SEEP_MANDATE)
    expect(sections.some(section => section.name === PAYLOADS_SECTION)).toBe(false)
  })

  it('mounts the security mandate only for the security preset', async () => {
    const sections = await sectionsOf({ reaTools: true, seepKnowledge: true, payloadsKnowledge: true }, 'security')
    expect(sections.find(section => section.name === PAYLOADS_SECTION)?.text).toBe(PAYLOADS_MANDATE)
    expect(sections.some(section => section.name === REA_SECTION)).toBe(false)
    expect(sections.some(section => section.name === SEEP_SECTION)).toBe(false)
  })

  it('mounts nothing for another preset or an unknown one', async () => {
    const other = await sectionsOf({ reaTools: true, seepKnowledge: true, payloadsKnowledge: true }, 'standard')
    expect(other.some(section => section.name.startsWith('mode-mandate:'))).toBe(false)
    const unknown = await sectionsOf({ reaTools: true, seepKnowledge: true, payloadsKnowledge: true }, '')
    expect(unknown.some(section => section.name.startsWith('mode-mandate:'))).toBe(false)
  })

  it('mounts each mandate only while its own switch is on', async () => {
    const sections = await sectionsOf({ reaTools: true }, 'reverse')
    expect(sections.some(section => section.name === REA_SECTION)).toBe(true)
    expect(sections.some(section => section.name === SEEP_SECTION)).toBe(false)
    expect(sections.some(section => section.name === PAYLOADS_SECTION)).toBe(false)
  })

  it('orders the mandate sections above the deployment persona suffix', async () => {
    const ctx = new Context()
    try {
      await ctx.plugin(SessionProjectionRegistry)
      await ctx.plugin(SystemPrompt)
      await ctx.plugin({ name, inject, apply, Config }, {})
      const registry = ctx.get('systemPrompt')
      if (registry === undefined) throw new Error('systemPrompt service is not mounted')
      const suffix = registry.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX')
      const assembly = await registry.assemble()
      const orders = MANDATE_FIELDS.map((id, index) => ({
        name: MANDATES[id].section,
        order: suffix + MANDATE_ORDER_OFFSET + index * MANDATE_ORDER_STEP,
      }))
      for (const expected of orders) {
        expect(assembly.sections.find(section => section.name === expected.name)?.order).toBe(expected.order)
      }
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('gates every mandate on its switch and its own mode', () => {
    for (const id of MANDATE_FIELDS) {
      const mandate = MANDATES[id]
      expect(mandateText(id, headerContext(mandate.preset), false)).toBe('')
      expect(mandateText(id, headerContext(mandate.preset), true)).toBe(mandate.text)
      expect(mandateText(id, headerContext('standard'), true)).toBe('')
      expect(mandateText(id, headerContext(), true)).toBe('')
    }
    expect(mandateText('payloadsKnowledge', headerContext('reverse'), true)).toBe('')
    expect(mandateText('reaTools', headerContext('SECURITY'), true)).toBe('')
  })

  it('resolves the preset from the agent registry, then the session header', () => {
    expect(presetIdOf(headerContext(' Reverse '))).toBe('reverse')
    expect(presetIdOf({
      agent: { ctx: { get: () => ({ composedPreset: () => 'security' }) }, session: { header: { agentPreset: 'reverse' } } },
    })).toBe('security')
    expect(presetIdOf({
      agent: {
        ctx: {
          get: () => ({
            composedPreset: () => { throw new Error('registry unavailable') },
          }),
        },
        session: { header: { agentPreset: 'reverse' } },
      },
    })).toBe('reverse')
    expect(presetIdOf({ agent: { ctx: { get: () => undefined } } })).toBe('')
    expect(presetIdOf({})).toBe('')
  })

  it('applies live volatile switches without remounting and opts out of auto settings forms', async () => {
    const ctx = new Context()
    const configured: unknown[] = []
    ctx.provide('settings', {
      configure: (options: unknown) => {
        configured.push(options)
        return () => {}
      },
    } as never)
    try {
      await ctx.plugin(SessionStore)
      await ctx.plugin(SessionProjectionRegistry)
      await ctx.plugin(SystemPrompt)
      const reaTools = createVolatile(false)
      const seepKnowledge = createVolatile(false)
      const payloadsKnowledge = createVolatile(false)
      apply(ctx, { reaTools, seepKnowledge, payloadsKnowledge })
      await vi.waitFor(() => { expect(configured).toEqual([{ auto: false }]) })
      const reverse = publishMemorySession(ctx, SessionId('s-live-reverse'), { meta: { agentPreset: 'reverse' } })
      const security = publishMemorySession(ctx, SessionId('s-live-security'), { meta: { agentPreset: 'security' } })
      const names = async (session: typeof reverse): Promise<string[]> =>
        (await ctx.systemPrompt.assemble({ session })).sections
          .filter(section => section.text.length > 0)
          .map(section => section.name)
      expect(await names(reverse)).not.toContain(REA_SECTION)

      updateVolatile(reaTools, createVolatile(true))
      updateVolatile(payloadsKnowledge, createVolatile(true))
      const reverseNames = await names(reverse)
      expect(reverseNames).toContain(REA_SECTION)
      expect(reverseNames).not.toContain(SEEP_SECTION)
      expect(reverseNames).not.toContain(PAYLOADS_SECTION)
      const securityNames = await names(security)
      expect(securityNames).toContain(PAYLOADS_SECTION)
      expect(securityNames).not.toContain(REA_SECTION)

      updateVolatile(reaTools, createVolatile(false))
      expect(await names(reverse)).not.toContain(REA_SECTION)

      // Plain values and omitted defaults keep working beside the volatile fields.
      apply(ctx, { seepKnowledge: true })
      expect(await names(reverse)).toContain(SEEP_SECTION)
      apply(ctx, {})
      expect(await names(reverse)).not.toContain(SEEP_SECTION)
    } finally {
      await ctx.fiber.dispose()
    }
  })
})
