// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendingState } from '../src/client/spending-controller.ts'
import { SessionSpending } from '../src/client/SessionSpending.tsx'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

it('shows partial costs and enabled spending windows in the main conversation footer', () => {
  const sessionId = SessionId('cost-test')
  const session = createSnapshotStore({ sessionId, running: false, blank: false, pendingSubmissions: [],
    removed: false, subagent: null, openState: 'open' as const, openError: null, hasMore: false, loadingOlder: false,
    promptError: null, lastAgentError: null, promptAttempted: true, awaitingFirstTurn: false })
  const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: {
    preferences: { enabledPeriods: ['5h', '7d'], autoResume: false, limits: { '15m': 5, '1h': 15, '5h': 50, '1d': 100, '7d': 500, '30d': 2000 } },
    paused: false, pending: 0, waiting: 0, pausedSessions: [], nextExpiry: null, updatedAt: 0,
    windows: [
      { period: '15m', enabled: false, limit: 5, spent: 5, reserved: 0, remaining: 0, uncertain: 0 },
      { period: '5h', enabled: true, limit: 50, spent: 49, reserved: 0, remaining: 1, uncertain: 0 },
      { period: '7d', enabled: true, limit: 500, spent: 50, reserved: 0, remaining: 450, uncertain: 0 },
    ],
  } })
  const cost = { total: 0.22, requests: 1, unpricedRequests: 0, points: [{ time: 1000, total: 0.22 }] }
  const props = { sessionId, useSession: bindSnapshotSelector(session), useSpending: bindSnapshotSelector(state),
    useProjection: () => undefined,
    useSessions: bindSnapshotSelector(createSnapshotStore({ ids: [], byId: {}, phase: 'ready' as const, projectionsBySession: {} })),
    useResource: () => ({ status: 'ready', value: cost }),
    t: makeTranslate(en),
  } as Parameters<typeof SessionSpending>[0]
  const view = render(<SessionSpending {...props} />)
  expect(screen.getByRole('button', { name: 'Conversation cost: ￥0.22' })).toBeTruthy()
  cost.requests++
  cost.unpricedRequests++
  view.rerender(<SessionSpending {...props} />)
  const partial = screen.getByRole('button', { name: 'Conversation cost: ≥ ￥0.22' })
  fireEvent.click(partial)
  const details = within(screen.getByRole('dialog', { name: 'Conversation cost' }))
  const openTotal = details.getByText('≥ ￥0.22')
  cost.total = 0.25
  cost.points.push({ time: 2000, total: 0.25 })
  cost.unpricedRequests = 0
  view.rerender(<SessionSpending {...props} />)
  expect(openTotal.textContent).toBe('￥0.25')
  fireEvent.click(screen.getByRole('button', { name: 'Conversation cost: ￥0.25' }))
  fireEvent.click(screen.getByRole('button', { name: 'Spending limits: 5h 98%' }))
  expect(screen.getAllByRole('progressbar')).toHaveLength(2)
  expect(screen.queryByRole('progressbar', { name: '15 minutes' })).toBeNull()
  act(() => {
    const data = state.getSnapshot().data!
    state.set({ ...state.getSnapshot(), data: { ...data,
      preferences: { ...data.preferences, enabledPeriods: [] }, windows: data.windows.map(window => ({ ...window, enabled: false })),
    } })
  })
  expect(screen.getByRole('button', { name: 'Spending limits: Off' })).toBeTruthy()
  expect(screen.queryAllByRole('progressbar')).toHaveLength(0)
})

it('keeps the last amount while a refreshed address loads and clears it for another Session', () => {
  const sessionId = SessionId('cost-retained')
  const session = createSnapshotStore({ sessionId, running: false, blank: false, pendingSubmissions: [],
    removed: false, subagent: null, openState: 'open' as const, openError: null, hasMore: false, loadingOlder: false,
    promptError: null, lastAgentError: null, promptAttempted: true, awaitingFirstTurn: false })
  const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
  const cost = { total: 0.22, requests: 1, unpricedRequests: 0, points: [{ time: 1000, total: 0.22 }] }
  const base = { useSession: bindSnapshotSelector(session), useSpending: bindSnapshotSelector(state), useProjection: () => undefined,
    useSessions: bindSnapshotSelector(createSnapshotStore({ ids: [], byId: {}, phase: 'ready' as const, projectionsBySession: {} })),
    t: makeTranslate(en) }
  // The whole object is asserted once: the resource hook is generic, and each
  // case supplies one concrete session-cost frame.
  const viewFor = (id: ReturnType<typeof SessionId>, snapshot: { status: 'live' | 'loading'; value: typeof cost | undefined }) =>
    ({ ...base, sessionId: id, useResource: () => ({ failure: undefined, ...snapshot }) }) as Parameters<typeof SessionSpending>[0]
  const view = render(<SessionSpending {...viewFor(sessionId, { status: 'live', value: cost })} />)
  expect(screen.getByRole('button', { name: 'Conversation cost: ￥0.22' })).toBeTruthy()
  // A billing change reopens the resource under a new address; its first frame is absent.
  view.rerender(<SessionSpending {...viewFor(sessionId, { status: 'loading', value: undefined })} />)
  expect(screen.queryByRole('button', { name: 'Conversation cost: —' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Conversation cost: ￥0.22' })).toBeTruthy()
  view.rerender(<SessionSpending {...viewFor(sessionId, { status: 'live', value: { ...cost, total: 0.31, requests: 2 } })} />)
  expect(screen.getByRole('button', { name: 'Conversation cost: ￥0.31' })).toBeTruthy()
  // Another Session must never inherit the previous cost.
  view.rerender(<SessionSpending {...viewFor(SessionId('cost-other'), { status: 'loading', value: undefined })} />)
  expect(screen.getByRole('button', { name: 'Conversation cost: —' })).toBeTruthy()
})

it('bills a side conversation to the conversation it was opened from', () => {
  const sideId = SessionId('cost-side-child')
  const parentId = SessionId('cost-side-parent')
  const session = createSnapshotStore({ sessionId: sideId, running: false, blank: false, pendingSubmissions: [],
    removed: false, subagent: null, openState: 'open' as const, openError: null, hasMore: false, loadingOlder: false,
    promptError: null, lastAgentError: null, promptAttempted: true, awaitingFirstTurn: false })
  const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
  const cost = { total: 0.07, requests: 1, unpricedRequests: 0, points: [{ time: 1000, total: 0.07 }] }
  // The side conversation is listed under its parent, which is whose bill it shares.
  const listing = createSnapshotStore({ ids: [sideId], byId: { [sideId]: { id: sideId, parentId, origin: 'side' as const } },
    phase: 'ready' as const, projectionsBySession: {} })
  const addresses: string[] = []
  const props = { sessionId: sideId, useSession: bindSnapshotSelector(session), useSpending: bindSnapshotSelector(state),
    useProjection: () => undefined, useSessions: bindSnapshotSelector(listing),
    useResource: (address: string) => { addresses.push(address); return { status: 'live' as const, value: cost } },
    t: makeTranslate(en),
  } as Parameters<typeof SessionSpending>[0]
  render(<SessionSpending {...props} occurrence="main" />)
  expect(addresses.every(address => address.startsWith(`dsh-resource://session-cost/${parentId}`))).toBe(true)
  expect(screen.getByRole('button', { name: 'Conversation cost: ￥0.07' })).toBeTruthy()
})

it('fetches the parent bill even while a side conversation itself is still blank', () => {
  const sideId = SessionId('cost-blank-side')
  const parentId = SessionId('cost-blank-parent')
  const session = createSnapshotStore({ sessionId: sideId, running: false, blank: true, pendingSubmissions: [],
    removed: false, subagent: null, openState: 'open' as const, openError: null, hasMore: false, loadingOlder: false,
    promptError: null, lastAgentError: null, promptAttempted: false, awaitingFirstTurn: false })
  const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
  const cost = { total: 0.19, requests: 2, unpricedRequests: 0, points: [{ time: 1000, total: 0.19 }] }
  const listing = createSnapshotStore({ ids: [sideId], byId: { [sideId]: { id: sideId, parentId, origin: 'side' as const } },
    phase: 'ready' as const, projectionsBySession: {} })
  const addresses: string[] = []
  const props = { sessionId: sideId, useSession: bindSnapshotSelector(session), useSpending: bindSnapshotSelector(state),
    useProjection: () => undefined, useSessions: bindSnapshotSelector(listing),
    useResource: (address: string) => { addresses.push(address); return { status: 'live' as const, value: address ? cost : undefined } },
    t: makeTranslate(en),
  } as Parameters<typeof SessionSpending>[0]
  render(<SessionSpending {...props} occurrence="main" />)
  expect(addresses).toHaveLength(1)
  expect(addresses[0]).toMatch(new RegExp(`^dsh-resource://session-cost/${parentId}`))
  expect(screen.getByRole('button', { name: 'Conversation cost: ￥0.19' })).toBeTruthy()
})

it('keeps every reading out of a side conversation composer', () => {
  const cost = { total: 0.04, requests: 1, unpricedRequests: 0, points: [{ time: 1000, total: 0.04 }] }
  const props = { sessionId: SessionId('cost-side'), useSession: bindSnapshotSelector(createSnapshotStore({ blank: false, running: false })),
    useSpending: bindSnapshotSelector(createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: {
      preferences: { enabledPeriods: [], autoResume: false, limits: { '15m': 5, '1h': 15, '5h': 50, '1d': 100, '7d': 500, '30d': 2000 } },
      paused: false, pending: 0, waiting: 0, pausedSessions: [], nextExpiry: null, updatedAt: 0, windows: [],
    } })),
    useProjection: () => undefined,
    useSessions: bindSnapshotSelector(createSnapshotStore({ ids: [], byId: {}, phase: 'ready' as const, projectionsBySession: {} })),
    useResource: () => ({ status: 'live' as const, value: cost, failure: undefined }), t: makeTranslate(en),
  } as Parameters<typeof SessionSpending>[0]
  const view = render(<SessionSpending {...props} occurrence="embedded" footer />)
  // A side conversation shares its parent's bill, and that conversation's own
  // footer already reports it; the side composer shows neither reading.
  expect(screen.queryByRole('button', { name: /^(Conversation cost|Spending limits):/u })).toBeNull()
  // Every other embedded occurrence keeps the readings out of its composer.
  view.rerender(<SessionSpending {...props} occurrence="embedded" />)
  expect(screen.queryByRole('button', { name: /^(Conversation cost|Spending limits):/u })).toBeNull()
  view.rerender(<SessionSpending {...props} occurrence="main" />)
  expect(screen.getByRole('button', { name: 'Conversation cost: ￥0.04' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Spending limits: Off' })).toBeTruthy()
})

it('refreshes the parent footer when a quick-question child updates, while ignoring lookalike session ids', () => {
  const parentId = SessionId('cost-btw-parent')
  const quickId = SessionId('session-btw-0f8fad5b-d9cb-469f-a165-70867728950e')
  const lookalikeId = SessionId('session-btw-notes')
  const session = createSnapshotStore({ sessionId: parentId, running: false, blank: false, pendingSubmissions: [],
    removed: false, subagent: null, openState: 'open' as const, openError: null, hasMore: false, loadingOlder: false,
    promptError: null, lastAgentError: null, promptAttempted: true, awaitingFirstTurn: false })
  const state = createSnapshotStore<SpendingState>({ failed: false, saving: false, toast: null, data: undefined })
  const listing = createSnapshotStore({
    ids: [parentId, quickId, lookalikeId],
    byId: {
      [parentId]: { id: parentId, projectionValues: { sessionSpendRevision: 1 } },
      [quickId]: { id: quickId, parentId, projectionValues: { sessionSpendRevision: 1 } },
      [lookalikeId]: { id: lookalikeId, parentId, projectionValues: { sessionSpendRevision: 1 } },
    },
    phase: 'ready' as const, projectionsBySession: {},
  })
  const addresses: string[] = []
  const cost = { total: 0.12, requests: 2, unpricedRequests: 0, points: [{ time: 1000, total: 0.12 }] }
  const props = { sessionId: parentId, useSession: bindSnapshotSelector(session), useSpending: bindSnapshotSelector(state),
    useProjection: () => 1, useSessions: bindSnapshotSelector(listing),
    useResource: (address: string) => { addresses.push(address); return { status: 'live' as const, value: cost } },
    t: makeTranslate(en),
  } as Parameters<typeof SessionSpending>[0]
  render(<SessionSpending {...props} occurrence="main" />)
  const initial = addresses.at(-1)!
  act(() => {
    listing.set({
      ...listing.getSnapshot(),
      byId: {
        ...listing.getSnapshot().byId,
        [lookalikeId]: { id: lookalikeId, parentId, projectionValues: { sessionSpendRevision: 9 } },
      },
    })
  })
  expect(addresses.at(-1)).toBe(initial)
  act(() => {
    listing.set({
      ...listing.getSnapshot(),
      byId: {
        ...listing.getSnapshot().byId,
        [quickId]: { id: quickId, parentId, projectionValues: { sessionSpendRevision: 2 } },
      },
    })
  })
  expect(addresses.at(-1)).not.toBe(initial)
  expect(addresses.at(-1)).toContain(encodeURIComponent(quickId))
})
