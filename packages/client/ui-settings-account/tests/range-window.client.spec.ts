import { expect, it } from 'vitest'
import { shiftRangeWindow } from '../src/client/range-window.ts'

it('shifts a window by an index delta without changing its width', () => {
  expect(shiftRangeWindow({ start: 2, end: 4 }, 10, 3)).toEqual({ start: 5, end: 7 })
  expect(shiftRangeWindow({ start: 2, end: 4 }, 10, -1)).toEqual({ start: 1, end: 3 })
})

it('clamps the shifted window to the sample bounds', () => {
  expect(shiftRangeWindow({ start: 2, end: 4 }, 10, -99)).toEqual({ start: 0, end: 2 })
  expect(shiftRangeWindow({ start: 2, end: 4 }, 10, 99)).toEqual({ start: 8, end: 10 })
  expect(shiftRangeWindow({ start: 5, end: 5 }, 4, 3)).toEqual({ start: 4, end: 4 })
})
