import { expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { balances, briefCount, briefMoney, buckets, costCsv, day, metrics, money, payerOf, reconcile, sum, type Charge } from '../src/client/cost-report.ts'
import { costsEn, costsZh, costsJa, costsDe, costsEs, costsFr, costsPt, costsRu } from '../src/client/cost-locales.ts'

const bill = SessionId('bill')
const charge = (time: number, cost: number | null): Charge => ({
  sessionId: bill, billingId: bill, origin: 'main', seq: time, time, kind: 'answer', turn: 1, step: 2, input: 10, output: 8,
  cacheRead: 24, cacheWrite: 6, provider: 'official', model: 'model', firstTokenMs: 10, durationMs: 100, searches: 0, cost,
  parts: cost === null ? null : { input: 0, cacheRead: 0, cacheWrite: 0, output: cost, search: 0 },
})

it('retains exact CNY rounding, cache inputs and empty values in spreadsheet exports', () => {
  const rows = [charge(0, 7), { ...charge(1, null), model: '  =A1,"sample"' }]
  expect(sum(rows)).toBe(7)
  expect(money(7)).toBe('¥0.000007')
  expect(payerOf(undefined)).toBeUndefined()
  expect(money(2_500_000)).toBe('¥2.50')
  expect(metrics(rows)).toEqual({ context: 80, tokens: 96, hit: 0.6, ms: 200 })
  expect(metrics([])).toEqual({ context: null, tokens: null, hit: null, ms: null })
  const csv = costCsv(rows)
  expect(csv).toContain('"\u0027  =A1,""sample"""')
  expect(csv).toContain('0.000007')
  expect(csv).toMatch(/,,,,,,"main"\r\n$/u)
})

it('pairs only measured CNY declines with requests in the sample interval and leaves top-ups out', () => {
  const samples = balances(['50', '49.999999', '60', '59'].map((toppedUp, time) => ({
    time, wallets: [{ currency: 'USD', toppedUp: '30', granted: '0' }, { currency: 'CNY', toppedUp, granted: '5' }],
  })), { from: 0, to: Infinity })
  const rows = [charge(0, 425), charge(1, 1), charge(3, 750000), charge(4, 425)]
  expect(reconcile(rows, samples)).toEqual({ start: 0, end: 3, debits: 1_000_001, known: 750001, difference: 250000, unit: 1 })
  expect(reconcile(rows, samples.slice(1))).toMatchObject({ start: 1, debits: 1_000_000, known: 750000 })
  expect(reconcile(rows, [])).toBeUndefined()
})

it('keeps both balance charts and the reconciliation inside the same half-open time range', () => {
  const values = ['42', '10', '9', '7', '100', '70'].map((toppedUp, time) => ({
    time, wallets: [{ currency: 'CNY' as const, toppedUp, granted: '2.75' }],
  }))
  const samples = balances(values, { from: 1, to: 4 })
  expect(samples.map(sample => sample.time)).toEqual([1, 2, 3])
  expect(samples[2]).toMatchObject({ toppedUp: 7_000_000, granted: 2_750_000, value: 9_750_000 })
  expect(reconcile([charge(2, 1_000_000), charge(3, 1_500_000)], samples)).toMatchObject({
    start: 1, end: 3, debits: 3_000_000, known: 2_500_000, difference: 500_000,
  })
  expect(balances(values, { from: 2, to: 2 })).toEqual([])
})

it('groups rows into local days', () => {
  const rows = [charge(0, 10), charge(day - 1, 20), { ...charge(day, 50), billingId: SessionId('separate') }]
  expect(buckets(rows, true).length).toBe(2)
})

it('keeps unmeasured requests unknown and omits wallets without CNY from the report', () => {
  const time = new Date(2026, 4, 1, 15, 35).getTime()
  const request = { ...charge(time, null), input: null, cacheRead: null, cacheWrite: null, output: null, durationMs: null }
  expect(metrics([request])).toEqual({ context: null, tokens: null, hit: null, ms: null })
  expect(buckets([request], false)[0]?.time).toBe(new Date(2026, 4, 1, 15).getTime())
  expect(balances([{ time, wallets: [{ currency: 'USD', granted: '2', toppedUp: '3' }] }], { from: 0, to: Infinity })).toEqual([])
})

it('provides every report label and the count placeholder in all eight dictionaries', () => {
  for (const labels of [costsZh, costsJa, costsDe, costsEs, costsFr, costsPt, costsRu]) {
    expect(Object.keys(labels)).toEqual(Object.keys(costsEn))
    expect(labels['cost.partial']).toContain('{count}')
    expect(labels['cost.title']).not.toBe(costsEn['cost.title'])
  }
})

it('retains sub-cent receipts when both CNY samples are rounded to cents', () => {
  const samples = balances([10, 50].map(time => ({
    time, wallets: [{ currency: 'CNY', toppedUp: '1.00', granted: '0.00' }],
  })), { from: 0, to: Infinity })
  expect(reconcile([charge(20, 30), charge(30, 30)], samples)).toMatchObject({ debits: 0, known: 60, unit: 10000 })
})

it('shortens summary amounts without hiding small costs', () => {
  expect([0, 7, 425, 1_234_567, 123_456_789, -20].map(briefMoney)).toEqual(['¥0.00', '¥0.000007', '¥0.0004', '¥1.235', '¥123.46', '-¥0.00002'])
  expect(money(-1_500_000)).toBe('-¥1.50')
  expect([999, 12_345, 2_500_000].map(briefCount)).toEqual(['999', '12.3k', '2.50M'])
})
