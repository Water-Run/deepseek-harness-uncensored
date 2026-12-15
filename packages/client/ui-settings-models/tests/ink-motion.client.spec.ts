/** The Web and Windows films share the same timeline and frame geometry. */
import { describe, expect, it } from 'vitest'
import { inkGeometry, inkState } from '../src/client/ink-motion.ts'

describe('DSHU ink motion', () => {
  it('leaves more ink behind after each recoil and turns dark only after the whale is white', () => {
    expect(inkGeometry(0, -4).stream).toBe('')
    expect(inkState(0).fill).toBe(0)
    expect(inkState(2.86).fill).toBeGreaterThan(inkState(3.6).fill)
    expect(inkState(3.6).fill).toBeGreaterThan(0)
    expect(inkState(5.32).fill).toBeGreaterThan(inkState(6.2).fill)
    expect(inkState(6.2).fill).toBeGreaterThan(inkState(3.6).fill)
    expect(inkState(3.16).retreat).toBeGreaterThan(inkState(5.7).retreat)
    expect(inkState(6.2).shade).toBeGreaterThan(inkState(3.6).shade)
    expect(inkState(8.8).fill).toBeGreaterThanOrEqual(1)
    expect(inkState(8.8).impact).toBe(false)
    expect(inkState(9.04).impact).toBe(true)
    expect(inkGeometry(9.04, -4).stream).toBe('')
  })

  it('maintains one continuous stream and finite coordinates at all installer frame times', () => {
    for (const left of [-1.45, -3.818, -6.16]) {
      for (let frame = 0; frame < 144; frame++) {
        const geometry = inkGeometry(9.04 * frame / 143, left)
        expect([geometry.stream, geometry.pool, ...geometry.threads].join('')).not.toMatch(/NaN|Infinity/u)
        if (geometry.stream) expect(geometry.stream.match(/M/gu)).toHaveLength(1)
      }
    }
  })
})
