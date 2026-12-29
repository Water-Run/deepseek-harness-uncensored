// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { SidebarAsidePanel } from '../src/client/asides/AsidePanel.tsx'

afterEach(cleanup)

const PARENT = SessionId('session-main')
const SIDE = SessionId('session-side-0')

function list(running: boolean, asked: boolean): SessionListState {
  const metadata = { blank: false, lastPromptAt: 0, side: { generation: 0, fromSeq: 0, asked, result: { seq: 9, interrupted: false } } }
  return {
    ids: [PARENT, SIDE],
    byId: {
      [PARENT]: { id: PARENT, displayTitle: 'Main', running: false, retainedBy: {}, blank: false, updatedAt: 1 },
      [SIDE]: { id: SIDE, parentId: PARENT, displayTitle: 'Side', running, retainedBy: {}, blank: false, updatedAt: 2, projectionValues: { sessionListMetadata: metadata } },
    },
    phase: 'ready',
    projectionsBySession: {},
  }
}

function bench(options: { running?: boolean; asked?: boolean; statusRunning?: boolean; interrupt?: () => Promise<string | null> } = {}) {
  const clear = vi.fn()
  const markRead = vi.fn()
  const interrupt = vi.fn(options.interrupt ?? ((): Promise<string | null> => Promise.resolve(null)))
  const running = options.running === true
  const state = list(running, options.asked !== false)
  const input = {
    sessionId: PARENT,
    t: (key: string) => key,
    useSessions: (selector: (value: SessionListState) => unknown) => selector(state),
    useSessionStatus: (selector: (statuses: Map<SessionId, { running?: boolean }>) => unknown) =>
      selector(new Map([[SIDE, { running: options.statusRunning ?? running }]])),
    useTabInfo: () => ({ tab: { contentId: SIDE, visible: true } }),
    useResource: () => ({ status: 'live', value: { reference: { sessionId: SIDE }, fromSeq: 0 } }),
    SessionProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
    renderSlot: () => null,
    markRead,
    clear,
    interrupt,
  }
  const Panel: (props: typeof input) => ReactNode = SidebarAsidePanel as never
  return {
    view: render(<Panel {...input} />),
    clear,
    interrupt,
  }
}

const CLEAR = { name: 'aside.clearHistory' } as const

it('clears an idle side conversation without asking', () => {
  const { view, clear, interrupt } = bench()
  fireEvent.click(view.getByRole('button', CLEAR))
  expect(clear).toHaveBeenCalledExactlyOnceWith(SIDE)
  expect(interrupt).not.toHaveBeenCalled()
  expect(view.queryByRole('dialog')).toBeNull()
})

it('leaves the clear button inert before the side conversation holds a prompt', () => {
  const { view, clear } = bench({ asked: false })
  const button = view.getByRole('button', CLEAR) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  fireEvent.click(button)
  expect(clear).not.toHaveBeenCalled()
  expect(view.queryByRole('dialog')).toBeNull()
})

it('asks before clearing a working side conversation and interrupts it first', async () => {
  const interruption = Promise.withResolvers<string | null>()
  const { view, clear, interrupt } = bench({ running: true, interrupt: () => interruption.promise })
  fireEvent.click(view.getByRole('button', CLEAR))
  const dialog = view.getByRole('dialog', { name: 'aside.clearRunningTitle' })
  expect(dialog.textContent).toContain('aside.clearRunningDescription')
  expect(clear).not.toHaveBeenCalled()
  fireEvent.click(view.getByRole('button', { name: 'aside.clearRunningConfirm' }))
  expect(interrupt).toHaveBeenCalledExactlyOnceWith(SIDE)
  expect(view.getByRole('status').textContent).toBe('aside.clearRunningPending')
  expect((view.getByRole('button', { name: 'aside.clearRunningConfirm' }) as HTMLButtonElement).disabled).toBe(true)
  expect(clear).not.toHaveBeenCalled()
  interruption.resolve(null)
  await waitFor(() => { expect(clear).toHaveBeenCalledExactlyOnceWith(SIDE) })
  expect(view.queryByRole('dialog')).toBeNull()
})

it('keeps the record and reports a visible failure when the interruption cannot be confirmed', async () => {
  const interruption = Promise.withResolvers<string | null>()
  const { view, clear } = bench({ running: true, interrupt: () => interruption.promise })
  fireEvent.click(view.getByRole('button', CLEAR))
  fireEvent.click(view.getByRole('button', { name: 'aside.clearRunningConfirm' }))
  interruption.resolve('aside.interruptFailed')
  const alert = await view.findByRole('alert')
  expect(alert.textContent).toBe('aside.interruptFailed')
  expect(clear).not.toHaveBeenCalled()
  expect(view.getByRole('dialog', { name: 'aside.clearRunningTitle' })).toBeTruthy()
  expect((view.getByRole('button', { name: 'aside.clearRunningConfirm' }) as HTMLButtonElement).disabled).toBe(false)
})

it('closes the confirmation without interrupting or clearing when cancelled', () => {
  const { view, clear, interrupt } = bench({ running: true })
  fireEvent.click(view.getByRole('button', CLEAR))
  const cancel = view.getAllByRole('button', { name: 'aside.clearRunningCancel' })
  expect(cancel).toHaveLength(2)
  fireEvent.click(cancel[0]!)
  expect(view.queryByRole('dialog')).toBeNull()
  expect(interrupt).not.toHaveBeenCalled()
  expect(clear).not.toHaveBeenCalled()
})
