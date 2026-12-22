/** Import the shipped entry so invalid module-level storage declarations fail in tests. */
import { describe, expect, it } from 'vitest'
import { Config } from '../src/index.ts'
import { isVolatile } from '@deepseek-ai/cosmokit'

describe('balance entry configuration', () => {
  it('loads the built-in entry with bounded refresh and history defaults', () => {
    const config = Config({})
    expect(config).toMatchObject({ historyLimit: 864001, displayLimit: 240 })
    expect(isVolatile(config.refreshSeconds) ? config.refreshSeconds.get() : config.refreshSeconds).toBe(15)
    expect(isVolatile(config.enabled) ? config.enabled.get() : config.enabled).toBe(true)
    expect(isVolatile(config.source) ? config.source.get() : config.source).toBe('api')
    expect(isVolatile(config.autoCleanup) ? config.autoCleanup.get() : config.autoCleanup).toBe('age')
    expect(isVolatile(config.retainDays) ? config.retainDays.get() : config.retainDays).toBe(30)
    expect(isVolatile(config.sidebarDays) ? config.sidebarDays.get() : config.sidebarDays).toBe('7')
    for (const sidebarDays of ['0.5', '1', '7', '15', '30'] as const) {
      const value = Config({ sidebarDays }).sidebarDays
      expect(isVolatile(value) ? value.get() : value).toBe(sidebarDays)
    }
    const invalid: Record<string, string> = { sidebarDays: '0.25' }
    expect(() => Config(invalid)).toThrow()
    expect(() => Config({ refreshSeconds: 0 })).toThrow()
    expect(() => Config({ refreshSeconds: 2 })).toThrow()
    expect(() => Config({ refreshSeconds: 2.5 })).toThrow()
    expect(() => Config({ refreshSeconds: 3 })).not.toThrow()
    expect(() => Config({ displayLimit: 1001 })).toThrow()
  })
})
