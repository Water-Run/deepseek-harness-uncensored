import { expect, it } from 'vitest'
import { balanceChart, retainedBalanceSample } from '../src/client/balance-chart.ts'
import { amountNumber, amountPrefix, formatRolling } from '../src/client/rolling-amount.ts'

it('keeps the nearest timestamp when the selected balance sample leaves the retained history', () => {
  const samples = [{ time: 10, value: 8 }, { time: 20, value: 6 }]
  const selected = (time: number) => retainedBalanceSample(samples, { time, value: 7 })
  expect([5, 15, 16, 22].map(selected)).toEqual([0, 0, 1, 1])
  expect(retainedBalanceSample([], { time: 30, value: 5 })).toBe(0)
})

it('draws additions vertically at the new sample time while preserving declines and expense curves', () => {  const samples = [{ time: 0, value: 10 }, { time: 10, value: 0 }, { time: 20, value: 10 }, { time: 30, value: 5 }]
  const balance = balanceChart(samples, { stepIncreases: true })
  expect(balance.path).toBe('M52,12 L136,98 H220 M220,12 L304,55')
  expect(balance.increases).toBe('M220,98 V12')
  expect(balanceChart(samples).path).toBeUndefined()
  expect(balanceChart([{ time: 0, value: 10 }, { time: 10, value: 10 }], { stepIncreases: true }).increases).toBe('')
})

it('draws nothing, one dot, or a bounded curve', () => {
  expect(balanceChart([])).toEqual({ kind: 'empty', points: '', positions: [] })
  const single = balanceChart([{ time: 10, value: 4 }])
  expect(single.kind).toBe('single')
  expect(single.dot).toEqual({ x: 52, y: 55 })
  expect(single.range).toEqual({ low: 4, high: 4 })
  const series = balanceChart([{ time: 0, value: 1 }, { time: 10, value: 3 }])
  expect(series.kind).toBe('series')
  expect(series.points.split(' ')).toHaveLength(2)
  expect(series.range).toEqual({ low: 1, high: 3 })
  const long = balanceChart(Array.from({ length: 500 }, (_, index) => ({ time: index, value: index })))
  expect(long.kind).toBe('series')
  expect(long.points.split(' ').length).toBeLessThanOrEqual(121)
  expect(long.points.startsWith('52,')).toBe(true)
  expect(long.points.endsWith('304,12')).toBe(true)
})

it('keeps an addition across an unobserved interval vertical instead of diagonal', () => {
  const dense = Array.from({ length: 6 }, (_, index) => ({ time: index * 15_000, value: 10 }))
  const jumped = [...dense, { time: dense[5]!.time + 2 * 3_600_000, value: 40 }]
  const chart = balanceChart(jumped, { stepIncreases: true, dashes: true })
  expect(chart.gaps).toMatch(/^M[\d.]+,98 H304$/u)
  expect(chart.increases).toBe('M304,98 V12')
  expect(chart.path).toMatch(/ M304,12$/u)
  expect(chart.path ?? '').not.toContain('L304')
})

it('dashes the connector across an interval without a sample', () => {  const dense = Array.from({ length: 10 }, (_, index) => ({ time: index * 15_000, value: 100 - index }))
  const resumed = [...dense, { time: dense[9]!.time + 2 * 3_600_000, value: 80 }]
  const chart = balanceChart(resumed, { stepIncreases: true, dashes: true })
  expect(chart.gaps).toMatch(/^M[\d.]+,[\d.]+ L304,98$/u)
  expect(chart.path).toMatch(/ M304,98$/u)
  expect(chart.increases).toBe('')
  expect(balanceChart(resumed, { dashes: true }).gaps).toMatch(/^M[\d.]+,[\d.]+ L304,98$/u)
  expect(balanceChart(resumed, { stepIncreases: true }).gaps).toBe('')
})

it('requires two complete dashes at the rendered size before breaking the solid path', () => {
  const samples = [0, 600_000, 630_000, 660_000].map((time, index) => ({ time, value: index < 2 ? 1 : 0 }))
  const widthAtTwoDashes = 14 * 264 / (252 * 10 / 11)
  const draw = (plotWidth: number) => balanceChart(samples, { stepIncreases: true, dashes: true, plotWidth })
  expect(draw(widthAtTwoDashes - 0.01).gaps).toBe('')
  expect(draw(widthAtTwoDashes - 0.01).path).toMatch(/^M[^M]+$/u)
  expect(draw(widthAtTwoDashes).gaps).toContain(' L')
})

it('keeps a fully sampled stretch solid however far it is reduced', () => {
  const samples = Array.from({ length: 2000 }, (_, index) => ({ time: index * 15_000, value: 10 + index % 7 }))
  expect(balanceChart(samples, { stepIncreases: true, dashes: true }).gaps).toBe('')
  expect(balanceChart([{ time: 0, value: 1 }, { time: 86_400_000, value: 2 }], { dashes: true }).gaps).toBeUndefined()
  expect(balanceChart([{ time: 0, value: 1 }, { time: 0, value: 2 }], { dashes: true }).gaps).toBeUndefined()
})

it('snaps across currency marks and keeps two decimals while rolling', () => {
  expect(amountPrefix('¥12.00')).toBe('¥')
  expect(amountPrefix('$12.00')).toBe('$')
  expect(amountPrefix('<¥0.01')).toBe('<¥')
  expect(amountNumber('<¥0.01')).toBeUndefined()
  expect(amountNumber('—')).toBeUndefined()
  expect(amountNumber('')).toBeUndefined()
  expect(amountNumber('-¥12.00')).toBe(-12)
  expect(amountNumber('¥1,234.50')).toBe(1234.5)
  expect(formatRolling('¥10.00', 1.2)).toBe('¥1.20')
  expect(formatRolling('-¥10.00', -1.5)).toBe('-¥1.50')
})

it('preserves brief balance peaks and troughs when reducing long histories', () => {
  const data = Array.from({ length: 5000 }, (_, time) => ({ time, value: time === 2513 ? 100 : time === 3517 ? -100 : 0 }))
  const points = balanceChart(data).points.split(' ')
  expect(points.length).toBeLessThanOrEqual(120)
  expect(points.some(point => point.endsWith(',12'))).toBe(true)
  expect(points.some(point => point.endsWith(',98'))).toBe(true)
})

it('draws a small rise at its actual time even between the bucket extrema', () => {
  const samples = Array.from({ length: 500 }, (_, time) => ({ time, value: 500 - time + (time === 4 ? 2 : 0) }))
  const chart = balanceChart(samples, { stepIncreases: true })
  const x = 52 + 4 / 499 * 252
  const y = (value: number): number => 98 - (value - 1) * 86 / 499
  expect(chart.increases).toBe(`M${x},${y(497)} V${y(498)}`)
  expect(chart.path).toContain(`H${x} M${x},${y(498)}`)
})

it('collapses a run of increases into one vertical jump', () => {
  const rising = [
    { time: 0, value: 10 }, { time: 10, value: 10 },
    { time: 20, value: 12 }, { time: 30, value: 14 }, { time: 40, value: 16 },
    { time: 50, value: 16 },
  ]
  const chart = balanceChart(rising, { stepIncreases: true })
  // A trickle of increments must read as one vertical jump, not a staircase.
  expect((chart.increases ?? '').match(/V/gu) ?? []).toHaveLength(1)
  expect((chart.increases ?? '').match(/M/gu) ?? []).toHaveLength(1)
})

it('keeps a rise that spans an unobserved interval out of the solid line', () => {
  const dense = Array.from({ length: 6 }, (_, index) => ({ time: index * 15_000, value: 100 }))
  const far = dense[5]!.time + 2 * 3_600_000
  const chart = balanceChart([...dense, { time: far, value: 120 }, { time: far + 15_000, value: 140 }],
    { stepIncreases: true, dashes: true })
  expect((chart.increases ?? '').match(/V/gu) ?? []).toHaveLength(1)
  expect(chart.gaps).not.toBe('')
  // The solid curve restarts after the gap instead of bridging it with a horizontal.
  expect(chart.path).not.toMatch(/H/u)
})
