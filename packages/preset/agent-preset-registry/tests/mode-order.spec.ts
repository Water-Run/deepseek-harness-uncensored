import { afterEach, describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import {
  isSpecialModeId, normalizeModeOrder, reorderSpecialMode, shiftSpecialMode, sortSpecialModes,
} from '../src/mode-order.ts'
import { contribution, declare, harness, liveRegistries } from './harness.ts'

const contexts: Context[] = []
afterEach(async () => { for (const ctx of contexts.splice(0)) await ctx.fiber.dispose() })

const ids = (rows: readonly { id: string }[]): string[] => rows.map(row => row.id)

describe('special mode display order', () => {
  it('recognizes only the three specialized mode ids', () => {
    expect(isSpecialModeId('security')).toBe(true)
    expect(isSpecialModeId('reverse')).toBe(true)
    expect(isSpecialModeId('writing')).toBe(true)
    expect(isSpecialModeId('standard')).toBe(false)
    expect(isSpecialModeId('')).toBe(false)
  })

  it('normalizes missing, partial, duplicated, and unknown entries to a full permutation', () => {
    expect(normalizeModeOrder(undefined)).toEqual(['security', 'reverse', 'writing'])
    expect(normalizeModeOrder([])).toEqual(['security', 'reverse', 'writing'])
    expect(normalizeModeOrder(['writing', 'other', 'writing', 'security']))
      .toEqual(['writing', 'security', 'reverse'])
    expect(normalizeModeOrder(['reverse', 'security', 'writing'])).toEqual(['reverse', 'security', 'writing'])
  })

  it('permutes only specialized slots and leaves Default, custom, and other rows in their exact indices', () => {
    const rows = [
      { id: 'standard' }, { id: 'security' }, { id: 'mine' },
      { id: 'reverse' }, { id: 'ptc' }, { id: 'writing' },
    ]
    expect(sortSpecialModes(rows, undefined)).toEqual(rows)
    const sorted = sortSpecialModes(rows, ['writing', 'security', 'reverse'])
    expect(ids(sorted)).toEqual(['standard', 'writing', 'mine', 'security', 'ptc', 'reverse'])
    expect(sorted[0]).toBe(rows[0])
    expect(sorted[2]).toBe(rows[2])
    expect(sorted[4]).toBe(rows[4])
    // Reverting an already-permuted roster back to the default order restores the default slots.
    expect(ids(sortSpecialModes(sorted, ['security', 'reverse', 'writing'])))
      .toEqual(['standard', 'security', 'mine', 'reverse', 'ptc', 'writing'])
  })

  it('skips specialized ids absent from the roster without shifting non-specialized rows', () => {
    const rows = [{ id: 'standard' }, { id: 'writing' }, { id: 'custom' }]
    expect(ids(sortSpecialModes(rows, ['writing', 'security', 'reverse'])))
      .toEqual(['standard', 'writing', 'custom'])
    expect(ids(sortSpecialModes([{ id: 'security' }, { id: 'security' }], ['writing', 'security', 'reverse'])))
      .toEqual(['security', 'security'])
  })

  it('reorders before and after targets in the full order and ignores invalid moves', () => {
    expect(reorderSpecialMode(undefined, 'writing', 'security', 'before')).toEqual(['writing', 'security', 'reverse'])
    expect(reorderSpecialMode(undefined, 'security', 'writing', 'after')).toEqual(['reverse', 'writing', 'security'])
    expect(reorderSpecialMode(undefined, 'writing', 'security', 'after')).toEqual(['security', 'writing', 'reverse'])
    expect(reorderSpecialMode(['writing', 'security', 'reverse'], 'security', 'security', 'after'))
      .toEqual(['writing', 'security', 'reverse'])
    expect(reorderSpecialMode(undefined, 'standard', 'security', 'before'))
      .toEqual(['security', 'reverse', 'writing'])
    expect(reorderSpecialMode(undefined, 'security', 'standard', 'before'))
      .toEqual(['security', 'reverse', 'writing'])
  })

  it('shifts one step and leaves boundary or unknown ids unchanged', () => {
    expect(shiftSpecialMode(undefined, 'writing', -1)).toEqual(['security', 'writing', 'reverse'])
    expect(shiftSpecialMode(undefined, 'security', 1)).toEqual(['reverse', 'security', 'writing'])
    expect(shiftSpecialMode(undefined, 'security', -1)).toEqual(['security', 'reverse', 'writing'])
    expect(shiftSpecialMode(undefined, 'writing', 1)).toEqual(['security', 'reverse', 'writing'])
    expect(shiftSpecialMode(undefined, 'standard', -1)).toEqual(['security', 'reverse', 'writing'])
  })
})

describe('remote roster display order', () => {
  async function rosterIds(ctx: Context): Promise<string[]> {
    return (await ctx.agentPresets.remoteExportList()).presets.map(row => row.id)
  }

  it('orders every remote roster consumer by volatile modeOrder while internal list keeps declaration order', async () => {
    const ctx = await harness({ live: true, config: { default: 'standard', modeOrder: ['writing', 'security', 'reverse'] } })
    contexts.push(ctx)
    await declare(ctx, { ...contribution('standard'), id: 'standard', order: 1 })
    await declare(ctx, { ...contribution('security'), id: 'security', order: 2 })
    await declare(ctx, { ...contribution('custom'), id: 'mine', order: 2.5 })
    await declare(ctx, { ...contribution('reverse'), id: 'reverse', order: 3 })
    await declare(ctx, { ...contribution('writing'), id: 'writing', order: 4 })

    expect(await rosterIds(ctx)).toEqual(['standard', 'writing', 'mine', 'security', 'reverse'])
    expect((await ctx.agentPresets.compositionInventory()).map(row => row.id))
      .toEqual(['standard', 'writing', 'mine', 'security', 'reverse'])
    expect(ids(await ctx.agentPresets.list())).toEqual(['standard', 'security', 'mine', 'reverse', 'writing'])
    const roster = await ctx.agentPresets.remoteExportList()
    expect(roster.presets.find(row => row.id === 'standard')?.isDefault).toBe(true)

    const live = liveRegistries.get(ctx)
    if (live === undefined) throw new Error('Missing live settings fixture')
    await live.update({ modeOrder: ['reverse', 'writing', 'security'] })
    expect(await rosterIds(ctx)).toEqual(['standard', 'reverse', 'mine', 'writing', 'security'])

    await live.update({ modeOrder: [] })
    expect(await rosterIds(ctx)).toEqual(['standard', 'security', 'mine', 'reverse', 'writing'])
  })

  it('defaults to the shipped order when modeOrder is omitted', async () => {
    const ctx = await harness()
    contexts.push(ctx)
    await declare(ctx, { ...contribution('writing'), id: 'writing', order: 4 })
    await declare(ctx, { ...contribution('standard'), id: 'standard', order: 1 })
    await declare(ctx, { ...contribution('reverse'), id: 'reverse', order: 3 })
    await declare(ctx, { ...contribution('security'), id: 'security', order: 2 })
    expect(await rosterIds(ctx)).toEqual(['standard', 'security', 'reverse', 'writing'])
  })
})
