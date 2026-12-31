/** Client-owned cost panel layout: namespace normalization, pure edits and the write queue over the `costs` namespace. @module */
import type { CostLayout, CostRangePreference, CostWidgetPlacement } from '@deepseek-ai/dsh-costs/types'
import type { SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import {
  costWidget, isCostPresetId, isCostWidgetId, normalizeWidgetSize, presetPlacements, type CostPresetId,
} from './cost-widgets.ts'
import { isCostTierId } from './cost-window.ts'

/** Layout every reader of the panel sees: a named preset's placements, or the user's own. */
export interface CostLayoutState {
  /** Preset the layout follows; `custom` once the user edits the placement list. */
  readonly preset: CostPresetId
  /** Placed widgets in display order. */
  readonly widgets: readonly CostWidgetPlacement[]
  /** Time-bar selection. */
  readonly range: CostRangePreference
}

/** What the panel renders, and what a refused write left behind. */
export interface CostLayoutSnapshot {
  /** `loading` until the namespace answers, `unavailable` when the Host does not serve it. */
  readonly status: 'loading' | 'ready' | 'unavailable'
  /** Effective layout: the local draft while one stands, otherwise the Host's. */
  readonly layout: CostLayoutState
  /** Layout the Host last served. */
  readonly host: CostLayoutState
  /** Local layout kept after a refused write; undefined while none stands. */
  readonly draft: CostLayoutState | undefined
  /** Whether the last write was refused. */
  readonly failed: boolean
  /** Whether the Host document accepts writes. */
  readonly writable: boolean
}

/** Range a namespace that has not answered yet samples. */
const DEFAULT_RANGE: CostRangePreference = { tier: 'all', start: 0, end: 100 }

function defaultLayout(): CostLayoutState {
  return { preset: 'overview', widgets: presetPlacements('overview') ?? [], range: DEFAULT_RANGE }
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

function normalizeRange(value: CostRangePreference | undefined): CostRangePreference {
  const tier = value !== undefined && isCostTierId(value.tier) ? value.tier : DEFAULT_RANGE.tier
  // A window always keeps at least one percent, and stays inside the Host's whole-percent bounds.
  const start = Math.min(clampPercent(value?.start ?? DEFAULT_RANGE.start), 99)
  const end = Math.min(100, Math.max(start + 1, clampPercent(value?.end ?? DEFAULT_RANGE.end)))
  return { tier, start, end }
}

function normalizePlacements(value: readonly CostWidgetPlacement[] | undefined): readonly CostWidgetPlacement[] {
  const seen = new Set<string>()
  const widgets: CostWidgetPlacement[] = []
  for (const placement of value ?? []) {
    if (!isCostWidgetId(placement.id) || seen.has(placement.id)) continue
    seen.add(placement.id)
    widgets.push({ id: placement.id, size: normalizeWidgetSize(placement.id, placement.size) })
  }
  return widgets
}

/**
 * Normalize one namespace section into the layout this client renders.
 * @param value - section the Host served, or undefined before the first answer.
 * @returns a layout whose named preset is authoritative unless it is `custom`.
 */
export function normalizeLayout(value: CostLayout | undefined): CostLayoutState {
  const stored = normalizePlacements(value?.widgets)
  const preset: CostPresetId = value !== undefined && isCostPresetId(value.preset)
    ? value.preset
    : (stored.length > 0 ? 'custom' : 'overview')
  const widgets = preset === 'custom' ? stored : (presetPlacements(preset) ?? stored)
  return { preset, widgets, range: normalizeRange(value?.range) }
}

/**
 * Compare two placement lists by identity, order and tier.
 * @param left - one placement list.
 * @param right - the other placement list.
 * @returns whether both place the same widgets in the same order at the same tiers.
 */
export function samePlacements(left: readonly CostWidgetPlacement[], right: readonly CostWidgetPlacement[]): boolean {
  return left.length === right.length && left.every((widget, index) => {
    const other = right[index]
    return other !== undefined && other.id === widget.id && other.size === widget.size
  })
}

function sameRange(left: CostRangePreference, right: CostRangePreference): boolean {
  return left.tier === right.tier && left.start === right.start && left.end === right.end
}

function sameLayout(left: CostLayoutState, right: CostLayoutState): boolean {
  return left.preset === right.preset && samePlacements(left.widgets, right.widgets) && sameRange(left.range, right.range)
}

/**
 * Move one widget to another index.
 * @param widgets - current placements.
 * @param id - widget to move.
 * @param toIndex - target index among the placements without the moved widget.
 * @returns the reordered placements, or the input when the widget is absent.
 */
export function movePlacement(widgets: readonly CostWidgetPlacement[], id: string, toIndex: number): readonly CostWidgetPlacement[] {
  const moved = widgets.find(widget => widget.id === id)
  if (moved === undefined) return widgets
  const rest = widgets.filter(widget => widget.id !== id)
  const index = Math.min(Math.max(0, Math.round(toIndex)), rest.length)
  return [...rest.slice(0, index), moved, ...rest.slice(index)]
}

/**
 * Place one widget at its default tier.
 * @param widgets - current placements.
 * @param id - widget to add.
 * @param index - position to insert at; the end when omitted.
 * @returns the placements with the widget added, or the input when it is unknown or already placed.
 */
export function addPlacement(widgets: readonly CostWidgetPlacement[], id: string, index?: number): readonly CostWidgetPlacement[] {
  const meta = costWidget(id)
  if (meta === undefined || widgets.some(widget => widget.id === id)) return widgets
  const at = index === undefined ? widgets.length : Math.min(Math.max(0, Math.round(index)), widgets.length)
  return [...widgets.slice(0, at), { id, size: meta.defaultSize }, ...widgets.slice(at)]
}

/**
 * Drop one widget from the placement list.
 * @param widgets - current placements.
 * @param id - widget to remove.
 * @returns the placements without that widget.
 */
export function removePlacement(widgets: readonly CostWidgetPlacement[], id: string): readonly CostWidgetPlacement[] {
  return widgets.filter(widget => widget.id !== id)
}

/**
 * Change one widget's size tier.
 * @param widgets - current placements.
 * @param id - widget to resize.
 * @param size - requested tier; falls back to the widget's default when unsupported.
 * @returns the placements with that widget resized.
 */
export function resizePlacement(widgets: readonly CostWidgetPlacement[], id: string, size: string): readonly CostWidgetPlacement[] {
  const tier = normalizeWidgetSize(id, size)
  return widgets.map(widget => (widget.id === id ? { id: widget.id, size: tier } : widget))
}

/** Write queue and draft keeping for the `costs` namespace. */
export class CostLayoutController {
  private readonly store: SnapshotStore<CostLayoutSnapshot>
  private readonly unsubscribe: () => void
  private base: CostLayoutState = defaultLayout()
  private queued: CostLayoutState | undefined
  private writing = false
  private tail: Promise<boolean> = Promise.resolve(true)

  /**
   * @param form - accepted values and writes of the `costs` namespace.
   */
  constructor(private readonly form: ConfigForm<CostLayout>) {
    this.store = createSnapshotStore<CostLayoutSnapshot>({
      status: 'loading', layout: this.base, host: this.base, draft: undefined, failed: false, writable: false,
    })
    this.unsubscribe = form.subscribe(() => { this.sync() })
    this.sync()
  }

  /**
   * Read the current layout snapshot.
   * @returns the current snapshot, stable until the next change.
   */
  getSnapshot(): CostLayoutSnapshot {
    return this.store.getSnapshot()
  }

  /**
   * Observe snapshot replacements.
   * @param listener - invoked after each snapshot change.
   * @returns the disposer removing this listener.
   */
  subscribe(listener: () => void): () => void {
    return this.store.subscribe(listener)
  }

  /**
   * Follow one named preset, replacing the whole placement list.
   * @param id - preset to follow; `custom` keeps the current placements.
   * @returns whether the Host accepted the layout.
   */
  applyPreset(id: CostPresetId): Promise<boolean> {
    const widgets = presetPlacements(id)
    if (widgets === undefined) return Promise.resolve(true)
    return this.commit({ ...this.current(), preset: id, widgets })
  }

  /**
   * Replace the placement list and mark the layout custom.
   * @param widgets - placements in display order.
   * @returns whether the Host accepted the layout.
   */
  setWidgets(widgets: readonly CostWidgetPlacement[]): Promise<boolean> {
    return this.commit({ ...this.current(), preset: 'custom', widgets: normalizePlacements(widgets) })
  }

  /**
   * Place one widget at its default tier.
   * @param id - widget to place.
   * @param index - position to insert at; the end when omitted.
   * @returns whether the Host accepted the layout.
   */
  add(id: string, index?: number): Promise<boolean> {
    return this.setWidgets(addPlacement(this.current().widgets, id, index))
  }

  /**
   * Remove one widget from the grid.
   * @param id - widget to remove.
   * @returns whether the Host accepted the layout.
   */
  remove(id: string): Promise<boolean> {
    return this.setWidgets(removePlacement(this.current().widgets, id))
  }

  /**
   * Move one widget to another index.
   * @param id - widget to move.
   * @param toIndex - target index among the placements without the moved widget.
   * @returns whether the Host accepted the layout.
   */
  move(id: string, toIndex: number): Promise<boolean> {
    return this.setWidgets(movePlacement(this.current().widgets, id, toIndex))
  }

  /**
   * Resize one widget.
   * @param id - widget to resize.
   * @param size - requested tier.
   * @returns whether the Host accepted the layout.
   */
  resize(id: string, size: string): Promise<boolean> {
    return this.setWidgets(resizePlacement(this.current().widgets, id, size))
  }

  /**
   * Select the sampling window every widget and the stream read.
   * @param range - tier and whole percentages to sample.
   * @returns whether the Host accepted the range.
   */
  setRange(range: CostRangePreference): Promise<boolean> {
    return this.commit({ ...this.current(), range: normalizeRange(range) })
  }

  /** Drop the local draft and show the Host's layout again. */
  discardDraft(): void {
    this.queued = undefined
    this.publish({ draft: undefined, failed: false, layout: this.store.getSnapshot().host })
  }

  /** Stop following the namespace. */
  dispose(): void {
    this.unsubscribe()
  }

  private current(): CostLayoutState {
    return this.store.getSnapshot().layout
  }

  private publish(patch: Partial<CostLayoutSnapshot>): void {
    this.store.set({ ...this.store.getSnapshot(), ...patch })
  }

  private sync(): void {
    const snapshot = this.form.getSnapshot()
    const host = normalizeLayout(snapshot.value)
    this.base = host
    const current = this.store.getSnapshot()
    const settled = current.draft !== undefined && sameLayout(current.draft, host)
    this.publish({
      status: snapshot.status,
      writable: snapshot.writable,
      host,
      draft: settled ? undefined : current.draft,
      failed: settled ? false : current.failed,
      layout: settled ? host : (current.draft ?? host),
    })
  }

  private commit(next: CostLayoutState): Promise<boolean> {
    this.publish({ draft: next, layout: next, failed: false })
    this.queued = next
    if (!this.writing) {
      this.writing = true
      this.tail = this.drain()
    }
    return this.tail
  }

  private async drain(): Promise<boolean> {
    let accepted = true
    while (this.queued !== undefined) {
      const next = this.queued
      this.queued = undefined
      accepted = await this.write(next)
      if (!accepted) {
        this.queued = undefined
        break
      }
    }
    this.writing = false
    if (!accepted) this.publish({ failed: true })
    return accepted
  }

  private async write(next: CostLayoutState): Promise<boolean> {
    const ops: SettingsPathOpView[] = []
    if (next.preset !== this.base.preset) ops.push({ op: 'set', path: ['preset'], value: next.preset })
    if (!samePlacements(next.widgets, this.base.widgets)) {
      ops.push({ op: 'set', path: ['widgets'], value: next.widgets.map(widget => ({ id: widget.id, size: widget.size })) })
    }
    if (!sameRange(next.range, this.base.range)) {
      ops.push({ op: 'set', path: ['range'], value: { tier: next.range.tier, start: next.range.start, end: next.range.end } })
    }
    if (ops.length === 0) return true
    try {
      const accepted = await this.form.mutate(ops)
      if (accepted) this.base = next
      return accepted
    } catch (_error) {
      return false
    }
  }
}
