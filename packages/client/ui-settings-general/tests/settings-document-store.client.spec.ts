import { describe, expect, it, vi } from 'vitest'
import { RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { SettingsDescribeMirror } from '@deepseek-ai/dsh-client-ui-settings/src/client/settings-mirror.ts'
import { SettingsDocumentStore } from '../src/client/settings-document-store.ts'

/** Store over a real mirror derived from the same scripted context. */
function derivedDocumentStore(remote: object) {
  const ctx = { remote } as never
  return new SettingsDocumentStore(ctx, new SettingsDescribeMirror(ctx))
}

function response(hasDocument = false) {
  return { ok: true, value: { writable: true, hasDocument, namespaces: [] } }
}

function opened(): RemoteResult<{ opened: true }> {
  return { ok: true, value: { opened: true } }
}

function describeFailed(message: string) {
  return { ok: false as const, error: new RemoteError('gateway/internal', message, {}) }
}

describe('SettingsDocumentStore', () => {
  it('loads provider metadata and asks the settings domain to open its document', async () => {
    const describe = vi.fn(() => Promise.resolve(response(true)))
    const openDocument = vi.fn(() => Promise.resolve(opened()))
    const controller = derivedDocumentStore({ settings: { describe, openSettingsDocument: openDocument } })
    await controller.load()
    expect(controller.store.getSnapshot()).toEqual({
      status: 'ready', opening: false, error: null, notice: null,
    })
    await controller.open()
    expect(openDocument).toHaveBeenCalledWith()
  })

  it('marks absent or failed metadata unavailable without opening anything', async () => {
    const openDocument = vi.fn(() => Promise.resolve(opened()))
    const absent = derivedDocumentStore({
      settings: { describe: () => Promise.resolve(response()), openSettingsDocument: openDocument },
    })
    await absent.load()
    await absent.open()
    expect(absent.store.getSnapshot().status).toBe('unavailable')
    expect(openDocument).not.toHaveBeenCalled()

    const failed = derivedDocumentStore({
      settings: { describe: () => Promise.reject(new Error('offline')), openSettingsDocument: openDocument },
    })
    await failed.load()
    expect(failed.store.getSnapshot()).toMatchObject({ status: 'unavailable', error: 'offline' })

    const rejected = derivedDocumentStore({
      settings: { describe: () => Promise.resolve(describeFailed('provider failed')), openSettingsDocument: openDocument },
    })
    await rejected.load()
    expect(rejected.store.getSnapshot()).toMatchObject({
      status: 'unavailable', error: 'provider failed',
    })
  })

  it('collapses concurrent open gestures and recovers after a failure', async () => {
    let resolveOpen!: (response: RemoteResult<{ opened: true }>) => void
    const openDocument = vi.fn(() => new Promise<RemoteResult<{ opened: true }>>((resolve) => { resolveOpen = resolve }))
    const controller = derivedDocumentStore({
      settings: { describe: () => Promise.resolve(response(true)), openSettingsDocument: openDocument },
    })
    await controller.load()
    const first = controller.open()
    const second = controller.open()
    expect(openDocument).toHaveBeenCalledOnce()
    resolveOpen({ ok: false, error: new RemoteError('gateway/internal', 'no default editor', {}) })
    await Promise.all([first, second])
    expect(controller.store.getSnapshot()).toMatchObject({
      status: 'ready', opening: false, error: 'no default editor',
    })
  })

  it('recovers availability via a mirror refresh after a failed first read', async () => {
    // A first read that failed leaves the action unavailable with the miss
    // recorded; the mirror's next refresh (a commit or reconnect) recovers it.
    const ctx = {
      remote: {
        settings: {
          describe: vi.fn()
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce(response(true)),
          openSettingsDocument: vi.fn(),
        },
      },
    } as never
    const mirror = new SettingsDescribeMirror(ctx)
    const caught = new SettingsDocumentStore(ctx, mirror)
    await caught.load()
    expect(caught.store.getSnapshot()).toMatchObject({ status: 'unavailable', error: 'offline' })
    await mirror.load()
    expect(caught.store.getSnapshot()).toMatchObject({ status: 'ready', error: null })
  })

  it('reports a rejected open request and keeps a newer result when an older notice finishes', async () => {
    const openDocument = vi.fn().mockRejectedValueOnce(new Error('connection closed')).mockResolvedValue(opened())
    const controller = derivedDocumentStore({
      settings: { describe: () => Promise.resolve(response(true)), openSettingsDocument: openDocument },
    })
    await controller.load()
    await controller.open()
    expect(controller.store.getSnapshot()).toMatchObject({ opening: false, error: 'connection closed', notice: { id: 1, opened: false } })
    await controller.open()
    controller.dismissNotice(1)
    expect(controller.store.getSnapshot().notice).toEqual({ id: 2, opened: true })
    controller.dismissNotice(2)
    expect(controller.store.getSnapshot().notice).toBeNull()
  })

  it('deletes checkpoints, surfaces remote and thrown failures, and guards busy or closed editor sessions', async () => {
    const cp1 = { id: 'cp-1', createdAt: 1, reason: 'manual' as const, bytes: 3 }
    const cp2 = { id: 'cp-2', createdAt: 2, reason: 'manual' as const, bytes: 3 }
    const deleteSettingsCheckpoint = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, value: { deleted: true as const, checkpoints: [cp2] } })
      .mockResolvedValueOnce({ ok: false as const, error: new RemoteError('settings/rejected', 'missing', { ns: 'document' }) })
      .mockRejectedValueOnce(new Error('network down'))
      .mockRejectedValueOnce('raw failure')
    const controller = derivedDocumentStore({
      settings: {
        describe: () => Promise.resolve({
          ok: true,
          value: { writable: true, hasDocument: true, canOpenDocumentNatively: false, namespaces: [] },
        }),
        openSettingsDocument: vi.fn(),
        readSettingsDocument: () => Promise.resolve({ ok: true, value: { fileName: 'cordis.patch.yml', content: '[]\n', checkpoints: [cp1, cp2] } }),
        deleteSettingsCheckpoint,
      },
    })
    await controller.load()
    // Closed editor ignores deleteCheckpoint.
    await controller.deleteCheckpoint('cp-1')
    expect(deleteSettingsCheckpoint).not.toHaveBeenCalled()

    await controller.open()
    await controller.deleteCheckpoint('cp-1')
    expect(controller.editorStore.getSnapshot()).toMatchObject({ deletingId: null, checkpoints: [cp2], info: 'deleted', error: null })

    await controller.deleteCheckpoint('cp-2')
    expect(controller.editorStore.getSnapshot()).toMatchObject({ deletingId: null, error: { kind: 'save', message: 'missing' } })

    await controller.deleteCheckpoint('cp-2')
    expect(controller.editorStore.getSnapshot()).toMatchObject({ deletingId: null, error: { kind: 'save', message: 'network down' } })

    await controller.deleteCheckpoint('cp-2')
    expect(controller.editorStore.getSnapshot()).toMatchObject({ deletingId: null, error: { kind: 'save', message: 'raw failure' } })

    // In-flight delete blocks closing and discards stale settlement after dispose.
    let finishDelete!: (value: RemoteResult<{ deleted: true; checkpoints: typeof cp1[] }>) => void
    deleteSettingsCheckpoint.mockImplementationOnce(() => new Promise((resolve) => { finishDelete = resolve }))
    const pending = controller.deleteCheckpoint('cp-2')
    expect(controller.editorStore.getSnapshot().deletingId).toBe('cp-2')
    controller.closeEditor()
    expect(controller.editorStore.getSnapshot().open).toBe(true)
    await controller.deleteCheckpoint('cp-2')
    expect(deleteSettingsCheckpoint).toHaveBeenCalledTimes(5)
    controller.dispose()
    finishDelete({ ok: true, value: { deleted: true, checkpoints: [] } })
    await pending
    expect(controller.editorStore.getSnapshot().deletingId).toBe('cp-2')

    // Stale thrown error after dispose is also ignored.
    const controller2 = derivedDocumentStore({
      settings: {
        describe: () => Promise.resolve({
          ok: true,
          value: { writable: true, hasDocument: true, canOpenDocumentNatively: false, namespaces: [] },
        }),
        openSettingsDocument: vi.fn(),
        readSettingsDocument: () => Promise.resolve({ ok: true, value: { fileName: 'cordis.patch.yml', content: '[]\n', checkpoints: [cp1] } }),
        deleteSettingsCheckpoint: vi.fn(() => new Promise((_resolve, reject) => {
          controller2.dispose()
          reject(new Error('late error'))
        })),
      },
    })
    await controller2.load()
    await controller2.open()
    await controller2.deleteCheckpoint('cp-1')
    expect(controller2.editorStore.getSnapshot().error).toBeNull()
  })
})
