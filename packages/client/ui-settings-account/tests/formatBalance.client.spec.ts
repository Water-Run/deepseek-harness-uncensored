import { expect, it } from 'vitest'
import { formatBalance, formatBalanceDetail, splitSubCent } from '../src/client/formatBalance.ts'

it.each([
  ['0.000000', '¥0.00'], ['12.34000000', '¥12.34'], ['1234.56999', '¥1,234.56'],
  ['0.00000001', '<¥0.01'], ['0.01', '¥0.01'], ['-0.000001', '-¥0.01'],
  ['-12.345', '-¥12.35'], ['-0.0000', '¥0.00'],
  // The Platform wire schema can carry exponent notation, which Big parses natively.
  ['0E-16', '¥0.00'], ['5.0000000000000000', '¥5.00'], ['5e0', '¥5.00'], ['1E-8', '<¥0.01'],
])('formats %s using Platform currency rules', (amount, expected) => {
  expect(formatBalance(amount, '¥')).toBe(expected)
})

it.each([['63.88541800', '¥63.885418'], ['-0.005871', '-¥0.005871'], ['0E-16', '¥0.00'], ['1E-8', '¥0.00000001']])(
  'preserves the exact inspected amount %s', (amount, expected) => { expect(formatBalanceDetail(amount, '¥')).toBe(expected) })

it.each([
  ['¥0.0067', '¥0.00', '67'],
  ['-¥12.345678', '-¥12.34', '5678'],
  ['¥12.34', '¥12.34', ''],
  ['¥12', '¥12', ''],
])('splits %s after its second decimal', (text, head, tail) => {
  expect(splitSubCent(text)).toEqual({ head, tail })
})
