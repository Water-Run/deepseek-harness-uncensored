/** Search retry settings exposed by the Workspace browser Host plugin. */
import { expect, it } from 'vitest'
import { apply, Config } from '../src/index.ts'

it('supplies live retry intervals for incomplete searches', () => {
  expect(apply).not.toThrow()
  const config = Config({})
  expect(config.searchRetryMs.get()).toBe(2000)
  expect(config.searchRetryMaxMs.get()).toBe(30000)
  expect(() => Config({ searchRetryMs: 99 })).toThrow()
  expect(() => Config({ searchRetryMaxMs: 300001 })).toThrow()
})
