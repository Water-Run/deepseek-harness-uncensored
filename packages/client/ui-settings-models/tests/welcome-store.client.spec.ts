import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SettingsSchemaService } from '@deepseek-ai/dsh-client-ui-settings/src/client/schema.ts'
import { SettingsDescribeMirror } from '@deepseek-ai/dsh-client-ui-settings/src/client/settings-mirror.ts'
import { ConfigFormController } from '@deepseek-ai/dsh-client-ui-settings/src/client/config-form.ts'
import { RemoteError, TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { apply as applySettings, inject as settingsInject } from '@deepseek-ai/dsh-client-ui-settings/client'
import { decodeWelcomeSection, WelcomeNoticeStore, type WelcomeSection } from '../src/client/welcome-store.ts'
import {
  WELCOME_NOTICE_ACK_FIELD, WELCOME_NOTICE_SETTINGS_NAMESPACE, WELCOME_NOTICE_VERSION,
} from '../src/onboarding-copy.ts'

const schemaService = new SettingsSchemaService(new Context())

/** The settings namespace answers over the Remote carrier, which has no envelope. */
function ok<T>(value: T) {
  return { ok: true as const, value }
}

function rejected(message: string) {
  return {
    ok: false as const,
    error: new RemoteError('settings/rejected', message, { ns: WELCOME_NOTICE_SETTINGS_NAMESPACE }),
  }
}

function namespace(value: unknown = {}, revision = 0) {
  return {
    ns: WELCOME_NOTICE_SETTINGS_NAMESPACE,
    schema: { type: 'object', dict: { [WELCOME_NOTICE_ACK_FIELD]: { type: 'string', meta: {} } } },
    value,
    autoGenerate: true, applies: 'live' as const,
    secrets: [],
    revision,
  }
}

function acknowledgedNamespace(version: string, revision = 1) {
  return namespace({ [WELCOME_NOTICE_ACK_FIELD]: version }, revision)
}

/** The welcome store over a real mirror-derived scope and a fake wire. */
function buildWelcome(
  api: { describe?: ReturnType<typeof vi.fn>; mutate?: ReturnType<typeof vi.fn> },
  desktop = false,
  installation?: string,
) {
  const ctx = { remote: { settings: api } } as never
  const mirror = new SettingsDescribeMirror(ctx)
  const scope = new ConfigFormController(
    ctx,
    { namespace: WELCOME_NOTICE_SETTINGS_NAMESPACE, decode: decodeWelcomeSection },
    mirror,
    schemaService,
  )
  const previous = desktop ? new ConfigFormController(
    ctx, { namespace: 'ui-settings-account', decode: decodeWelcomeSection }, mirror, schemaService,
  ) : undefined
  return { mirror, controller: new WelcomeNoticeStore(scope, previous, installation) }
}

describe('WelcomeNoticeStore', () => {
  it.each(['done', 'welcome'])('recognizes prior desktop progress at %s without writing preferences', async (step) => {
    const describe = vi.fn(async () => ok({ writable: true, hasDocument: true,
      namespaces: [namespace(), { ...namespace({ step }), ns: 'ui-settings-account' }] }))
    const mutate = vi.fn()
    const { mirror, controller } = buildWelcome({ describe, mutate }, true)
    await mirror.load()
    await controller.load()
    expect(controller.store.getSnapshot()).toMatchObject({ status: 'ready', acknowledged: step === 'done' })
    controller.dispose()
    expect(mutate).not.toHaveBeenCalled()
  })

  it.each(['2026-09-28.1', 'dshu/2026.12.12.2', undefined])(
    'auto-acknowledges a returning desktop profile once per product release from %s',
    async (previous) => {
      let saved = previous === undefined ? namespace() : acknowledgedNamespace(previous)
      const describe = vi.fn(async () => ok({
        writable: true, hasDocument: true,
        namespaces: [saved, { ...namespace({ step: 'done' }), ns: 'ui-settings-account' }],
      }))
      const mutate = vi.fn(async (_ns: string, ops: { value: string }[]) => {
        const op = ops.at(0)
        if (!op) throw new Error('Missing welcome acknowledgement')
        saved = acknowledgedNamespace(op.value, saved.revision + 1)
        return ok(saved)
      })
      try {
        vi.stubEnv('DSH_CLIENT_FORK_VERSION', '2026.12.15.2')
        const current = buildWelcome({ describe, mutate }, true)
        await current.mirror.load()
        await current.controller.load()
        expect(current.controller.store.getSnapshot()).toMatchObject({ upgrade: true, acknowledged: false })
        current.controller.startUpgrade()
        current.controller.startUpgrade()
        await vi.waitFor(() => { expect(current.controller.store.getSnapshot()).toMatchObject({ acknowledged: true, upgrade: true }) })
        expect(mutate).toHaveBeenCalledOnce()
        expect(saved.value).toEqual({ welcomeNoticeVersion: 'dshu/2026.12.15.2' })

        // A reload before playback finishes observes the already written release.
        const restart = buildWelcome({ describe, mutate }, true)
        await restart.mirror.load()
        await restart.controller.load()
        expect(restart.controller.store.getSnapshot().acknowledged).toBe(true)
        expect(restart.controller.store.getSnapshot().upgrade).toBeUndefined()
        current.controller.finishUpgrade()
        expect(current.controller.store.getSnapshot().upgrade).toBeUndefined()
        expect(mutate).toHaveBeenCalledOnce()

        vi.stubEnv('DSH_CLIENT_FORK_VERSION', '2026.12.16.0')
        const next = buildWelcome({ describe, mutate }, true)
        await next.mirror.load()
        await next.controller.load()
        expect(next.controller.store.getSnapshot()).toMatchObject({ acknowledged: false, upgrade: true })
        for (const instance of [current, restart, next]) instance.controller.dispose()
      } finally { vi.unstubAllEnvs() }
    },
  )

  it('replays once after uninstall and distinguishes repair from an upgrade with the same installation', async () => {
    vi.stubEnv('DSH_CLIENT_FORK_VERSION', '2026.12.15.4')
    let saved = acknowledgedNamespace('dshu/2026.12.15.4/old-install')
    const describe = vi.fn(async () => ok({ writable: true, hasDocument: true,
      namespaces: [saved, { ...namespace({ step: 'done' }), ns: 'ui-settings-account' }] }))
    const mutate = vi.fn(async (_ns: string, ops: { value: string }[]) => {
      saved = acknowledgedNamespace(ops[0]!.value, saved.revision + 1)
      return ok(saved)
    })
    const load = async () => {
      const { controller, mirror } = buildWelcome({ describe, mutate }, true, 'new-install')
      await mirror.load()
      await controller.load()
      return controller
    }
    try {
      const again = await load()
      expect(again.store.getSnapshot().acknowledged).toBe(false)
      expect(again.store.getSnapshot().upgrade).toBeUndefined()
      await expect(again.acknowledge()).resolves.toBe(true)
      again.dispose()
      const repair = await load()
      expect(repair.store.getSnapshot().acknowledged).toBe(true)
      expect(repair.store.getSnapshot().upgrade).toBeUndefined()
      repair.dispose()
      vi.stubEnv('DSH_CLIENT_FORK_VERSION', '2026.12.16.0')
      const upgraded = await load()
      expect(upgraded.store.getSnapshot().upgrade).toBe(true)
      upgraded.startUpgrade()
      await vi.waitFor(() => { expect(upgraded.store.getSnapshot().acknowledged).toBe(true) })
      upgraded.dispose()
      const restart = await load()
      expect(restart.store.getSnapshot().acknowledged).toBe(true)
      expect(restart.store.getSnapshot().upgrade).toBeUndefined()
      expect(mutate).toHaveBeenCalledTimes(2)
      restart.dispose()
    } finally { vi.unstubAllEnvs() }
  })

  it('leaves a new desktop profile pending until Start is pressed', async () => {
    vi.stubEnv('DSH_CLIENT_FORK_VERSION', '2026.12.15.2')
    try {
      const describe = vi.fn(async () => ok({
        writable: true, hasDocument: true,
        namespaces: [namespace(), { ...namespace({ step: 'welcome' }), ns: 'ui-settings-account' }],
      }))
      const mutate = vi.fn(async () => ok(acknowledgedNamespace('dshu/2026.12.15.2', 1)))
      const { mirror, controller } = buildWelcome({ describe, mutate }, true)
      await mirror.load()
      await controller.load()
      controller.startUpgrade()
      expect(mutate).not.toHaveBeenCalled()
      expect(controller.store.getSnapshot().acknowledged).toBe(false)
      await expect(controller.acknowledge()).resolves.toBe(true)
      expect(mutate).toHaveBeenCalledOnce()
      controller.dispose()
    } finally { vi.unstubAllEnvs() }
  })

  it('acknowledges only the exact current copy version', async () => {
    for (const [version, acknowledged] of [
      [undefined, false],
      ['older-copy', false],
      [WELCOME_NOTICE_VERSION, true],
    ] as const) {
      const describeCall = vi.fn(() => Promise.resolve(ok({
        writable: true,
        hasDocument: false,
        namespaces: [version === undefined ? namespace() : acknowledgedNamespace(version)],
      })))
      const { mirror, controller } = buildWelcome({ describe: describeCall })
      await mirror.load()
      await controller.load()
      expect(controller.store.getSnapshot()).toMatchObject({ status: 'ready', acknowledged })
    }
  })

  it('persists the owner version through one revision-fenced mutation', async () => {
    const describeCall = vi.fn(() => Promise.resolve(ok({
      writable: true, hasDocument: false, namespaces: [namespace({}, 3)],
    })))
    const mutate = vi.fn(() => Promise.resolve(ok(acknowledgedNamespace(WELCOME_NOTICE_VERSION, 4))))
    const { mirror, controller } = buildWelcome({ describe: describeCall, mutate })
    await mirror.load()
    await controller.load()
    await expect(controller.acknowledge()).resolves.toBe(true)
    expect(mutate).toHaveBeenCalledWith(
      WELCOME_NOTICE_SETTINGS_NAMESPACE,
      [{ op: 'set', path: [WELCOME_NOTICE_ACK_FIELD], value: WELCOME_NOTICE_VERSION }],
      3,
    )
    expect(controller.store.getSnapshot()).toMatchObject({ status: 'ready', acknowledged: true })
    // The write answer folded into the mirror; no re-read followed.
    expect(describeCall).toHaveBeenCalledTimes(1)
  })

  it('retains acknowledgement when the settings plugin is recreated', async () => {
    let stored = namespace({}, 3)
    const ctx = new Context()
    new TestRemote(ctx, {
      settings: {
        describe: vi.fn(async () => ok({ writable: true, hasDocument: false, namespaces: [stored] })),
        mutate: vi.fn(async () => {
          stored = acknowledgedNamespace(WELCOME_NOTICE_VERSION, 4)
          return ok(stored)
        }),
      },
    })
    const plugin = { inject: [...settingsInject], apply: applySettings }
    let controller: WelcomeNoticeStore | undefined
    try {
      const first = ctx.plugin(plugin)
      await first.await()
      await ctx.configForms.describe().ensure()
      controller = new WelcomeNoticeStore(
        ctx.configForms.get<WelcomeSection>(WELCOME_NOTICE_SETTINGS_NAMESPACE))
      await controller.load()
      await expect(controller.acknowledge()).resolves.toBe(true)
      controller.dispose()
      await first.dispose()
      await ctx.plugin(plugin).await()
      await ctx.configForms.describe().ensure()
      controller = new WelcomeNoticeStore(
        ctx.configForms.get<WelcomeSection>(WELCOME_NOTICE_SETTINGS_NAMESPACE))
      await controller.load()
      expect(controller.store.getSnapshot()).toMatchObject({ status: 'ready', acknowledged: true })
    } finally {
      controller?.dispose()
      await ctx.fiber.dispose()
    }
  })

  it('keeps the notice pending while the settings read has not answered', async () => {
    const describeCall = vi.fn(() => Promise.reject(new Error('offline')))
    const { mirror, controller } = buildWelcome({ describe: describeCall })
    await mirror.load()
    await controller.load()
    // No answer stands, so the step renders nothing and never acknowledges.
    expect(controller.store.getSnapshot()).toEqual({ status: 'loading', acknowledged: false, error: null })
  })

  it('reports a refused persistence attempt after its recovery read', async () => {
    const describeCall = vi.fn(() => Promise.resolve(ok({
      writable: true, hasDocument: false, namespaces: [namespace()],
    })))
    const mutate = vi.fn(() => Promise.resolve(rejected('the settings document is read-only')))
    const { mirror, controller } = buildWelcome({ describe: describeCall, mutate })
    await mirror.load()
    await controller.load()
    await expect(controller.acknowledge()).resolves.toBe(false)
    expect(controller.store.getSnapshot()).toMatchObject({
      status: 'error',
      acknowledged: false,
      error: 'the acknowledgement did not persist',
    })
    // The failed latest write triggered one mirror recovery read.
    expect(describeCall).toHaveBeenCalledTimes(2)
  })

  it('reports a missing namespace as an error instead of a silent skip', async () => {
    const describeCall = vi.fn(() => Promise.resolve(ok({
      writable: true, hasDocument: false, namespaces: [],
    })))
    const { mirror, controller } = buildWelcome({ describe: describeCall })
    await mirror.load()
    await controller.load()
    expect(controller.store.getSnapshot()).toMatchObject({
      status: 'error',
      error: 'welcome acknowledgement settings are unavailable',
    })
  })

  it('reads malformed durable values as unacknowledged', async () => {
    for (const value of [null, 42, { [WELCOME_NOTICE_ACK_FIELD]: 42 }]) {
      const describeCall = vi.fn(() => Promise.resolve(ok({
        writable: true, hasDocument: false, namespaces: [namespace(value)],
      })))
      const { mirror, controller } = buildWelcome({ describe: describeCall })
      await mirror.load()
      await controller.load()
      expect(controller.store.getSnapshot()).toMatchObject({ status: 'ready', acknowledged: false })
    }
  })

  it('follows a later document change without an own read', async () => {
    const describeCall = vi.fn()
      .mockResolvedValueOnce(ok({ writable: true, hasDocument: false, namespaces: [namespace()] }))
      .mockResolvedValueOnce(ok({
        writable: true, hasDocument: false,
        namespaces: [acknowledgedNamespace(WELCOME_NOTICE_VERSION)],
      }))
    const { mirror, controller } = buildWelcome({ describe: describeCall })
    await mirror.load()
    await controller.load()
    expect(controller.store.getSnapshot()).toMatchObject({ acknowledged: false })
    await mirror.load()
    expect(controller.store.getSnapshot()).toMatchObject({ status: 'ready', acknowledged: true })
  })
})
