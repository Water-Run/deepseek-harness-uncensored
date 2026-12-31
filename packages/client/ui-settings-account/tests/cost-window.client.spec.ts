import { expect, it } from 'vitest'
import {
  COST_TIERS, SESSION_COST_TIERS, isCostTierId, resolveCostWindow, resolveTier, tierLabelKey, tierWindow,
} from '../src/client/cost-window.ts'

const NOW = Date.UTC(2026, 11, 24, 12, 34, 56, 789)
const HOUR = 3_600_000
const DAY = 86_400_000
const MINUTE = 60_000

it('offers all, past hour, past day, and past week tiers with all as the default', () => {
  expect(COST_TIERS).toEqual(['all', '1h', '1', '7'])
  expect(SESSION_COST_TIERS).toEqual(['all', '1h', '1', '7'])
  expect(isCostTierId('1h')).toBe(true)
  expect(isCostTierId('7')).toBe(true)
  expect(isCostTierId('90')).toBe(false)
  expect(isCostTierId('30')).toBe(false)
  expect(resolveTier('7', false)).toBe('7')
  expect(resolveTier('1h', true)).toBe('1h')
  expect(resolveTier('15', true)).toBe('all')
  expect(resolveTier('today', true)).toBe('all')
  expect(resolveTier('90', false)).toBe('all')
  expect(resolveTier('90')).toBe('all')
  expect(tierLabelKey('all')).toBe('cost.all')
  expect(tierLabelKey('1h')).toBe('cost.range1h')
  expect(tierLabelKey('1')).toBe('cost.range1d')
  expect(tierLabelKey('7')).toBe('cost.range7d')
})

it('resolves each tier window from the current time', () => {
  const anchor = Math.floor(NOW / MINUTE) * MINUTE
  expect(tierWindow('all', NOW)).toEqual({ from: 0, to: NOW })
  expect(tierWindow('1h', NOW)).toEqual({ from: anchor - HOUR, to: NOW })
  expect(tierWindow('1', NOW)).toEqual({ from: anchor - DAY, to: NOW })
  expect(tierWindow('7', NOW)).toEqual({ from: anchor - 7 * DAY, to: NOW })
})

it('narrows the tier window by the handles and clamps malformed percentages', () => {
  expect(resolveCostWindow({ tier: 'all', start: 50, end: 100 }, { now: NOW, earliest: NOW - DAY, session: true }))
    .toEqual({ from: NOW - DAY / 2, to: NOW })
  const tier = tierWindow('7', NOW)
  const span = tier.to - tier.from
  expect(resolveCostWindow({ tier: '7', start: 50, end: 100 }, { now: NOW, session: false }))
    .toEqual({ from: Math.round(tier.from + span / 2), to: NOW })
  expect(resolveCostWindow({ tier: '7', start: -20, end: 400 }, { now: NOW, session: false }))
    .toEqual({ from: tier.from, to: NOW })
  expect(resolveCostWindow({ tier: '7', start: Number.NaN, end: 100 }, { now: NOW, session: false }))
    .toEqual({ from: tier.from, to: NOW })
  expect(resolveCostWindow({ tier: '15', start: 0, end: 100 }, { now: NOW, session: true }))
    .toEqual(tierWindow('all', NOW))
})
