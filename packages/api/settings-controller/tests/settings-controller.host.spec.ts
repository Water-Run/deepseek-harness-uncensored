/** Remote form operations over real Cordis profile configuration. */
import { writeFile } from 'node:fs/promises'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { remoteErrorOf, remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import SettingsController from '../src/index.ts'
import { configurationFixture } from '../../../settings/settings/tests/configuration-fixture.ts'

async function boot() {
  const fixture = await configurationFixture()
  await fixture.ctx.plugin(SettingsController)
  return { ...fixture, controller: fixture.ctx.settingsController }
}

describe('settings Remote', () => {
  it('publishes form operations and the credentials namespace', async () => {
    const { ctx, controller } = await boot()
    expect(controller.typertRemote.namespace).toBe('settings')
    expect(remoteMethods(controller).map(method => method.method)).toEqual([
      'describe', 'update', 'replace', 'mutate', 'openSettingsDocument',
      'readSettingsDocument', 'writeSettingsDocument',
      'createSettingsCheckpoint', 'restoreSettingsCheckpoint', 'deleteSettingsCheckpoint',
    ])
    expect(ctx.get('credentialsController')).toBeDefined()
  })

  it('publishes the model catalog and login default without a Session controller', async () => {
    const { ctx } = await configurationFixture({ hmr: false })
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(SettingsController)
    const models = ctx.modelController
    expect(models.typertRemote.namespace).toBe('models')
    expect(remoteMethods(models).map(method => method.method).sort()).toEqual(['catalog', 'initializeDefaultModel'])
    expect(await models.catalog()).toEqual({
      default: ctx.agentDefaultModel.currentSelection(), groups: [], failures: [], routableProviders: [],
    })
  })

  it('redacts every described layer and applies mutations through the consumer', async () => {
    const { controller, ctx } = await boot()
    const describe = controller.describe()
    expect(describe).toMatchObject({ writable: true, hasDocument: true })
    const first = describe.namespaces.find(row => row.ns === 'first')!
    expect(first.secrets).toEqual(expect.arrayContaining([{ path: ['token'], set: true }]))
    for (const layer of [first.value, first.base, first.user]) expect(layer).not.toHaveProperty('token')
    const updated = await controller.update(first.ns, { token: 'new-private' }, first.revision)
    for (const layer of [updated.value, updated.base, updated.user]) expect(layer).not.toHaveProperty('token')
    expect(ctx.settings.describe().find(row => row.ns === 'first')?.value).toMatchObject({ token: 'new-private' })
    const model = describe.namespaces.find(row => row.ns === 'default-model')!
    const saved = await controller.mutate(model.ns, [{ op: 'set', path: ['model'], value: 'next' }], model.revision)
    expect(saved.value).toEqual({ provider: 'test', model: 'next' })
    expect(ctx.agentDefaultModel.currentSelection().model).toBe('next')
    await expect(controller.update(model.ns, { model: 'stale' }, model.revision)).rejects.toMatchObject({ code: 'settings/conflict' })
    await expect(controller.update('first', { count: 0 }, undefined)).rejects.toMatchObject({ code: 'settings/rejected' })
    await expect(controller.update('', {}, undefined)).rejects.toMatchObject({ code: 'gateway/bad-request' })
    await expect(controller.update('missing', {}, undefined)).rejects.toMatchObject({ code: 'settings/rejected' })
    expect((await controller.replace('default-model', {}, undefined)).value).toEqual({ provider: 'test', model: 'original' })
  })

  it('reports an absent Config form service', async () => {
    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())
    const controller = new SettingsController(ctx)
    expect(() => controller.describe()).toThrow('settings service is absent')
    const failure = await controller.update('missing', {}, undefined).catch((error: unknown) => error)
    expect(remoteErrorOf(failure)?.code).toBe('gateway/internal')
  })

  it('opens the profile patch and contains opener failure and cancellation', async () => {
    const { ctx, profile } = await configurationFixture()
    const openTextFile = vi.fn(async (_path: string, _signal: AbortSignal) => {})
    const controller = new SettingsController(ctx, { openTextFile })
    const abort = new AbortController()
    await controller.openSettingsDocument(abort.signal)
    expect(openTextFile).toHaveBeenCalledWith(profile.patchPath, abort.signal)
    openTextFile.mockRejectedValueOnce(new Error('no editor'))
    await expect(controller.openSettingsDocument(abort.signal)).rejects.toMatchObject({ code: 'gateway/internal' })
    abort.abort()
    await expect(controller.openSettingsDocument(abort.signal)).rejects.toMatchObject({ code: 'gateway/cancelled' })
  })

  it('does not open a patch cancelled while preparation is pending', async () => {
    const { ctx } = await configurationFixture()
    const prepared = Promise.withResolvers<string>()
    vi.spyOn(ctx.settings, 'prepareDocument').mockReturnValue(prepared.promise)
    const openTextFile = vi.fn(async (_path: string, _signal: AbortSignal) => {})
    const controller = new SettingsController(ctx, { openTextFile })
    const abort = new AbortController()
    const opening = controller.openSettingsDocument(abort.signal)
    abort.abort()
    prepared.resolve('/tmp/cordis.patch.yml')
    await expect(opening).rejects.toMatchObject({ code: 'gateway/cancelled' })
    expect(openTextFile).not.toHaveBeenCalled()
  })

})

it('omits absent optional descriptor fields and contains primitive write failures', async () => {
  const { ctx, controller } = await boot()
  vi.spyOn(ctx.settings, 'describe').mockReturnValue([{ ns: 'first' as never, schema: {}, value: {}, autoGenerate: true, applies: 'live', revision: 0 }])
  expect(controller.describe().namespaces[0]).toEqual({ ns: 'first', schema: {}, value: {}, autoGenerate: true, applies: 'live', revision: 0, secrets: [] })
  vi.spyOn(ctx.settings, 'update').mockRejectedValueOnce('storage unavailable')
  await expect(controller.update('first', {}, undefined)).rejects.toMatchObject({ code: 'settings/rejected' })
})

it('reports a form removed after its write committed', async () => {
  const { ctx, controller } = await boot()
  const entry = ctx.configEditor.entries().find(row => row.options.id === 'first')!
  vi.spyOn(ctx.settings, 'update').mockImplementation(async () => { entry.parent.remove(entry.options.id) })
  await expect(controller.update('first', {}, undefined)).rejects.toMatchObject({ code: 'gateway/internal' })
})

it('classifies document preparation failures and cancellation during opening', async () => {
  const { ctx } = await configurationFixture({ hmr: false })
  let abort = new AbortController()
  const controller = new SettingsController(ctx, { openTextFile: async () => {
    abort.abort(); throw new Error('opening cancelled')
  } })
  const prepare = vi.spyOn(ctx.settings, 'prepareDocument')
  prepare.mockRejectedValueOnce(new Error('unreadable profile'))
  await expect(controller.openSettingsDocument(abort.signal)).rejects.toMatchObject({ code: 'gateway/internal' })
  prepare.mockImplementationOnce(async () => { abort.abort(); throw new Error('preparation cancelled') })
  await expect(controller.openSettingsDocument(abort.signal)).rejects.toMatchObject({ code: 'gateway/cancelled' })
  abort = new AbortController()
  await expect(controller.openSettingsDocument(abort.signal)).rejects.toMatchObject({ code: 'gateway/cancelled' })
})

it('reads, validates, saves, checkpoints, restores, and recovers a corrupted profile configuration document', async () => {
  const { ctx, profile } = await configurationFixture()
  const controller = new SettingsController(ctx, { canOpenTextFile: () => false })
  expect(controller.describe().canOpenDocumentNatively).toBe(false)
  const abort = new AbortController()
  const initial = await controller.readSettingsDocument(abort.signal)
  expect(initial.fileName).toBe('cordis.patch.yml')
  expect(initial.content).toContain('[]')
  expect(initial.corrupted).toBe(false)
  expect(initial.checkpoints).toEqual([])

  // Manual checkpoint records current baseline.
  const manual = await controller.createSettingsCheckpoint('Before edits', abort.signal)
  expect(manual.checkpoint.reason).toBe('manual')
  expect(manual.checkpoint.label).toBe('Before edits')
  expect(manual.checkpoints).toHaveLength(1)

  const next = '- id: first\n  name: cordis:probe\n  config:\n    ordinary: fixed\n    token: private\n    count: 7\n'
  const saved = await controller.writeSettingsDocument(next, abort.signal)
  expect(saved.saved).toBe(true)
  expect(saved.checkpoints?.some(item => item.reason === 'auto-before-save')).toBe(true)
  expect((await controller.readSettingsDocument(abort.signal)).content).toBe(next)
  expect(ctx.settings.describe().find(row => row.ns === 'first')?.value).toMatchObject({ count: 7 })

  // Manual checkpoint of the valid count=7 state.
  const validCp = await controller.createSettingsCheckpoint('Good v7', abort.signal)
  expect(validCp.checkpoint.reason).toBe('manual')

  await expect(controller.writeSettingsDocument('not: a: valid: [yaml', abort.signal))
    .rejects.toMatchObject({ code: 'settings/rejected' })
  await expect(controller.writeSettingsDocument('key: value\n', abort.signal))
    .rejects.toMatchObject({ code: 'settings/rejected' })
  // Invalid plugin schema values must reject and roll back to the previous valid file.
  await expect(controller.writeSettingsDocument('- id: first\n  name: cordis:probe\n  config:\n    ordinary: fixed\n    token: private\n    count: 0\n', abort.signal))
    .rejects.toMatchObject({ code: 'settings/rejected' })
  // Rejected writes must leave the stored document unchanged.
  expect((await controller.readSettingsDocument(abort.signal)).content).toBe(next)
  expect(ctx.settings.describe().find(row => row.ns === 'first')?.value).toMatchObject({ count: 7 })

  // Simulate on-disk file corruption: read must still succeed with corrupted=true and diagnostic.
  await writeFile(profile.patchPath, '- id: [broken\n', 'utf8')
  const damaged = await controller.readSettingsDocument(abort.signal)
  expect(damaged.corrupted).toBe(true)
  expect(damaged.diagnostic).toBeTruthy()
  expect(damaged.content).toBe('- id: [broken\n')

  // Restoring a valid checkpoint recovers cleanly and backs up the corrupted text first.
  const restored = await controller.restoreSettingsCheckpoint(validCp.checkpoint.id, abort.signal)
  expect(restored.corrupted).toBe(false)
  expect(restored.content).toBe(next)
  expect(restored.checkpoints?.some(item => item.reason === 'corrupted-backup')).toBe(true)
  expect(ctx.settings.describe().find(row => row.ns === 'first')?.value).toMatchObject({ count: 7 })
  expect(profile.patchPath.endsWith('cordis.patch.yml')).toBe(true)

  // Deleting a checkpoint removes it from the index and rejects blank or missing ids.
  await expect(controller.deleteSettingsCheckpoint('   ', abort.signal))
    .rejects.toMatchObject({ code: 'gateway/bad-request' })
  await expect(controller.deleteSettingsCheckpoint('missing-cp', abort.signal))
    .rejects.toMatchObject({ code: 'settings/rejected' })
  const deleted = await controller.deleteSettingsCheckpoint(manual.checkpoint.id, abort.signal)
  expect(deleted.deleted).toBe(true)
  expect(deleted.checkpoints.some(item => item.id === manual.checkpoint.id)).toBe(false)

  // Cancellation while deletion is in flight maps to gateway/cancelled.
  const midAbort = new AbortController()
  vi.spyOn(ctx.settings, 'deleteDocumentCheckpoint').mockImplementationOnce(async () => {
    midAbort.abort()
    throw new Error('interrupted')
  })
  await expect(controller.deleteSettingsCheckpoint(validCp.checkpoint.id, midAbort.signal))
    .rejects.toMatchObject({ code: 'gateway/cancelled' })

  abort.abort()
  await expect(controller.readSettingsDocument(abort.signal)).rejects.toMatchObject({ code: 'gateway/cancelled' })
  await expect(controller.writeSettingsDocument(next, abort.signal)).rejects.toMatchObject({ code: 'gateway/cancelled' })
  await expect(controller.createSettingsCheckpoint(undefined, abort.signal)).rejects.toMatchObject({ code: 'gateway/cancelled' })
  await expect(controller.restoreSettingsCheckpoint(validCp.checkpoint.id, abort.signal)).rejects.toMatchObject({ code: 'gateway/cancelled' })
  await expect(controller.deleteSettingsCheckpoint(validCp.checkpoint.id, abort.signal)).rejects.toMatchObject({ code: 'gateway/cancelled' })
})
