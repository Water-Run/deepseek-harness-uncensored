// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendRequest, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'
import type { SpendingState } from '../src/client/spending-controller.ts'
import { SessionCosts } from '../src/client/Costs.tsx'
import { costCsv, type Charge } from '../src/client/cost-report.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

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
    useResource: (address: string) => ({ status: data ? 'live' : 'loading', failure: undefined,
      value: address.startsWith('dsh-resource://cost-history/') ? data : undefined }),
  }) as Parameters<typeof SessionCosts>[0]

  const view = render(<SessionCosts {...props(10_000, charges(10_000))} />)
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

  const turns = () => within(screen.getByRole('region', { name: t('cost.turns') }))
  expect(turns().getAllByRole('row')).toHaveLength(61)
  expect(turns().getByRole('cell', { name: '3335' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: t('cost.turns') + ' · ' + t('cost.prev') }))
  expect(turns().getByRole('cell', { name: '3275' })).toBeTruthy()
  expect(turns().queryByRole('cell', { name: '3335' })).toBeNull()
  view.rerender(<SessionCosts {...props(10_004, charges(10_004))} />)
  expect(turns().getAllByRole('row')).toHaveLength(61)
  expect(within(screen.getByRole('table', { name: t('cost.details') })).getAllByRole('row')).toHaveLength(26)
  fireEvent.click(screen.getByRole('button', { name: t('cost.export') }))
  const lines = csv.trimEnd().split('\r\n')
  expect(lines).toHaveLength(10_005)
  expect(lines[1]).toContain('"long-conversation",10003,3335,2,')
  expect(lines.at(-1)).toContain('"long-conversation",0,1,1,')
})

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
    useResource: (address: string) => ({ status: 'live', failure: undefined, value: address.startsWith('dsh-resource://cost-history/') ? sample : undefined }),
  } as Parameters<typeof SessionCosts>[0]
  render(<SessionCosts {...props} />)
  const details = () => within(screen.getByRole('table', { name: t('cost.details') })).getAllByRole('row').length - 1
  const chip = screen.getByRole('button', { name: t('cost.btw') })
  const tile = screen.getByRole('button', { name: new RegExp(`^${t('cost.btw')} /btw`, 'u') })
  expect(details()).toBe(6)
  fireEvent.click(tile)
  expect([tile, chip].map(node => node.getAttribute('aria-pressed'))).toEqual(['true', 'true'])
  expect(details()).toBe(2)
  expect(screen.getByRole('status').textContent).toContain('2 of 6')
  fireEvent.click(screen.getByRole('button', { name: t('cost.export') }))
  expect(saved.map(row => [row.sessionId, row.origin])).toEqual([[quick, 'btw'], [quick, 'btw']])
  fireEvent.click(screen.getByRole('button', { name: t('cost.clearFilter') }))
  expect([tile, chip].map(node => node.getAttribute('aria-pressed'))).toEqual(['false', 'false'])
  expect(details()).toBe(6)

  const scroll = vi.fn()
  Element.prototype.scrollIntoView = scroll
  fireEvent.click(within(screen.getByRole('navigation', { name: t('cost.jump') })).getByRole('button', { name: t('cost.details') }))
  expect(scroll.mock.contexts).toEqual([document.activeElement])
  expect(document.activeElement?.getAttribute('aria-label')).toBe(t('cost.details'))
})

it('ignores unrelated session revisions and coalesces active-turn cost-history refetches', () => {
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
    view.rerender(<SessionCosts {...props(3)} />)
    expect(historyAddresses.at(-1)).toBe(initialAddress)

    // Finishing the turn flushes immediately without waiting for the debounce timer.
    act(() => { session.set({ sessionId, running: false }) })
    expect(historyAddresses.at(-1)).not.toBe(initialAddress)
  } finally {
    vi.useRealTimers()
  }
})
