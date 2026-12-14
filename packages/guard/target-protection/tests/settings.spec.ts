/** Owner settings change the actual network rule registry and report verified route availability. @module */
import { Context, FiberState } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import Credentials from '@deepseek-ai/dsh-credentials-local'
import type { PeerId, RemoteInvocation } from '@deepseek-ai/dsh-typert-protocol'
import Web from '@deepseek-ai/dsh-web'
import SandboxPolicy from '@deepseek-ai/dsh-sandbox-policy'
import SessionProjections from '@deepseek-ai/dsh-session-projection'
import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import Protection from '../src/index.ts'
import Settings from '../src/settings.ts'
import Files from '../src/fs.ts'
import Subprocess from '../src/subprocess.ts'
import Sqlite from '../src/sqlite.ts'
import Postgres from '../src/postgres.ts'
import Mysql from '../src/mysql.ts'
import * as Http from '../src/http.ts'
import * as Proxy from '../src/security-proxy.ts'
import Country from '../src/country-provider.ts'
import { BUNDLED_COUNTRY_SOURCE } from '../src/country-source.ts'
import type { TargetRuleId } from '../src/types.ts'
import type { RowSwitch } from '@deepseek-ai/dsh-config-editor'
import type {} from '@deepseek-ai/dsh-config-editor'

/** The ordinary rows the guarded assembly switches off, and the ids of the rows it adds. */
const ORDINARY = [
  { id: 'web-search-deepseek', name: '@deepseek-ai/dsh-web-search-deepseek' },
  { id: 'web-deepseek-api', name: '@deepseek-ai/dsh-web-deepseek-api' },
  { id: 'web-fetch-http', name: '@deepseek-ai/dsh-web-fetch-http' },
  { id: 'security-proxy', name: '@deepseek-ai/dsh-security-proxy-local' },
  { id: 'fs-sandbox', name: '@deepseek-ai/dsh-fs-sandbox' },
  { id: 'subprocess', name: '@deepseek-ai/dsh-subprocess-local' },
  { id: 'ptc-runtime', name: '@deepseek-ai/dsh-ptc-runtime-node' },
  { id: 'rea', name: '@deepseek-ai/dsh-rea' },
  { id: 'cordis-host-runner', name: '@deepseek-ai/dsh-cordis-host-runner' },
  { id: 'plugin-manager', name: '@deepseek-ai/dsh-plugin-manager' },
]
const UNGUARDED = ORDINARY.map(row => row.id)
const GUARDED = [
  { id: 'target-protection', name: '@deepseek-ai/dsh-target-protection', config: {
    path: { __jsExpr: "dshHomePath('storages', 'target-protection.sqlite')" },
    auditPath: { __jsExpr: "dshHomePath('storages', 'target-audit.sqlite')" } } },
  { id: 'target-protection-country', name: '@deepseek-ai/dsh-target-protection/country',
    config: { cacheDirectory: { __jsExpr: "dshHomePath('storages', 'target-country')" } } },
  { id: 'target-protected-http', name: '@deepseek-ai/dsh-target-protection/http', config: {} },
  { id: 'target-protected-security-proxy', name: '@deepseek-ai/dsh-target-protection/security-proxy',
    config: { path: { __jsExpr: "dshHomePath('storages', 'security-proxy.json')" } } },
  { id: 'target-protected-fs', name: '@deepseek-ai/dsh-target-protection/fs', config: {} },
  { id: 'target-protected-subprocess', name: '@deepseek-ai/dsh-target-protection/subprocess', config: {} },
  { id: 'target-protected-ptc', name: '@deepseek-ai/dsh-target-protection/ptc', config: {} },
  { id: 'target-protected-rea', name: '@deepseek-ai/dsh-target-protection/rea', config: {}, off: true as const },
  { id: 'target-protected-cordis', name: '@deepseek-ai/dsh-target-protection/cordis', config: {} },
  { id: 'target-protected-plugin-manager', name: '@deepseek-ai/dsh-target-protection/plugin-manager', config: {} },
]

it('exposes owner-only, revisioned rules and tracks the actual guarded providers', async () => {
  const root = await mkdtemp(join(tmpdir(), 'dshu-target-settings-'))
  const auditPath = join(root, 'audit.sqlite')
  const ctx = new Context(), caller = new AbortController()
  const server = createServer()
  let connected = 0
  server.on('connection', (socket) => { connected++; socket.destroy() })
  try {
    await new Promise<void>((accept, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', accept) })
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('Missing protected listener')
    const invocation: RemoteInvocation = {
      request: { namespace: 'targetProtectionSettings', method: 'configure', args: {} }, service: 'targetProtectionSettings',
      peer: { id: brandString<PeerId>('settings-owner'), ctx, principal: { kind: 'owner' }, interactions: 'none',
        signal: new AbortController().signal, dispose: async () => {} },
      signal: caller.signal, uplink: async function *<In>(): AsyncIterable<In> {},
    }
    await ctx.plugin(Credentials, { path: join(root, 'credentials.yaml'), dshHome: root, watch: false })
    await ctx.plugin(Web)
    await ctx.plugin(Protection, { path: join(root, 'rules.sqlite'), auditPath, hostsFile: '', busyTimeoutMs: 10 })
    await ctx.plugin(Settings)
    const changed = vi.fn()
    const settingsChanged = vi.fn()
    ctx.on('security-protection/changed', changed)
    ctx.on('target-protection/status-changed', settingsChanged)
    const owner = ctx.extend({ invocation }).targetProtectionSettings
    const unmounted = owner.get()
    expect(unmounted).toMatchObject({ protection: { state: 'unavailable' }, routes: { webFetch: false, independentProxy: false } })
    expect(owner.auditHistory()).toEqual({ state: 'ready', entries: [] })
    expect(() => ctx.targetProtectionSettings.auditHistory()).toThrow(expect.objectContaining({ code: 'target-protection/owner-required' }))
    expect(() => ctx.targetProtectionSettings.get()).toThrow(expect.objectContaining({ code: 'target-protection/owner-required' }))
    await expect(ctx.targetProtectionSettings.updateCountry()).rejects.toMatchObject({ code: 'target-protection/owner-required' })
    await ctx.plugin(Http)
    const partial = owner.get()
    expect(partial).toMatchObject({ protection: { state: 'unavailable' }, routes: { webFetch: true, independentProxy: false } })
    expect(partial.protection.revision).toBeGreaterThan(unmounted.protection.revision)
    expect(settingsChanged).toHaveBeenCalled()
    await expect(owner.configure({ expectedRevision: partial.snapshot.revision, preferences: partial.snapshot.preferences }))
      .rejects.toMatchObject({ code: 'target-protection/unavailable' })
    const proxy = await ctx.plugin(Proxy, { path: join(root, 'proxy.json') })
    expect(owner.get().protection.state).toBe('disabled')
    const before = owner.get()
    expect(before.execution).toEqual({ files: false, processes: 'missing',
      ssh: { connections: 0, pathProtectedConnections: 0 }, databases: { sqlite: null, postgres: null, mysql: null } })
    const binding = { name: 'owner-only', hostname: 'private.example.test', database: 'private_database',
      username: 'private_user', passwordRef: 'DATABASE_PASSWORD' }
    await expect(ctx.plugin(Postgres, { databases: [binding, binding] })).rejects.toThrow('unique')
    expect(owner.get().execution?.databases?.postgres).toBeNull()
    const observedPostgres: (number | null | undefined)[] = []
    ctx.on('target-protection/status-changed', () => { observedPostgres.push(owner.get().execution?.databases?.postgres) })
    const postgres = await ctx.plugin(Postgres, { databases: [binding] })
    expect(observedPostgres.at(-1)).toBe(1)
    const connectedRevision = owner.get().protection.revision
    expect(connectedRevision).toBeGreaterThan(before.protection.revision)
    const mysql = await ctx.plugin(Mysql, { databases: [{ ...binding, accountHost: '%' }] })
    const sqlite = 'setAuthorizer' in DatabaseSync.prototype
      ? await ctx.plugin(Sqlite, { databases: [{ name: 'owner-only', path: join(root, 'database.sqlite') }] }) : undefined
    expect(owner.get().execution?.databases).toEqual({ sqlite: sqlite === undefined ? null : 1, postgres: 1, mysql: 1 })
    expect(JSON.stringify(owner.get().execution)).not.toMatch(/private_|owner-only|DATABASE_PASSWORD/u)
    expect(owner.get().bindings).toBeUndefined()
    expect(() => ctx.targetProtectionSettings.getWithBindings()).toThrow(expect.objectContaining({ code: 'target-protection/owner-required' }))
    const endpoint = { hostname: 'ssh.example.test', port: 22 }
    const dropFirst = ctx.targetProtection.registerSshCoverage(true, endpoint)
    const dropSecond = ctx.targetProtection.registerSshCoverage(false, endpoint)
    const imported = owner.getWithBindings().bindings
    expect(imported).toEqual([
      { provider: 'ssh', name: endpoint.hostname, selector: { match: 'host', address: endpoint.hostname, port: 22 } },
      ...sqlite === undefined ? [] : [{
        provider: 'sqlite', name: binding.name, selector: { match: 'path', address: join(root, 'database.sqlite') },
      }],
      ...['postgres', 'mysql'].map(provider => ({ provider, name: binding.name, selector: {
        match: 'host', address: binding.hostname, port: provider === 'postgres' ? 5432 : 3306, database: binding.database,
      } })),
    ])
    expect(JSON.stringify(imported)).not.toMatch(/private_user|DATABASE_PASSWORD|passwordRef|accountHost/u)
    dropFirst()
    expect(owner.getWithBindings().bindings?.[0]?.provider).toBe('ssh')
    dropSecond()
    await postgres.dispose(); await mysql.dispose(); await sqlite?.dispose()
    expect(owner.getWithBindings().bindings).toEqual([])
    expect(observedPostgres.at(-1)).toBeNull()
    expect(owner.get().protection.revision).toBeGreaterThan(connectedRevision)
    expect(owner.get().execution?.databases).toEqual({ sqlite: null, postgres: null, mysql: null })
    await ctx.plugin(SessionProjections)
    await ctx.plugin(SandboxPolicy, { mode: 'danger-full-access', workspaceRoot: root })
    const files = await ctx.plugin(Files, {})
    const subprocess = await ctx.plugin(Subprocess)
    const executors = owner.get()
    expect(executors.execution).toMatchObject({ files: true, processes: 'admission-only' })
    expect(executors.protection.revision).toBeGreaterThan(before.protection.revision)
    const preferences = { mainlandEnabled: true, rules: [{
      id: brandString<TargetRuleId>('b8888888-8888-4888-8888-888888888888'), name: 'protected listener', enabled: true,
      kind: 'server' as const, environment: 'production' as const, protection: 'full' as const,
      match: 'host' as const, address: '127.0.0.1', port: address.port,
    }] }
    const update = { expectedRevision: before.snapshot.revision, preferences }
    await expect(ctx.targetProtectionSettings.configure(update)).rejects.toMatchObject({ code: 'target-protection/owner-required' })
    const updated = await owner.configure(update)
    expect(() => ctx.subprocess.spawn({ argv: [process.execPath, '-e', ''], cwd: root, graceMs: 1000,
      stdio: { stdin: 'ignore', stdout: { maxBytes: 128 }, stderr: { maxBytes: 128 } } }))
      .toThrow(expect.objectContaining({ code: 'TARGET_EXECUTION_UNCONFINED' }))
    expect(updated.snapshot.revision).toBe(2)
    expect(updated.protection).toMatchObject({ state: 'unavailable', capabilities: ['target-rules'] })
    expect(updated.protection.revision).toBeGreaterThan(before.protection.revision)
    await expect(owner.configure(update)).rejects.toMatchObject({ code: 'target-protection/conflict' })
    await expect(ctx.web.fetch({ url: `http://127.0.0.1:${address.port}` })).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
    expect(connected).toBe(0)
    expect(changed).toHaveBeenCalled()
    await files.dispose()
    await subprocess.dispose()
    expect(owner.get().execution).toMatchObject({ files: false, processes: 'missing' })
    expect(owner.get().protection.revision).toBeGreaterThan(updated.protection.revision)
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(BUNDLED_COUNTRY_SOURCE.buildTime) + 86_400_000)
    try {
      await ctx.plugin(Country)
      const enabled = owner.get()
      expect(enabled.protection).toMatchObject({ state: 'enabled', capabilities: ['mainland-domains', 'target-rules'] })
      expect(enabled.country).toMatchObject({ state: 'ready', attributionUrl: 'https://db-ip.com' })
      const registry = new DatabaseSync(join(root, 'rules.sqlite'))
      const replacePreferences = registry.prepare('UPDATE preferences SET value=? WHERE id=1')
      try {
        replacePreferences.run('{invalid')
        const unreadable = ctx.securityProtection.read()
        expect(unreadable).toMatchObject({ state: 'unavailable', capabilities: [] })
        expect(unreadable.revision).toBeGreaterThan(enabled.protection.revision)
        expect(ctx.securityProtection.read()).toEqual(unreadable)
        expect(() => owner.get()).toThrow(expect.objectContaining({ code: 'target-protection/unavailable' }))
        await expect(ctx.web.fetch({ url: `http://127.0.0.1:${address.port}` }))
          .rejects.toMatchObject({ code: 'TARGET_PROTECTION_UNAVAILABLE' })
        expect(connected).toBe(0)
        replacePreferences.run(JSON.stringify(enabled.snapshot.preferences))
        expect(owner.get().snapshot).toEqual(enabled.snapshot)
        expect(ctx.securityProtection.read()).toMatchObject({ state: 'enabled', capabilities: enabled.protection.capabilities })
        expect(ctx.securityProtection.read().revision).toBeGreaterThan(unreadable.revision)
      } finally { registry.close() }
      now.mockReturnValue(Date.parse(BUNDLED_COUNTRY_SOURCE.buildTime) + 46 * 86_400_000)
      expect(owner.get().protection.state).toBe('unavailable')
      now.mockReturnValue(Date.parse(BUNDLED_COUNTRY_SOURCE.buildTime) + 86_400_000)
      const beforeAuditFailure = ctx.securityProtection.read()
      expect(beforeAuditFailure.state).toBe('enabled')
      const history = owner.auditHistory()
      const writer = new DatabaseSync(auditPath)
      const target = join(root, 'audit-fault.txt')
      changed.mockClear()
      settingsChanged.mockClear()
      try {
        const { lastInsertRowid } = writer.prepare('INSERT INTO admission(record) VALUES (?)').run('{invalid')
        expect(() => owner.auditHistory()).toThrow(expect.objectContaining({ code: 'target-protection/unavailable' }))
        expect(ctx.targetProtection.auditWriteState()).toBe('ready')
        expect(ctx.securityProtection.read()).toEqual(beforeAuditFailure)
        writer.prepare('DELETE FROM admission WHERE id = ?').run(lastInsertRowid)
        expect(owner.auditHistory()).toEqual(history)
        writer.exec('BEGIN IMMEDIATE')
        await expect(ctx.targetProtection.checkLocalFile(target, 'metadata', caller.signal))
          .rejects.toMatchObject({ code: 'unavailable' })
      } finally { writer.close() }
      expect(changed).toHaveBeenCalledOnce()
      expect(settingsChanged).toHaveBeenCalledOnce()
      const auditUnavailable = ctx.securityProtection.read()
      expect(auditUnavailable).toMatchObject({ state: 'unavailable', capabilities: [] })
      expect(auditUnavailable.revision).toBeGreaterThan(beforeAuditFailure.revision)
      expect(owner.get().protection).toEqual(auditUnavailable)
      expect(owner.auditHistory()).toEqual({ ...history, state: 'unavailable' })
      await expect(ctx.targetProtection.checkLocalFile(target, 'metadata', caller.signal))
        .rejects.toMatchObject({ code: 'unavailable' })
      expect(changed).toHaveBeenCalledOnce()
      await proxy.dispose()
      expect(owner.get()).toMatchObject({ protection: { capabilities: [] }, routes: { webFetch: true, independentProxy: false } })
      await expect(owner.configure({ ...update, expectedRevision: 2 })).rejects.toMatchObject({ code: 'target-protection/unavailable' })
    } finally { now.mockRestore() }
    caller.abort()
    await expect(owner.configure({ ...update, expectedRevision: 2 })).rejects.toBe(caller.signal.reason)
    expect((await ctx.targetProtection.snapshot()).revision).toBe(2)
  } finally {
    await ctx.fiber.dispose()
    if (server.listening) await new Promise<void>((accept) => { server.close(() => { accept() }) })
    await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 })
  }
})

function assemblyInvocation(ctx: Context, method: string): RemoteInvocation {
  return {
    request: { namespace: 'targetProtectionSettings', method, args: {} }, service: 'targetProtectionSettings',
    peer: { id: brandString<PeerId>('assembly-owner'), ctx, principal: { kind: 'owner' }, interactions: 'none',
      signal: new AbortController().signal, dispose: async () => {} },
    signal: new AbortController().signal, uplink: async function *<In>(): AsyncIterable<In> {},
  }
}

it('mounts without the guarded registry and switches the profile rows for the owner', async () => {
  const ctx = new Context()
  try {
    const rows = new Map<string, boolean>([...UNGUARDED, 'web'].map(id => [id, false]))
    let fetchProvider = 'http'
    let managed = true
    const names = new Map([...ORDINARY, ...GUARDED].map(row => [row.id, row.name]))
    const switchRows = vi.fn(async (change: RowSwitch, action: 'apply' | 'restore') => {
      for (const { id } of change.off) rows.set(id, action === 'apply')
      for (const row of change.insert) {
        if (action === 'apply') rows.set(row.id, row.off === true)
        else rows.delete(row.id)
      }
    })
    const editor: Pick<Context['configEditor'], 'entries' | 'ownsSwitch' | 'switchRows'> = {
      entries: () => [...rows].map(([id, disabled]) => ({
        options: { id, name: names.get(id), ...id === 'web' ? { config: { fetchProvider } } : {} },
        disabled, fiber: { state: FiberState.ACTIVE },
      })) as ReturnType<Context['configEditor']['entries']>,
      ownsSwitch: () => managed,
      switchRows,
    }
    ctx.provide('configEditor', editor as Context['configEditor'])
    await ctx.plugin(Settings)
    expect(ctx.get('securityProtection')).toBeUndefined()
    const owner = ctx.extend({ invocation: assemblyInvocation(ctx, 'enable') }).targetProtectionSettings
    expect(() => owner.get()).toThrow(expect.objectContaining({ code: 'target-protection/not-mounted' }))
    expect(owner.assembly()).toEqual({ state: 'off', problems: [] })
    const pending = owner.enable()
    await expect(owner.disable()).rejects.toMatchObject({ code: 'target-protection/busy' })
    expect(await pending).toEqual({ state: 'on', problems: [] })
    expect(switchRows).toHaveBeenCalledWith({ off: ORDINARY, insert: GUARDED }, 'apply')
    expect(await owner.enable()).toEqual({ state: 'on', problems: [] })
    managed = false
    expect(owner.assembly()).toEqual({ state: 'on', problems: [{ row: 'target-protection', problem: 'custom' }] })
    await expect(owner.disable()).rejects.toMatchObject({ code: 'target-protection/assembly-failed' })
    managed = true
    rows.set('target-protected-fs', true)
    expect(owner.assembly()).toEqual({ state: 'partial', problems: [{ row: 'target-protected-fs', problem: 'inactive' }] })
    rows.set('target-protected-fs', false)
    names.set('target-protected-fs', 'other')
    expect(owner.assembly().state).toBe('partial')
    names.set('target-protected-fs', '@deepseek-ai/dsh-target-protection/fs')
    switchRows.mockRejectedValueOnce('no profile lock')
    await expect(owner.disable()).rejects.toMatchObject({ code: 'target-protection/assembly-failed', message: 'no profile lock' })
    expect(owner.assembly().state).toBe('on')
    expect(await owner.disable()).toEqual({ state: 'off', problems: [] })
    expect(await owner.disable()).toEqual({ state: 'off', problems: [] })
    expect(switchRows).toHaveBeenCalledTimes(3)
    expect(switchRows).toHaveBeenLastCalledWith({ off: ORDINARY, insert: GUARDED }, 'restore')
    rows.delete('fs-sandbox'); rows.set('subprocess', true); fetchProvider = 'deepseek'
    const blocked = { state: 'off', problems: [
      { row: 'fs-sandbox', problem: 'missing' }, { row: 'subprocess', problem: 'off' }, { row: 'web', problem: 'fetch-provider' },
    ] }
    expect(owner.assembly()).toEqual(blocked)
    await expect(owner.enable()).rejects.toMatchObject({ code: 'target-protection/assembly-failed',
      message: 'Target protection cannot be switched: fs-sandbox (missing), subprocess (off), web (fetch-provider)' })
    expect(switchRows).toHaveBeenCalledTimes(3)
    rows.set('target-protected-fs', true); rows.set('target-protected-rea', false)
    expect(owner.assembly()).toEqual({ state: 'partial', problems: [
      { row: 'fs-sandbox', problem: 'missing' }, { row: 'subprocess', problem: 'off' },
      { row: 'target-protected-fs', problem: 'added' }, { row: 'target-protected-rea', problem: 'added' },
      { row: 'web', problem: 'fetch-provider' },
    ] })
    await expect(owner.disable()).rejects.toMatchObject({ code: 'target-protection/assembly-failed' })
    expect(switchRows).toHaveBeenCalledTimes(3)
    names.set('rea', 'other')
    expect(owner.assembly().problems).toContainEqual({ row: 'rea', problem: 'custom' })
    names.set('rea', '@deepseek-ai/dsh-rea')
    rows.clear(); for (const id of [...UNGUARDED, 'web']) rows.set(id, false)
    fetchProvider = 'http'
    switchRows.mockRejectedValueOnce(new Error('Configuration entry "rea" is not switched on'))
    await expect(owner.enable()).rejects.toMatchObject({ code: 'target-protection/assembly-failed',
      message: 'Configuration entry "rea" is not switched on' })
    expect(() => ctx.targetProtectionSettings.assembly()).toThrow(expect.objectContaining({ code: 'target-protection/owner-required' }))
    await expect(ctx.targetProtectionSettings.enable()).rejects.toMatchObject({ code: 'target-protection/owner-required' })
    await expect(ctx.targetProtectionSettings.disable()).rejects.toMatchObject({ code: 'target-protection/owner-required' })
  } finally { await ctx.fiber.dispose() }
})

it('reports a Host without a configuration editor and refuses to switch it', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(Settings)
    const owner = ctx.extend({ invocation: assemblyInvocation(ctx, 'enable') }).targetProtectionSettings
    const unswitchable = { state: 'off', problems: [{ row: 'config-editor', problem: 'editor' }] }
    expect(owner.assembly()).toEqual(unswitchable)
    const refused = { code: 'target-protection/assembly-failed', message: 'Target protection cannot be switched: config-editor (editor)' }
    await expect(owner.enable()).rejects.toMatchObject(refused)
    await expect(owner.disable()).rejects.toMatchObject(refused)
  } finally { await ctx.fiber.dispose() }
})
