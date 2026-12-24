// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendRequest, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'
import type { SpendingState } from '../src/client/spending-controller.ts'
import type { CostLayoutSnapshot } from '../src/client/cost-layout.ts'
import { CostLedgerStore, type CostScope, type CostWindow } from '../src/client/cost-ledger.ts'
import { SessionCosts } from '../src/client/Costs.tsx'
import { costCsv, type Charge } from '../src/client/cost-report.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

// One shared layout: the whole conversation is sampled until a test narrows it.
const whole = { preset: 'overview' as const, widgets: [], range: { tier: 'all', start: 0, end: 100 } }
const layout = createSnapshotStore<CostLayoutSnapshot>({
  status: 'ready', layout: whole, host: whole, draft: undefined, failed: false, writable: true,
})
const ledger = new CostLedgerStore()
const ledgerProps = {
  useLedger: bindSnapshotSelector(ledger),
  ledgerIndex: (window: CostWindow, scope?: CostScope) => ledger.index(window, scope),
  feedLedger: () => {},
}
const layoutWrites = {
  preset: () => Promise.resolve(true),
  widgets: () => Promise.resolve(true),
  range: () => Promise.resolve(true),
  discard: () => {},
}

const sessionId = SessionId('long-conversation')
function charges(count: number) {
  const series: SpendSeries[] = []
  for (let start = 0; start < count; start += 500) {
    const requests: SpendRequest[] = Array.from({ length: Math.min(500, count - start) }, (_, i) => {
      const seq = start + i
      const input = 40 + seq % 2000
      const output = 8 + seq % 512
      const cacheRead = seq % 4 * 200
      const priced = seq % 97 !== 0
      return {
        seq, time: 1_700_000_000_000 + seq * 120_000, kind: seq % 31 === 0 ? 'summary' : seq % 13 === 0 ? 'retry' : 'answer',
        turn: Math.floor(seq / 3) + 1, step: seq % 3 + 1, input, output, cacheRead, cacheWrite: 0,
        provider: priced ? 'service' : 'other', model: priced ? 'model' : 'unknown',
        durationMs: 1024 + seq % 100, firstTokenMs: 80, searches: 0,
        cost: priced ? input + output + cacheRead : null,
        parts: priced ? { input, output, cacheRead, cacheWrite: 0, search: 0 } : null,
      }
    })
    series.push({ sessionId, billingId: sessionId, requests })
  }
  return { series, unavailable: [] }
}

it('keeps complete totals and CSV rows across refreshed, paged histories', () => {
  const t = makeTranslate(en)
  const session = createSnapshotStore({ sessionId, running: false })
  const listing = createSnapshotStore({ ids: [sessionId], byId: { [sessionId]: { id: sessionId, displayTitle: 'History' } } })
  const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
  let csv = ''
  const saveCsv = async (rows: Charge[]) => { csv = costCsv(rows) }
  // Only the owner history is available on this fixture's resource hook.
  const props = (revision: number, data: ReturnType<typeof charges> | undefined) => ({
    t, sessionId, saveCsv, useProjection: () => revision,
    useSession: bindSnapshotSelector(session), useSessions: bindSnapshotSelector(listing),
    useSpending: bindSnapshotSelector(state), useWallet: () => undefined,
    useLayout: bindSnapshotSelector(layout), layoutWrites, ...ledgerProps,
    useResource: (address: string) => ({ status: data ? 'live' : 'loading', failure: undefined,
      value: address.startsWith('dsh-resource://cost-history/') ? data : undefined }),
  }) as Parameters<typeof SessionCosts>[0]

  const view = render(<SessionCosts {...props(10_000, charges(10_000))} />)
  // Primary ledger lands on turns; inspect paging and exact batch totals, then switch to Analysis for the cumulative slider.
  const turnsRegion = () => within(screen.getByRole('region', { name: t('cost.details') }))
  expect(turnsRegion().getAllByRole('button', { expanded: false })).toHaveLength(25)
  fireEvent.click(screen.getByRole('tab', { name: t('cost.viewAnalysis') }))
  const cumulative = () => screen.getByRole('slider', { name: t('cost.cumulative') }).getAttribute('aria-valuetext')
  expect(cumulative()).toContain('¥15.83116')
  for (const count of [10_001, 10_002, 10_003]) {
    const previous = cumulative()
    view.rerender(<SessionCosts {...props(count, undefined)} />)
    expect(cumulative()).toBe(previous)
    view.rerender(<SessionCosts {...props(count, charges(count))} />)
    expect(cumulative()).not.toBe(previous)
  }
  expect(cumulative()).toContain('¥15.832726')

  fireEvent.click(screen.getByRole('tab', { name: t('cost.viewLedger') }))
  fireEvent.click(screen.getByRole('button', { name: t('cost.byRequest') }))
  view.rerender(<SessionCosts {...props(10_004, charges(10_004))} />)
  expect(within(screen.getByRole('table', { name: t('cost.details') })).getAllByRole('row')).toHaveLength(26)
  fireEvent.click(screen.getByRole('button', { name: t('cost.export') }))
  const lines = csv.trimEnd().split('\r\n')
  expect(lines).toHaveLength(10_005)
  expect(lines[1]).toContain('"long-conversation",10003,3335,2,')
  expect(lines.at(-1)).toContain('"long-conversation",0,1,1,')
}, 60_000)

it('keeps tiles, table filters and the export on one selection', () => {
  const t = makeTranslate(en)
  const quick = SessionId('session-btw-0f8fad5b-d9cb-469f-a165-70867728950e')
  const sample = charges(4)
  sample.series.push({ ...sample.series[0]!, sessionId: quick, origin: 'btw', requests: sample.series[0]!.requests.slice(1, 3) })
  const listing = createSnapshotStore({ ids: [sessionId], byId: { [sessionId]: { id: sessionId, displayTitle: 'History' } } })
  const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
  let saved: Charge[] = []
  const props = {
    t, sessionId, saveCsv: async (rows: Charge[]) => { saved = rows }, useProjection: () => 1,
    useSession: bindSnapshotSelector(createSnapshotStore({ sessionId, running: false })), useSessions: bindSnapshotSelector(listing),
    useSpending: bindSnapshotSelector(state), useWallet: () => undefined,
    useLayout: bindSnapshotSelector(layout), layoutWrites, ...ledgerProps,
    useResource: (address: string) => ({ status: 'live', failure: undefined, value: address.startsWith('dsh-resource://cost-history/') ? sample : undefined }),
  } as Parameters<typeof SessionCosts>[0]
  render(<SessionCosts {...props} />)
  fireEvent.click(screen.getByRole('tab', { name: t('cost.viewAnalysis') }))
  const tile = screen.getByRole('button', { name: new RegExp(`^${t('cost.btw')} /btw`, 'u') })
  fireEvent.click(tile)
  expect(tile.getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('status').textContent).toContain('2 of 6')
  fireEvent.click(screen.getByRole('button', { name: t('cost.viewDetails') }))
  expect(screen.getByRole('tab', { name: t('cost.viewLedger') }).getAttribute('aria-selected')).toBe('true')
  const chip = screen.getByRole('button', { name: t('cost.btw') })
  expect(chip.getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: t('cost.byRequest') }))
  const details = () => within(screen.getByRole('table', { name: t('cost.details') })).getAllByRole('row').length - 1
  expect(details()).toBe(2)
  fireEvent.click(screen.getByRole('button', { name: t('cost.export') }))
  expect(saved.map(row => [row.sessionId, row.origin])).toEqual([[quick, 'btw'], [quick, 'btw']])
  fireEvent.click(screen.getByRole('button', { name: t('cost.clearFilter') }))
  expect(chip.getAttribute('aria-pressed')).toBe('false')
  expect(details()).toBe(6)
})

it('ignores unrelated session revisions, throttles active turns without starving, and flushes on completion', () => {
  vi.useFakeTimers()
  try {
    const t = makeTranslate(en)
    const otherId = SessionId('unrelated-session')
    const session = createSnapshotStore({ sessionId, running: true })
    const listing = createSnapshotStore({
      ids: [sessionId, otherId],
      byId: {
        [sessionId]: { id: sessionId, displayTitle: 'Active', projectionValues: { sessionSpendRevision: 1 } },
        [otherId]: { id: otherId, displayTitle: 'Other', projectionValues: { sessionSpendRevision: 1 } },
      },
    })
    const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
    const historyAddresses: string[] = []
    const sample = charges(2)
    const props = (revision: number) => ({
      t, sessionId, saveCsv: async () => {}, useProjection: () => revision,
      useSession: bindSnapshotSelector(session), useSessions: bindSnapshotSelector(listing),
      useSpending: bindSnapshotSelector(state), useWallet: () => undefined,
      useLayout: bindSnapshotSelector(layout), layoutWrites, ...ledgerProps,
      useResource: (address: string) => {
        if (address.startsWith('dsh-resource://cost-history/')) historyAddresses.push(address)
        return { status: 'live' as const, failure: undefined, value: address.startsWith('dsh-resource://cost-history/') ? sample : undefined }
      },
    }) as Parameters<typeof SessionCosts>[0]

    const view = render(<SessionCosts {...props(1)} />)
    const initialAddress = historyAddresses.at(-1)!
    expect(initialAddress).not.toContain(otherId)

    // Unrelated session activity must not churn the current conversation's cost-history address.
    act(() => {
      listing.set({
        ids: [sessionId, otherId],
        byId: {
          [sessionId]: { id: sessionId, displayTitle: 'Active', projectionValues: { sessionSpendRevision: 1 } },
          [otherId]: { id: otherId, displayTitle: 'Other', projectionValues: { sessionSpendRevision: 99 } },
        },
      })
    })
    expect(historyAddresses.at(-1)).toBe(initialAddress)

    // Active-turn bursts coalesce instead of changing the address on every intermediate step.
    view.rerender(<SessionCosts {...props(2)} />)
    act(() => { vi.advanceTimersByTime(900) })
    view.rerender(<SessionCosts {...props(3)} />)
    expect(historyAddresses.at(-1)).toBe(initialAddress)

    // Deadline throttle fires without being reset by intermediate bursts.
    act(() => { vi.advanceTimersByTime(600) })
    const throttledAddress = historyAddresses.at(-1)!
    expect(throttledAddress).not.toBe(initialAddress)

    // Finishing the turn flushes immediately without waiting for the next interval.
    view.rerender(<SessionCosts {...props(4)} />)
    expect(historyAddresses.at(-1)).toBe(throttledAddress)
    act(() => { session.set({ sessionId, running: false }) })
    expect(historyAddresses.at(-1)).not.toBe(throttledAddress)
  } finally {
    vi.useRealTimers()
  }
})
