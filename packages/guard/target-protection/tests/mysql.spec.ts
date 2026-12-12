import { prepareMemorySession, publishMemorySession } from '@deepseek-ai/dsh-agent-loop-testkit'
/** MySQL verifies admissions before TCP and releases active handshakes on policy changes. */
import { Context } from '@deepseek-ai/cordis'
import Credentials from '@deepseek-ai/dsh-credentials-local'
import SessionStore from '@deepseek-ai/dsh-session-store'
import { SessionId } from '@deepseek-ai/dsh-session'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createServer, type Socket } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { expect, it, onTestFinished, vi } from 'vitest'
import TargetProtection from '../src/index.ts'
import MysqlAudit from '../src/mysql.ts'
import { TargetStore } from '../src/store.ts'
import { checkMysqlWriteGrants, mysqlWriteInput, mysqlWriteStatement } from '../src/mysql-write.ts'
import type { TargetRuleId } from '../src/types.ts'

async function fixture(holdHandshake = false, audit = false) {
  const root = await mkdtemp(join(tmpdir(), 'dshu-mysql-policy-'))
  const ctx = new Context()
  const sockets = new Set<Socket>()
  const accepted = Promise.withResolvers<undefined>()
  const closed = Promise.withResolvers<undefined>()
  let connections = 0
  const server = createServer((socket) => {
    connections++
    sockets.add(socket)
    socket.once('close', () => { sockets.delete(socket); closed.resolve(undefined) })
    accepted.resolve(undefined)
    if (!holdHandshake) socket.destroy()
  })
  onTestFinished(async () => {
    try { await ctx.fiber.dispose() }
    finally {
      for (const socket of sockets) socket.destroy()
      try {
        if (server.listening) await new Promise<void>((resolve, reject) => {
          server.close((error) => { if (error) reject(error); else resolve() })
        })
      } finally { await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }) }
    }
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const endpoint = server.address()
  if (endpoint === null || typeof endpoint === 'string') throw new Error('Missing fixture listener')
  await ctx.plugin(Credentials, { path: join(root, 'credentials.yml'), dshHome: root, watch: false })
  if (audit) await ctx.plugin(SessionStore)
  const rulesPath = join(root, 'rules.sqlite')
  const owner = await ctx.plugin(TargetProtection, { path: rulesPath, hostsFile: '',
    ...audit ? { auditPath: join(root, 'audit.sqlite') } : {} })
  const binding = { name: 'owned', hostname: '127.0.0.1', tlsServerName: 'mysql.fixture.test', port: endpoint.port,
    database: 'fixture', username: 'audit', accountHost: '%', passwordRef: 'DSHU_FIXTURE_MYSQL' }
  const rule = (address: string) => ({ id: brandString<TargetRuleId>(randomUUID()), name: 'owned production fixture', enabled: true,
    kind: 'database' as const, match: 'host' as const, address, port: endpoint.port, database: 'fixture',
    environment: 'production' as const, protection: 'full' as const })
  const serverRule = (address: string) => {
    const { database: _database, ...fields } = rule(address)
    return { ...fields, kind: 'server' as const }
  }
  return { root, ctx, owner, binding, rule, serverRule, rulesPath, accepted: accepted.promise, closed: closed.promise,
    connections: () => connections }
}

it.each(['127.0.0.1', 'mysql.fixture.test'])('rejects the protected %s identity before TCP', async (address) => {
  const { ctx, binding, rule, connections } = await fixture()
  await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [rule(address)] }, 1)
  await ctx.plugin(MysqlAudit, { databases: [binding] })
  await expect(ctx.mysqlAudit.inspect('owned', AbortSignal.timeout(5_000))).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  expect(connections()).toBe(0)
})

it('enforces mapped MySQL production resources before opening either audit or mutation connections', async () => {
  const h = await fixture()
  const resource = { id: brandString<TargetRuleId>(randomUUID()), name: 'central MySQL database', enabled: true,
    kind: 'database' as const, match: 'path' as const, address: join(h.root, 'central-database.sqlite'),
    environment: 'production' as const, protection: 'full' as const }
  await h.ctx.targetProtection.configure({ mainlandEnabled: false, rules: [resource] }, 1)
  await h.ctx.plugin(MysqlAudit, { databases: [{ ...h.binding, resourceIds: [resource.id], testTables: ['items'] }] })
  const signal = AbortSignal.timeout(5_000)
  await expect(h.ctx.mysqlAudit.inspect('owned', signal)).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  await expect(h.ctx.mysqlAudit.writeTest('owned', { operation: 'delete', table: 'items', where: { id: 1 } }, signal))
    .rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  expect(h.connections()).toBe(0)
})

it('rejects an unknown MySQL resource reference at activation', async () => {
  const h = await fixture()
  await expect(h.ctx.plugin(MysqlAudit, { databases: [{ ...h.binding, resourceIds: [randomUUID()] }] }))
    .rejects.toMatchObject({ code: 'TARGET_IDENTITY_UNVERIFIED' })
  expect(h.ctx.get('mysqlAudit')).toBeUndefined()
  expect(h.connections()).toBe(0)
})

it('does not bypass an unresolved production path through a binding without resource associations', async () => {
  const h = await fixture()
  const resource = { id: brandString<TargetRuleId>(randomUUID()), name: 'unresolved production database', enabled: true,
    kind: 'database' as const, match: 'path' as const, address: join(h.root, 'central-database.sqlite'),
    environment: 'production' as const, protection: 'full' as const }
  await h.ctx.targetProtection.configure({ mainlandEnabled: false, rules: [resource,
    { ...h.rule(h.binding.hostname), environment: 'test' }, { ...h.serverRule(h.binding.hostname), environment: 'test' },
  ] }, 1)
  await h.ctx.plugin(MysqlAudit, { databases: [{ ...h.binding, testTables: ['items'] }] })
  const signal = AbortSignal.timeout(5_000)
  await expect(h.ctx.mysqlAudit.inspect('owned', signal)).rejects.toMatchObject({ code: 'TARGET_IDENTITY_UNVERIFIED' })
  await expect(h.ctx.mysqlAudit.writeTest('owned', { operation: 'delete', table: 'items', where: { id: 1 } }, signal))
    .rejects.toMatchObject({ code: 'TARGET_IDENTITY_UNVERIFIED' })
  expect(h.connections()).toBe(0)
})

it('admits an explicitly mapped MySQL test resource and cancels its owned handshake without database effects', async () => {
  const h = await fixture(true), id = brandString<TargetRuleId>(randomUUID())
  await h.ctx.credentials.set(credentialRef(h.binding.passwordRef), 'owned fixture password')
  await h.ctx.targetProtection.configure({ mainlandEnabled: false, rules: [
    { id, name: 'central test database', enabled: true, kind: 'database', match: 'path', address: join(h.root, 'test-database.sqlite'),
      environment: 'test', protection: 'full' },
    { ...h.serverRule(h.binding.hostname), environment: 'test' },
  ] }, 1)
  await h.ctx.plugin(MysqlAudit, { databases: [{ ...h.binding, resourceIds: [id], testTables: ['items'] }] })
  const controller = new AbortController()
  const request = h.ctx.mysqlAudit.writeTest('owned', { operation: 'delete', table: 'items', where: { id: 1 } }, controller.signal)
  const rejected = expect(request).rejects.toMatchObject({ code: 'MYSQL_CANCELLED' })
  try {
    await Promise.race([h.accepted, rejected.then(() => { throw new Error('Missing mapped test handshake') })])
    controller.abort()
    await rejected
    await h.closed
    expect(h.connections()).toBe(1)
  } finally { controller.abort() }
})

it('refuses missing credentials and withdraws when the rule owner is disposed', async () => {
  const { ctx, owner, binding, connections } = await fixture()
  await ctx.plugin(MysqlAudit, { databases: [binding] })
  const provider = ctx.mysqlAudit
  await expect(provider.inspect('owned', AbortSignal.timeout(5_000))).rejects.toMatchObject({ code: 'MYSQL_CREDENTIAL_UNAVAILABLE' })
  await owner.dispose()
  expect(ctx.get('mysqlAudit')).toBeUndefined()
  await expect(provider.inspect('owned', AbortSignal.timeout(5_000))).rejects.toThrow()
  expect(connections()).toBe(0)
})

it('requires a certificate identity for an IP binding and preserves DNS binding identity', async () => {
  const { ctx, binding } = await fixture()
  const { tlsServerName: _tlsServerName, ...withoutName } = binding
  await expect(Promise.resolve(ctx.plugin(MysqlAudit, { databases: [withoutName] })))
    .rejects.toMatchObject({ code: 'MYSQL_TLS_NAME_REQUIRED' })
  await expect(Promise.resolve(ctx.plugin(MysqlAudit, { databases: [{ ...binding, hostname: 'original.fixture.test' }] })))
    .rejects.toMatchObject({ code: 'MYSQL_TLS_NAME_REQUIRED' })
})

it('retains MySQL audit policy until a pending handshake closes', async () => {
  const { ctx, binding, rule, rulesPath, accepted, closed, connections } = await fixture(true)
  await ctx.credentials.set(credentialRef(binding.passwordRef), 'owned fixture password')
  await ctx.plugin(MysqlAudit, { databases: [binding] })
  const writer = await TargetStore.open(rulesPath, 0)
  const before = writer.snapshot()
  const abort = new AbortController()
  const operation = ctx.mysqlAudit.inspect('owned', abort.signal).catch((error: unknown) => error)
  try {
    await Promise.race([accepted, operation.then(() => { throw new Error('Missing handshake barrier') })])
    expect(() => writer.configure(before.preferences, before.revision)).toThrow(expect.objectContaining({ code: 'busy' }))
    const saved = await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [rule(binding.hostname)] }, before.revision)
    await expect(operation).resolves.toMatchObject({ code: 'MYSQL_CANCELLED' })
    await closed
    expect(writer.snapshot().revision).toBe(saved.revision)
  } finally {
    abort.abort()
    await operation
    writer.close()
  }
  await expect(ctx.mysqlAudit.inspect('owned', AbortSignal.timeout(5_000))).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  expect(connections()).toBe(1)
})

it('closes the MySQL handshake when the initiating audit Session closes', async () => {
  const { ctx, binding, accepted, closed } = await fixture(true, true)
  await ctx.credentials.set(credentialRef(binding.passwordRef), 'owned fixture password')
  await ctx.plugin(MysqlAudit, { databases: [binding] })
  const id = SessionId('mysql-audit-closing')
  const source = prepareMemorySession(ctx, id), detach = ctx.sessions.enter(source)
  onTestFinished(detach)
  ctx.sessions.announce(source)
  const check = ctx.targetProtection.checkConnection.bind(ctx.targetProtection)
  let operationSignal: AbortSignal | undefined
  const observed = vi.spyOn(ctx.targetProtection, 'checkConnection').mockImplementation((...args) => {
    operationSignal = args[5]
    return check(...args)
  })
  const controller = new AbortController(), run = ctx.targetProtection.bindAuditSession(id)
  const result = run(() => ctx.mysqlAudit.inspect('owned', controller.signal)).catch((error: unknown) => error)
  try {
    await Promise.race([accepted, result.then(() => { throw new Error('Missing MySQL handshake barrier') })])
    detach()
    const replacement = publishMemorySession(ctx, id)
    expect(operationSignal?.aborted).toBe(true)
    await expect(result).resolves.toMatchObject({ code: 'MYSQL_CANCELLED' })
    await closed
    expect(replacement.snapshotEvents()).toEqual([])
    expect(ctx.targetProtection.auditHistory().state).toBe('ready')
  } finally {
    controller.abort()
    await result
    observed.mockRestore()
  }
})

const mutation = { operation: 'update', table: 'items', values: { name: 'a?; --' }, where: { id: 7 } }

it('binds all values and rejects unscoped mutations', async () => {
  const { ctx, binding, connections } = await fixture()
  await ctx.plugin(MysqlAudit, { databases: [{ ...binding, testTables: ['items'] }] })
  await expect(ctx.mysqlAudit.writeTest('owned', { ...mutation, where: {} }, new AbortController().signal))
    .rejects.toMatchObject({ code: 'MYSQL_INVALID_WRITE' })
  await expect(ctx.mysqlAudit.writeTest('owned', { ...mutation, table: 'production.items' }, new AbortController().signal))
    .rejects.toMatchObject({ code: 'MYSQL_INVALID_WRITE' })
  expect(mysqlWriteStatement('fixture', mysqlWriteInput.parse(mutation), 2)).toEqual({
    target: '`fixture`.`items`', sql: 'UPDATE `fixture`.`items` SET `name` = ? WHERE `id` <=> ? LIMIT 2', values: ['a?; --', 7],
  })
  expect(connections()).toBe(0)
})

it('requires exact dedicated server and database rules and refuses a production database on that instance', async () => {
  const { ctx, binding, rule, serverRule, connections } = await fixture()
  await ctx.plugin(MysqlAudit, { databases: [{ ...binding, testTables: ['items'] }] })
  const database = { ...rule(binding.hostname), environment: 'test' as const }
  const server = { ...serverRule(binding.hostname), environment: 'test' as const }
  const write = () => ctx.mysqlAudit.writeTest('owned', mutation, new AbortController().signal)
  await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [database] }, 1)
  await expect(write()).rejects.toMatchObject({ code: 'MYSQL_TEST_ONLY' })
  await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [database, server] }, 2)
  await expect(write()).rejects.toMatchObject({ code: 'MYSQL_CREDENTIAL_UNAVAILABLE' })
  await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [
    database, server, { ...rule(binding.tlsServerName), database: 'other' },
  ] }, 3)
  await expect(write()).rejects.toMatchObject({ code: 'TARGET_IDENTITY_UNVERIFIED' })
  await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [database, server, serverRule(binding.tlsServerName)] }, 4)
  await expect(write()).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  expect(connections()).toBe(0)
})

it('waits for the dedicated write handshake to close before publishing protection changes', async () => {
  const { ctx, binding, rule, serverRule, accepted, closed, connections } = await fixture(true)
  const database = { ...rule(binding.hostname), environment: 'test' as const }
  const server = { ...serverRule(binding.hostname), environment: 'test' as const }
  await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [database, server] }, 1)
  await ctx.credentials.set(credentialRef(binding.passwordRef), 'owned fixture password')
  await ctx.plugin(MysqlAudit, { databases: [{ ...binding, testTables: ['items'] }] })
  const operation = ctx.mysqlAudit.writeTest('owned', mutation, AbortSignal.timeout(5_000))
  const rejection = expect(operation).rejects.toMatchObject({ code: 'MYSQL_CANCELLED' })
  await Promise.race([accepted, rejection.then(() => { throw new Error('Missing write handshake barrier') })])
  await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [rule(binding.hostname)] }, 2)
  await rejection
  await closed
  expect(connections()).toBe(1)
})

it('admits a shared test schema only by exact rule and protects production case aliases before TCP', async () => {
  const { ctx, binding, rule, serverRule, connections } = await fixture()
  await ctx.plugin(MysqlAudit, { databases: [{ ...binding, testTables: ['items'], sharedTestWrites: true }] })
  const database = { ...rule(binding.hostname), environment: 'test' as const }
  const production = { ...rule(binding.tlsServerName), database: 'other' }
  const write = () => ctx.mysqlAudit.writeTest('owned', mutation, AbortSignal.timeout(5_000))
  await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [production] }, 1)
  await expect(write()).rejects.toMatchObject({ code: 'MYSQL_TEST_ONLY' })
  await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [production, database] }, 2)
  await expect(write()).rejects.toMatchObject({ code: 'MYSQL_CREDENTIAL_UNAVAILABLE' })
  await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [database, { ...production, database: 'FIXTURE' }] }, 3)
  await expect(write()).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  await ctx.targetProtection.configure({ mainlandEnabled: false, rules: [database, serverRule(binding.tlsServerName)] }, 4)
  await expect(write()).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  expect(connections()).toBe(0)
})

it('limits shared grants to approved tables and the global foreign-key inspection privilege', () => {
  const binding = { database: 'fixture', username: 'audit', accountHost: '%', testTables: ['items'], sharedTestWrites: true }
  const write = mysqlWriteInput.parse(mutation)
  const direct = ['GRANT SELECT, UPDATE, TRIGGER ON `fixture`.`items` TO `audit`@`%`']
  const process = ['GRANT PROCESS ON *.* TO `audit`@`%`']
  expect(() => { checkMysqlWriteGrants([process, direct], binding, write) }).not.toThrow()
  expect(() => { checkMysqlWriteGrants([direct], binding, write) }).toThrow(expect.objectContaining({ code: 'MYSQL_TEST_GRANTS' }))
  expect(() => { checkMysqlWriteGrants([['GRANT SELECT, PROCESS ON *.* TO `audit`@`%`'], direct], binding, write) })
    .toThrow(expect.objectContaining({ code: 'MYSQL_TEST_GRANTS' }))
  expect(() => { checkMysqlWriteGrants([process, direct], { ...binding, sharedTestWrites: false }, write) })
    .toThrow(expect.objectContaining({ code: 'MYSQL_TEST_GRANTS' }))
})

it('rejects empty shared table lists and system database bindings at configuration load', async () => {
  const { ctx, binding } = await fixture()
  await expect(Promise.resolve(ctx.plugin(MysqlAudit, { databases: [{ ...binding, sharedTestWrites: true }] })))
    .rejects.toMatchObject({ code: 'MYSQL_TEST_ONLY' })
  await expect(Promise.resolve(ctx.plugin(MysqlAudit, { databases: [
    { ...binding, database: 'MYSQL', sharedTestWrites: true, testTables: ['user'] },
  ] }))).rejects.toMatchObject({ code: 'MYSQL_TEST_ONLY' })
})

it.each([
  'GRANT SELECT, UPDATE ON `fixture`.`items` TO `audit`@`%`',
  'GRANT SELECT, UPDATE, TRIGGER ON `fixture`.* TO `audit`@`%`',
  'GRANT SELECT, UPDATE, TRIGGER ON `fixture`.`items` TO `audit`@`%` WITH GRANT OPTION',
  'GRANT `production_admin`@`%` TO `audit`@`%`',
  'GRANT UPDATE ON `production`.`items` TO `audit`@`%`',
])('rejects an incomplete or elevated grant in a write account', (grant) => {
  const binding = { database: 'fixture', username: 'audit', accountHost: '%', testTables: ['items'] }
  expect(() => { checkMysqlWriteGrants([[grant]], binding, mysqlWriteInput.parse(mutation)) })
    .toThrow(expect.objectContaining({ code: 'MYSQL_TEST_GRANTS' }))
})
