/** Import the shipped entry so an invalid live-field declaration fails in tests. */
import { describe, expect, it } from 'vitest'
import { isVolatile } from '@deepseek-ai/cosmokit'
import { Config } from '../src/index.ts'

describe('costs entry configuration', () => {
  it('loads the namespace with live defaults and no placements', () => {
    const config = Config({})
    const preset = isVolatile(config.preset) ? config.preset.get() : config.preset
    const widgets = isVolatile(config.widgets) ? config.widgets.get() : config.widgets
    const range = isVolatile(config.range) ? config.range.get() : config.range
    expect(preset).toBe('overview')
    expect(widgets).toEqual([])
    expect(range).toEqual({ tier: 'all', start: 0, end: 100 })
  })

  it('keeps placements and whole percentage windows', () => {
    const config = Config({
      preset: 'custom',
      widgets: [{ id: 'by-model', size: 'M' }],
      range: { tier: '30', start: 10, end: 90 },
    })
    const widgets = isVolatile(config.widgets) ? config.widgets.get() : config.widgets
    const range = isVolatile(config.range) ? config.range.get() : config.range
    expect(widgets).toEqual([{ id: 'by-model', size: 'M' }])
    expect(range).toEqual({ tier: '30', start: 10, end: 90 })
    expect(() => Config({ range: { tier: '7', start: -1, end: 100 } })).toThrow()
    expect(() => Config({ range: { tier: '7', start: 0, end: 101 } })).toThrow()
    expect(() => Config({ range: { tier: '7', start: 0.5, end: 100 } })).toThrow()
  })
})
