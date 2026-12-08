/** Tier controller: the committed tier, its write, and the state the settings row reads. */
import { describe, expect, it, vi } from 'vitest'
import type {
  NewConversationDefaultMode, NewConversationDefaultPolicy,
} from '@deepseek-ai/dsh-agent-preset-registry/types'
import { NewConversationDefaultController } from '../src/client/new-conversation-default-controller.ts'

function remote(initial: NewConversationDefaultMode = 'always-default') {
  let mode = initial
  return {
    read: vi.fn(async (): Promise<NewConversationDefaultPolicy> => ({ mode })),
    write: vi.fn(async (next: NewConversationDefaultMode): Promise<NewConversationDefaultPolicy> => {
      mode = next
      return { mode }
    }),
  }
}

describe('new-conversation default tier', () => {
  it('reads the tier into the snapshot', async () => {
    const rpc = remote('last-conversation')
    const controller = new NewConversationDefaultController(rpc)
    await controller.load()
    expect(controller.state.getSnapshot())
      .toMatchObject({ status: 'ready', mode: 'last-conversation', writable: true, failed: false })
  })

  it('reports an unreadable tier without enabling the row', async () => {
    const rpc = remote()
    rpc.read.mockRejectedValueOnce(new Error('disconnected'))
    const controller = new NewConversationDefaultController(rpc)
    await controller.load()
    expect(controller.state.getSnapshot()).toMatchObject({ status: 'error', writable: false })
  })

  it('commits a change and publishes the answer', async () => {
    const rpc = remote()
    const controller = new NewConversationDefaultController(rpc)
    await controller.load()
    await controller.save('last-conversation-in-workspace')
    expect(rpc.write).toHaveBeenCalledExactlyOnceWith('last-conversation-in-workspace')
    expect(controller.state.getSnapshot())
      .toMatchObject({ status: 'ready', mode: 'last-conversation-in-workspace', saving: false, failed: false })
  })

  it('ignores a change that matches the committed tier', async () => {
    const rpc = remote('last-conversation')
    const controller = new NewConversationDefaultController(rpc)
    await controller.load()
    await controller.save('last-conversation')
    expect(rpc.write).not.toHaveBeenCalled()
  })

  it('reports a refused write without moving the tier', async () => {
    const rpc = remote()
    rpc.write.mockRejectedValueOnce(new Error('read-only profile'))
    const controller = new NewConversationDefaultController(rpc)
    await controller.load()
    await controller.save('last-conversation')
    expect(controller.state.getSnapshot()).toMatchObject({ mode: 'always-default', failed: true, saving: false })
  })

  it('accepts a tier another window published', async () => {
    const rpc = remote()
    const controller = new NewConversationDefaultController(rpc)
    await controller.load()
    controller.accept({ mode: 'last-conversation' })
    expect(controller.state.getSnapshot()).toMatchObject({ status: 'ready', mode: 'last-conversation', writable: true })
  })

  it('lets only the latest read land', async () => {
    const rpc = remote()
    const first = Promise.withResolvers<NewConversationDefaultPolicy>()
    rpc.read.mockReturnValueOnce(first.promise)
    const controller = new NewConversationDefaultController(rpc)
    const pending = controller.load()
    await controller.load()
    first.reject(new Error('stale read failed'))
    await pending
    expect(controller.state.getSnapshot()).toMatchObject({ status: 'ready', mode: 'always-default' })
  })

  it('shares an in-flight save and drops its busy flag', async () => {
    const rpc = remote()
    const gate = Promise.withResolvers<NewConversationDefaultPolicy>()
    rpc.write.mockReturnValueOnce(gate.promise)
    const controller = new NewConversationDefaultController(rpc)
    await controller.load()
    const saving = controller.save('last-conversation')
    expect(controller.save('last-conversation-in-workspace')).toBe(saving)
    expect(controller.state.getSnapshot().saving).toBe(true)
    gate.resolve({ mode: 'last-conversation' })
    await saving
    expect(rpc.write).toHaveBeenCalledOnce()
    expect(controller.state.getSnapshot()).toMatchObject({ mode: 'last-conversation', saving: false })
  })

  it('ignores reads and saves that arrive after disposal', async () => {
    const rpc = remote()
    const controller = new NewConversationDefaultController(rpc)
    controller.dispose()
    await controller.load()
    await controller.save('last-conversation')
    expect(rpc.read).not.toHaveBeenCalled()
    expect(rpc.write).not.toHaveBeenCalled()
  })

  it('keeps an answer that settles after disposal out of the snapshot', async () => {
    const rpc = remote()
    const gate = Promise.withResolvers<NewConversationDefaultPolicy>()
    rpc.write.mockReturnValueOnce(gate.promise)
    const controller = new NewConversationDefaultController(rpc)
    await controller.load()
    const saving = controller.save('last-conversation')
    controller.dispose()
    gate.resolve({ mode: 'last-conversation' })
    await saving
    expect(controller.state.getSnapshot().mode).toBe('always-default')
  })

  it('keeps a refusal that settles after disposal out of the snapshot', async () => {
    const rpc = remote()
    const gate = Promise.withResolvers<NewConversationDefaultPolicy>()
    rpc.write.mockReturnValueOnce(gate.promise)
    const controller = new NewConversationDefaultController(rpc)
    await controller.load()
    const saving = controller.save('last-conversation')
    controller.dispose()
    gate.reject(new Error('disconnected'))
    await saving
    expect(controller.state.getSnapshot().failed).toBe(false)
  })
})
