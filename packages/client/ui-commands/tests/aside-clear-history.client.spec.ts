import { expect, it, vi } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { canClearSide, sideRunning, whenSideStopped } from '../src/client/asides/read-status.ts'

const SIDE = SessionId('side-one')

it('only offers a clear while the side generation holds a prompt', () => {
  const side = SessionId('side-one')
  expect(canClearSide(side, true)).toBe(true)
  expect(canClearSide(side, false)).toBe(false)
  expect(canClearSide(side, undefined)).toBe(false)
  expect(canClearSide(undefined, true)).toBe(false)
})

it('reads the side conversation as running from the status, then the list', () => {
  expect(sideRunning(true, undefined)).toBe(true)
  expect(sideRunning(undefined, true)).toBe(true)
  expect(sideRunning(true, false)).toBe(true)
  expect(sideRunning(false, true)).toBe(false)
  expect(sideRunning(undefined, undefined)).toBe(false)
})

function runningList(running: boolean) {
  const store = createSnapshotStore<SessionListState>({
    ids: [SIDE],
    byId: { [SIDE]: { id: SIDE, displayTitle: 'Side', running, retainedBy: {}, blank: false, updatedAt: 1 } },
    phase: 'ready',
    projectionsBySession: {},
  })
  const setRunning = (value: boolean): void => {
    store.update((draft) => {
      const existing = draft.byId[SIDE]
      if (existing !== undefined) draft.byId[SIDE] = { ...existing, running: value }
    })
  }
  return { store, setRunning }
}

it('reports an already idle side conversation as settled without waiting', async () => {
  const { store } = runningList(false)
  await expect(whenSideStopped(store, SIDE, 1_000)).resolves.toBe(true)
})

it('waits for the interrupted turn to report its stop', async () => {
  const { store, setRunning } = runningList(true)
  const settled = vi.fn()
  const waiting = whenSideStopped(store, SIDE, 1_000).then((value) => { settled(value); return value })
  await Promise.resolve()
  expect(settled).not.toHaveBeenCalled()
  setRunning(false)
  await expect(waiting).resolves.toBe(true)
  expect(settled).toHaveBeenCalledExactlyOnceWith(true)
})

it('fails the wait when the Host never reports the stop', async () => {
  const { store } = runningList(true)
  await expect(whenSideStopped(store, SIDE, 5)).resolves.toBe(false)
})
