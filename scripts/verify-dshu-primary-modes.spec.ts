import { describe, expect, it } from 'vitest'
import { assessPrimaryModes } from './verify-dshu-primary-modes.ts'

const primary = ['standard', 'security', 'reverse', 'writing'].map((id, order) => ({ id, order }))
const compatibility = [{ id: 'ptc', hidden: true }, { id: 'minimal', hidden: true }]

describe('DSHU primary mode identities', () => {
  it('uses display order and ignores hidden compatibility registrations', () => {
    expect(assessPrimaryModes([...compatibility, ...primary.toReversed()])).toMatchObject({
      visible: primary.map(row => row.id), hidden: ['minimal', 'ptc'], matches: true,
    })
  })
  it('rejects four registered presets when only two are selectable', () => {
    expect(assessPrimaryModes([primary[0], primary[3], ...compatibility])).toMatchObject({
      visible: ['standard', 'writing'], missing: ['security', 'reverse'], matches: false,
    })
  })
  it('rejects a legacy primary entry, an incorrect order, and duplicate identities', () => {
    expect(assessPrimaryModes([...primary, { id: 'ptc' }])).toMatchObject({ unexpected: ['ptc'], matches: false })
    expect(assessPrimaryModes([...primary.slice(0, 3), { id: 'writing', order: -1 }]).matches).toBe(false)
    expect(() => assessPrimaryModes([...primary, primary[0]])).toThrow('Duplicate preset ID')
  })
  it('reports a visible but unavailable mode separately from a missing declaration', () => {
    expect(assessPrimaryModes([{ ...primary[0], broken: 'provider unavailable' }, ...primary.slice(1)]))
      .toMatchObject({ unavailable: ['standard'], missing: [], matches: false })
  })
})
