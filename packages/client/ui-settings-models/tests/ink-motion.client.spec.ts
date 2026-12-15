/** The two films share whale poses. Only the first-run film has a continuous stream. */
import { describe, expect, it } from 'vitest'
import { FISH_LOGO_PATH } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { inkGeometry, inkState, whalePath } from '../src/client/ink-motion.ts'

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

  it('reveals the U and darkens the backdrop monotonically through both retreats', () => {
    let previous = inkState(0)
    expect(previous.letter).toBe(0)
    for (let frame = 1; frame <= 600; frame++) {
      const next = inkState(frame / 60)
      expect(next.shade).toBeGreaterThanOrEqual(previous.shade)
      expect(next.shade - previous.shade).toBeLessThan(.05)
      expect(next.letter).toBeGreaterThanOrEqual(previous.letter)
      previous = next
    }
    expect(previous.letter).toBeCloseTo(1)
    expect(previous.shade).toBe(1)
  })

  it('turns the whale into each jet, bends its tail and restores the original artwork at impact', () => {
    const pose = (t: number) => whalePath(FISH_LOGO_PATH, t)
    expect(pose(0)).toBe(FISH_LOGO_PATH)
    expect(pose(9.04)).toBe(FISH_LOGO_PATH)
    for (const [recoil, kick] of [[2.28, 2.99], [4.46, 5.46]] as const) {
      const pushed = pose(recoil)
      const resisting = pose(kick)
      const bounds = (path: string) => [...path.matchAll(/(-?[0-9.]+) (-?[0-9.]+)/gu)].map(point => Number(point[1]))
      expect(Math.min(...bounds(resisting))).toBeLessThan(Math.min(...bounds(pushed)) - 1)
      expect(resisting.split('Z')).toHaveLength(FISH_LOGO_PATH.split('Z').length)
      expect(resisting).not.toMatch(/NaN|Infinity/u)
    }
  })

  it('returns to the original outline from each installation gesture without crossing another pose', () => {
    const points = (s: string) => Array.from(s.matchAll(/-?\d+(?:\.\d+)?/gu), hit => Number(hit[0]))
    const original = points(FISH_LOGO_PATH)
    for (const peak of [2.99, 2.28, 5.46, 7.48]) {
      let distance = Infinity
      for (let step = 35; step >= 0; step--) {
        const values = points(whalePath(FISH_LOGO_PATH, peak, step / 35))
        const remaining = Math.max(...values.map((v, i) => Math.abs(v - original[i]!)))
        expect(remaining).toBeLessThanOrEqual(distance)
        distance = remaining
      }
      expect(distance).toBe(0)
    }
  })

  it('maintains one continuous stream and finite coordinates through both retreats at narrow and wide viewport sizes', () => {
    for (const left of [-1.45, -3.818, -6.16]) {
      for (let frame = 0; frame < 288; frame++) {
        const geometry = inkGeometry(9.6 * frame / 287, left)
        expect([geometry.stream, geometry.pool, ...geometry.threads].join('')).not.toMatch(/NaN|Infinity/u)
        if (geometry.stream) expect(geometry.stream.match(/M/gu)).toHaveLength(1)
      }
    }
  })
})
