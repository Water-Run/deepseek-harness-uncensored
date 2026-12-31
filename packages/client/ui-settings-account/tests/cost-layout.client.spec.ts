import { expect, it } from 'vitest'
import type { CostLayout } from '@deepseek-ai/dsh-costs/types'
import type { SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import {
  CostLayoutController, addPlacement, movePlacement, normalizeLayout, removePlacement, resizePlacement, samePlacements,
} from '../src/client/cost-layout.ts'
import { COST_PRESETS, COST_WIDGETS, normalizeWidgetSize, presetPlacements } from '../src/client/cost-widgets.ts'

const RANGE = { tier: '7', start: 0, end: 100 }

/** A namespace form whose writes the test drives by hand. */
function stubForm(initial: CostLayout) {
  let value = initial
  let revision = 0
  let refuse = false
  const listeners = new Set<() => void>()
  const batches: SettingsPathOpView[][] = []
  const form: ConfigForm<CostLayout> = {
    getSnapshot: () => ({ status: 'ready', value, base: undefined, user: undefined, revision, writable: true }),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    mutate: (ops) => {
      batches.push([...ops])
      return Promise.resolve(!refuse)
    },
    set: () => Promise.resolve(true),
    unset: () => Promise.resolve(true),
  }
  return {
    form,
    batches,
    publish: (next: CostLayout) => {
      value = next
      revision += 1
      for (const listener of listeners) listener()
    },
    refuse: (on: boolean) => { refuse = on },
  }
}

it('catalogues 26 widgets and five presets that only place known widgets', () => {
  expect(COST_WIDGETS).toHaveLength(26)
  expect(new Set(COST_WIDGETS.map(widget => widget.id)).size).toBe(26)
  expect(COST_PRESETS.map(preset => preset.id)).toEqual(['overview', 'models', 'time', 'sessions', 'mix'])
  for (const preset of COST_PRESETS) {
    for (const placement of preset.widgets) {
      const meta = COST_WIDGETS.find(widget => widget.id === placement.id)
      expect(meta?.sizes).toContain(placement.size)
    }
  }
})

it('normalizes a served section: named presets win, unknown widgets and tiers fall away', () => {
  const overview = presetPlacements('overview') ?? []
  expect(normalizeLayout({ preset: 'overview', widgets: [], range: RANGE })).toEqual({ preset: 'overview', widgets: overview, range: RANGE })
  expect(normalizeLayout({ preset: 'custom', widgets: [{ id: 'by-model', size: 'M' }], range: RANGE }))
    .toEqual({ preset: 'custom', widgets: [{ id: 'by-model', size: 'M' }], range: RANGE })
  expect(normalizeLayout({ preset: 'custom', widgets: [{ id: 'gone', size: 'M' }, { id: 'by-model', size: 'XL' }, { id: 'by-model', size: 'S' }], range: RANGE }))
    .toEqual({ preset: 'custom', widgets: [{ id: 'by-model', size: 'M' }], range: RANGE })
  expect(normalizeLayout({ preset: 'nope', widgets: [{ id: 'by-model', size: 'M' }], range: RANGE }).preset).toBe('custom')
  expect(normalizeLayout(undefined)).toEqual({ preset: 'overview', widgets: overview, range: { tier: 'all', start: 0, end: 100 } })
  expect(normalizeLayout({ preset: 'custom', widgets: [], range: { tier: '90', start: 120, end: -4 } }).range)
    .toEqual({ tier: 'all', start: 99, end: 100 })
  expect(normalizeWidgetSize('gone', 'M')).toBe('M')
})

it('edits placements without touching the input list', () => {
  const widgets = [{ id: 'by-model', size: 'M' }, { id: 'by-kind', size: 'M' }, { id: 'unpriced', size: 'S' }]
  expect(movePlacement(widgets, 'unpriced', 0).map(widget => widget.id)).toEqual(['unpriced', 'by-model', 'by-kind'])
  expect(movePlacement(widgets, 'by-model', 9).map(widget => widget.id)).toEqual(['by-kind', 'unpriced', 'by-model'])
  expect(movePlacement(widgets, 'gone', 0)).toBe(widgets)
  expect(addPlacement(widgets, 'latency').at(-1)).toEqual({ id: 'latency', size: 'S' })
  expect(addPlacement(widgets, 'by-model')).toBe(widgets)
  expect(addPlacement(widgets, 'gone')).toBe(widgets)
  expect(removePlacement(widgets, 'by-kind').map(widget => widget.id)).toEqual(['by-model', 'unpriced'])
  expect(resizePlacement(widgets, 'unpriced', 'L')).toEqual([{ id: 'by-model', size: 'M' }, { id: 'by-kind', size: 'M' }, { id: 'unpriced', size: 'S' }])
  expect(resizePlacement(widgets, 'by-model', 'L')[0]).toEqual({ id: 'by-model', size: 'L' })
  expect(samePlacements(widgets, [...widgets])).toBe(true)
  expect(samePlacements(widgets, widgets.slice(1))).toBe(false)
})

it('writes only the changed fields and clears the draft once the Host agrees', async () => {
  const host = stubForm({ preset: 'overview', widgets: [], range: RANGE })
  const controller = new CostLayoutController(host.form)
  expect(controller.getSnapshot().layout.preset).toBe('overview')
  const accepted = controller.setWidgets([{ id: 'by-model', size: 'M' }])
  expect(controller.getSnapshot().draft?.widgets).toEqual([{ id: 'by-model', size: 'M' }])
  await accepted
  expect(host.batches).toEqual([[
    { op: 'set', path: ['preset'], value: 'custom' },
    { op: 'set', path: ['widgets'], value: [{ id: 'by-model', size: 'M' }] },
  ]])
  host.publish({ preset: 'custom', widgets: [{ id: 'by-model', size: 'M' }], range: RANGE })
  expect(controller.getSnapshot().draft).toBeUndefined()
  expect(controller.getSnapshot().failed).toBe(false)
  await controller.setRange({ tier: '1h', start: 10, end: 90 })
  expect(host.batches.at(-1)).toEqual([{ op: 'set', path: ['range'], value: { tier: '1h', start: 10, end: 90 } }])
  controller.dispose()
})

it('keeps the draft and reports failure when the Host refuses a write', async () => {
  const host = stubForm({ preset: 'overview', widgets: [], range: RANGE })
  const controller = new CostLayoutController(host.form)
  host.refuse(true)
  await controller.remove('by-model')
  const refused = controller.getSnapshot()
  expect(refused.failed).toBe(true)
  expect(refused.draft?.widgets.some(widget => widget.id === 'by-model')).toBe(false)
  expect(refused.host.preset).toBe('overview')
  controller.discardDraft()
  expect(controller.getSnapshot().draft).toBeUndefined()
  expect(controller.getSnapshot().failed).toBe(false)
  expect(controller.getSnapshot().layout.preset).toBe('overview')
  controller.dispose()
})

it('replaces the whole layout when a preset is applied', async () => {
  const host = stubForm({ preset: 'custom', widgets: [{ id: 'by-model', size: 'M' }], range: RANGE })
  const controller = new CostLayoutController(host.form)
  await controller.applyPreset('time')
  expect(controller.getSnapshot().layout.widgets).toEqual(presetPlacements('time'))
  expect(host.batches.at(-1)).toEqual([
    { op: 'set', path: ['preset'], value: 'time' },
    { op: 'set', path: ['widgets'], value: presetPlacements('time')?.map(widget => ({ id: widget.id, size: widget.size })) },
  ])
  controller.dispose()
})
