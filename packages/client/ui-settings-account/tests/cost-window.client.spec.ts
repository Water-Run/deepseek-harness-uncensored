import { expect, it } from 'vitest'
import {
  COST_TIERS, SESSION_COST_TIERS, isCostTierId, resolveCostWindow, resolveTier, tierLabelKey, tierWindow,
} from '../src/client/cost-window.ts'

const NOW = Date.UTC(2026, 11, 24, 12, 34, 56, 789)
const DAY = 86_400_000
const MINUTE = 60_000

it('offers every tier and narrows a conversation view to the tiers it keeps', () => {
  expect(COST_TIERS).toEqual(['all', 'today', '0.5', '1', '7', '15', '30'])
  expect(SESSION_COST_TIERS).toEqual(['all', 'today', '7', '30'])
  expect(isCostTierId('7')).toBe(true)
  expect(isCostTierId('90')).toBe(false)
  expect(resolveTier('7', false)).toBe('7')
  expect(resolveTier('15', true)).toBe('all')
  expect(resolveTier('today', true)).toBe('today')
  expect(resolveTier('90', false)).toBe('7')
  expect(resolveTier('90', true)).toBe('all')
  expect(tierLabelKey('all')).toBe('cost.all')
  expect(tierLabelKey('today')).toBe('cost.today')
  expect(tierLabelKey('0.5')).toBe('balance.0.5')
})

it('resolves each tier window from the current time', () => {
  const anchor = Math.floor(NOW / MINUTE) * MINUTE
  expect(tierWindow('all', NOW)).toEqual({ from: 0, to: NOW })
  expect(tierWindow('today', NOW).from).toBe(new Date(NOW).setHours(0, 0, 0, 0))
  expect(tierWindow('7', NOW)).toEqual({ from: anchor - 7 * DAY, to: NOW })
  expect(tierWindow('0.5', NOW).from).toBe(anchor - 0.5 * DAY)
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
  expect(resolveCostWindow({ tier: '15', start: 0, end: 100 }, { now: NOW, session: true }))
    .toEqual(tierWindow('all', NOW))
})
