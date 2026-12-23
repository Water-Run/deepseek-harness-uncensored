// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from 'vitest'
import { acquireOverlayInert } from '../src/client/overlay-inert.ts'

let root: HTMLDivElement

beforeEach(() => {
  root = document.createElement('div')
  root.inert = false
  document.body.append(root)
})

afterEach(() => {
  root.remove()
})

it('keeps the element inert until every overlapping owner releases, regardless of release order', () => {
  const first = acquireOverlayInert(root)
  expect(root.inert).toBe(true)
  const second = acquireOverlayInert(root)
  expect(root.inert).toBe(true)

  // Non-LIFO release: releasing the first owner leaves root inert for the second.
  first()
  first()
  expect(root.inert).toBe(true)

  second()
  expect(root.inert).toBe(false)
})

it('preserves a pre-existing inert state after all overlays release', () => {
  root.inert = true
  const release = acquireOverlayInert(root)
  expect(root.inert).toBe(true)
  release()
  expect(root.inert).toBe(true)
})
