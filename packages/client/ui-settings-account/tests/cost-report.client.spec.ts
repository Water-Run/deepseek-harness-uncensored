import { expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { balances, buckets, costCsv, day, metrics, money, rank, reconcile, sum, type Charge } from '../src/client/cost-report.ts'
import { costsEn, costsZh, costsJa, costsDe, costsEs, costsFr, costsPt, costsRu } from '../src/client/cost-locales.ts'

const bill = SessionId('bill')
const charge = (time: number, cost: number | null): Charge => ({
  sessionId: bill, billingId: bill, seq: time, time, kind: 'answer', turn: 1, step: 2, input: 10, output: 8,
  cacheRead: 24, cacheWrite: 6, provider: 'official', model: 'model', firstTokenMs: 10, durationMs: 100, searches: 0, cost,
  parts: cost === null ? null : { input: 0, cacheRead: 0, cacheWrite: 0, output: cost, search: 0 },
})

it('retains exact CNY rounding, cache inputs and empty values in spreadsheet exports', () => {
  const rows = [charge(0, 7), { ...charge(1, null), model: '  =A1,"sample"' }]
  expect(sum(rows)).toBe(7)
  expect(money(7)).toBe('¥0.000007')
  expect(money(2_500_000)).toBe('¥2.50')
  expect(metrics(rows)).toEqual({ context: 80, tokens: 96, hit: 0.6, ms: 200 })
  expect(metrics([])).toEqual({ context: null, tokens: null, hit: null, ms: null })
  const csv = costCsv(rows)
  expect(csv).toContain('"\u0027  =A1,""sample"""')
  expect(csv).toContain('0.000007')
  expect(csv).toMatch(/,,,,,,\r\n$/u)
})

it('pairs only measured CNY declines with requests in the sample interval and leaves top-ups out', () => {
  const samples = balances(['50', '49.999999', '60', '59'].map((toppedUp, time) => ({
    time, wallets: [{ currency: 'USD', toppedUp: '30', granted: '0' }, { currency: 'CNY', toppedUp, granted: '5' }],
  })), 0)
  const rows = [charge(0, 425), charge(1, 1), charge(3, 750000), charge(4, 425)]
  expect(reconcile(rows, samples)).toEqual({ start: 0, end: 3, debits: 1_000_001, known: 750001, difference: 250000, unit: 1 })
  expect(reconcile(rows, samples.slice(1))).toMatchObject({ start: 1, debits: 1_000_000, known: 750000 })
  expect(reconcile(rows, [])).toBeUndefined()
})

it('groups local days and ranks conversations independently', () => {
  const rows = [charge(0, 10), charge(day - 1, 20), { ...charge(day, 50), billingId: SessionId('separate') }]
  expect(buckets(rows, true).length).toBe(2)
  expect(rank(rows, row => row.billingId).map(group => group.cost)).toEqual([50, 30])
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
  })), 0)
  expect(reconcile([charge(20, 30), charge(30, 30)], samples)).toMatchObject({ debits: 0, known: 60, unit: 10000 })
})
