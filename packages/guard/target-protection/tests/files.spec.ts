/** Actual local file effects, policy changes and owner-resource denial. @module */
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm, symlink, link, unlink, stat } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { Context } from '@deepseek-ai/cordis'
import { FsTargetKey, type FsTarget } from '@deepseek-ai/dsh-fs'
import SandboxPolicy from '@deepseek-ai/dsh-sandbox-policy'
import SessionProjections from '@deepseek-ai/dsh-session-projection'
import { afterEach, expect, it, vi } from 'vitest'
import { LocalFileSystem } from '@deepseek-ai/dsh-fs-local'
import TargetProtection from '../src/index.ts'
import TargetFileSystem from '../src/fs.ts'
import { TargetStore } from '../src/store.ts'
import type { TargetRule, TargetRuleId } from '../src/types.ts'
import { brandString } from '@deepseek-ai/dsh-brand'
import { canonicalLocalPath, resolveLocalPathIdentity } from '../src/file-identity.ts'

const contexts: Context[] = [], roots: string[] = []
const unblock: (() => void)[] = []
afterEach(async () => {
  for (const release of unblock.splice(0)) release()
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

function target(path: string): FsTarget { return { targetKey: FsTargetKey(path), displayPath: path } }
function rule(path: string, overrides: Partial<TargetRule> = {}): TargetRule {
  return { id: brandString<TargetRuleId>(randomUUID()), name: 'owned fixture resource', enabled: true, kind: 'database',
    environment: 'production', protection: 'full', match: 'path', address: path, ...overrides }
}
async function harness(audit = false) {
  const root = await mkdtemp(join(tmpdir(), 'dshu-target-files-')); roots.push(root)
  const workspace = join(root, 'workspace'); await mkdir(workspace)
  const ctx = new Context(); contexts.push(ctx)
  await ctx.plugin(SessionProjections)
  await ctx.plugin(SandboxPolicy, { mode: 'danger-full-access', workspaceRoot: workspace })
  const store = join(root, 'owner', 'targets.sqlite')
  const policy = await ctx.plugin(TargetProtection, { path: store, hostsFile: '',
    ...audit ? { auditPath: join(root, 'owner', 'audit.sqlite') } : {} })
  await ctx.plugin(TargetFileSystem, { cwd: workspace })
  const configure = async (rules: TargetRule[]) => {
    const before = await ctx.targetProtection.snapshot()
    await ctx.targetProtection.configure({ mainlandEnabled: false, rules }, before.revision)
  }
  return { ctx, fs: ctx.fs as TargetFileSystem, root, workspace, store, policy, configure }
}

it('full protection rejects direct file calls and leaves existing and prospective files unchanged', async () => {
  const h = await harness(), production = join(h.workspace, 'production')
  await mkdir(production)
  const path = join(production, 'database.txt'); await writeFile(path, 'preserve')
  const stale = await h.fs.resolve(path)
  await h.configure([rule(production)])
  await expect(h.fs.resolve(path)).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  for (const operation of [
    () => h.fs.readText(stale), () => h.fs.readBytes(stale, undefined, 100),
    () => h.fs.readByteRange(stale, { offset: 0, length: 3 }), () => h.fs.stat(stale),
    () => h.fs.lstat(path), () => h.fs.streamText(stale), () => h.fs.listDir(target(production)),
    () => h.fs.watch(stale, vi.fn(), new AbortController().signal),
    () => h.fs.writeText(stale, 'overwrite'), () => h.fs.editText(stale, { oldString: 'preserve', newString: 'overwrite', replaceAll: false }),
    () => h.fs.writeText(target(join(production, 'missing', 'file.txt')), 'create'),
  ]) await expect(operation()).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  expect(await readFile(path, 'utf8')).toBe('preserve')
  expect(await readdir(production)).toEqual(['database.txt'])
})

it.each(['policy', 'caller', 'host'] as const)('closes a native watch on %s cancellation during a notification check', async (reason) => {
  const h = await harness()
  const path = join(h.workspace, 'observed.txt')
  await writeFile(path, 'before')
  const source = await h.fs.resolve(path)
  const changed = vi.fn<(error?: Error) => void>()
  const caller = new AbortController()
  const close = await h.fs.watch(source, changed, caller.signal)
  const entered = Promise.withResolvers<AbortSignal>()
  const resume = Promise.withResolvers<undefined>()
  const owner = h.ctx.targetProtection
  const check = owner.checkLocalFile.bind(owner)
  vi.spyOn(owner, 'checkLocalFile').mockImplementation(async (file, operation, signal) => {
    if (operation === 'watch') {
      entered.resolve(signal)
      await resume.promise
    }
    return await check(file, operation, signal)
  })
  let disposal: Promise<unknown> | undefined
  try {
    await writeFile(path, 'changed while the watcher was active')
    const checking = await entered.promise
    if (reason === 'policy') await h.configure([rule(path)])
    else if (reason === 'caller') caller.abort()
    else disposal = h.ctx.fiber.dispose()
    await vi.waitFor(() => { expect(checking.aborted).toBe(true) })
    const stopped = close()
    expect(close()).toBe(stopped)
    resume.resolve(undefined)
    await stopped
    if (reason === 'policy') {
      expect(changed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: 'TARGET_SETTINGS_CHANGED' }))
    } else expect(changed).not.toHaveBeenCalled()
  } finally {
    resume.resolve(undefined)
    caller.abort()
    await close()
    await disposal
  }
})

it('rechecks a newly observed directory entry before delivering a change', async () => {
  const h = await harness()
  const directory = join(h.workspace, 'observed')
  const protectedPath = join(h.workspace, 'protected.txt')
  await mkdir(directory)
  await writeFile(protectedPath, 'private fixture')
  await h.configure([rule(protectedPath)])
  const changed = vi.fn<(error?: Error) => void>()
  const close = await h.fs.watch(await h.fs.resolve(directory), changed, new AbortController().signal)
  try {
    await link(protectedPath, join(directory, 'alias.txt'))
    await vi.waitFor(() => {
      expect(changed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ code: 'TARGET_FULLY_PROTECTED' }))
    }, { timeout: 10_000 })
  } finally { await close() }
})

it('audit supports structured reads while a test exception cannot override production writes', async () => {
  const h = await harness(), path = join(h.workspace, 'audit.txt')
  await writeFile(path, 'audit evidence')
  const production = rule(path, { protection: 'audit' })
  await h.configure([rule(path, { environment: 'test' }), production])
  const file = await h.fs.resolve(path)
  expect(await h.fs.readText(file)).toBe('audit evidence')
  expect(Buffer.from(await h.fs.readBytes(file, undefined, 100)).toString()).toBe('audit evidence')
  expect(Buffer.from(await h.fs.readByteRange(file, { offset: 0, length: 5 })).toString()).toBe('audit')
  const chunks: string[] = []; for await (const chunk of await h.fs.streamText(file)) chunks.push(chunk)
  expect(chunks.join('')).toBe('audit evidence')
  await expect(h.fs.writeText(file, 'changed', undefined, undefined, { mode: 'danger-full-access', workspaceRoot: h.workspace }))
    .rejects.toMatchObject({ code: 'TARGET_READ_ONLY' })
  await expect(h.fs.editText(file, { oldString: 'audit', newString: 'changed', replaceAll: false })).rejects.toMatchObject({ code: 'TARGET_READ_ONLY' })
  await h.configure([rule(path, { environment: 'test' })])
  await h.fs.writeText(file, 'test target')
  expect(await readFile(path, 'utf8')).toBe('test target')
})

it('preserves the physical filename spelling used by the local executor', async () => {
  const h = await harness(), path = join(h.workspace, 'MixedCase.txt')
  await writeFile(path, 'original'); await h.configure([])
  const file = await h.fs.resolve(path)
  expect(String(file.targetKey)).toMatch(/[\\/]MixedCase\.txt$/u)
  await h.fs.writeText(file, 'same file')
  expect(await readFile(path, 'utf8')).toBe('same file')
})

it.each(['full', 'audit'] as const)('guards both rename endpoints and deletion under %s production rules', async (protection) => {
  const h = await harness(), sourcePath = join(h.workspace, 'source'), destinationPath = join(h.workspace, 'destination')
  await writeFile(sourcePath, 'keep')
  const source = await h.fs.resolve(sourcePath), destination = await h.fs.resolve(destinationPath)
  const version = (await h.fs.stat(source))!.version
  const code = protection === 'full' ? 'TARGET_FULLY_PROTECTED' : 'TARGET_READ_ONLY'
  await h.configure([rule(sourcePath, { protection }), rule(sourcePath, { environment: 'test' })])
  await expect(h.fs.removeFile(source, { version })).rejects.toMatchObject({ code })
  await expect(h.fs.renameFile(source, destination, { version })).rejects.toMatchObject({ code })
  await expect(h.fs.patchText(source, [], { version })).rejects.toMatchObject({ code })
  await expect(h.fs.deleteFile(source, { version })).rejects.toMatchObject({ code })
  await expect(h.fs.moveFile(source, destination, { expectedSource: { version } })).rejects.toMatchObject({ code })
  await h.configure([rule(destinationPath, { protection })])
  await expect(h.fs.renameFile(source, destination, { version })).rejects.toMatchObject({ code })
  await expect(h.fs.moveFile(source, destination, { expectedSource: { version } })).rejects.toMatchObject({ code })
  expect(await readFile(sourcePath, 'utf8')).toBe('keep')
  await expect(readFile(destinationPath)).rejects.toMatchObject({ code: 'ENOENT' })
})

it('allows a test file move and deletion beside an unrelated protected directory', async () => {
  const h = await harness(), path = join(h.workspace, 'test.bin'), protectedDirectory = join(h.workspace, 'production')
  await mkdir(protectedDirectory); await writeFile(path, 'test contents')
  await h.configure([rule(protectedDirectory), rule(path, { environment: 'test' })])
  const source = await h.fs.resolve(path), destination = await h.fs.resolve(join(h.workspace, 'renamed.bin'))
  await h.fs.renameFile(source, destination, { version: (await h.fs.stat(source))!.version })
  expect(await readFile(destination.targetKey, 'utf8')).toBe('test contents')
  await h.fs.removeFile(destination, { version: (await h.fs.stat(destination))!.version })
  await expect(readFile(destination.targetKey)).rejects.toMatchObject({ code: 'ENOENT' })
})

it.each(['remove', 'rename', 'patch', 'delete', 'move'] as const)('rechecks cross-connection rules before %s makes its first effect', async (operation) => {
  const h = await harness(), path = join(h.workspace, 'source'); await writeFile(path, 'keep')
  await h.configure([])
  const source = await h.fs.resolve(path), destination = await h.fs.resolve(join(h.workspace, 'destination'))
  const expected = { version: (await h.fs.stat(source))!.version }
  const other = await TargetStore.open(h.store, 1000)
  try {
    const protect = () => {
      const current = other.snapshot()
      other.configure({ mainlandEnabled: false, rules: [rule(path)] }, current.revision)
    }
    h.fs.internals.beforeFileMutation = protect
    h.fs.internals.inspectTemp = protect
    h.fs.internals.inspectBeforeMutation = protect
    const mutate = {
      remove: () => h.fs.removeFile(source, expected),
      rename: () => h.fs.renameFile(source, destination, expected),
      patch: () => h.fs.patchText(source, [{ lineNumber: 1, oldLines: ['keep'], newLines: ['changed'], isEndOfFile: true }], expected),
      delete: () => h.fs.deleteFile(source, expected),
      move: () => h.fs.moveFile(source, destination, { expectedSource: expected }),
    }
    await expect(mutate[operation]()).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
    expect(await readFile(path, 'utf8')).toBe('keep')
    await expect(readFile(destination.targetKey)).rejects.toMatchObject({ code: 'ENOENT' })
  } finally { other.close() }
})

it.each(['rename', 'move'] as const)('refuses a rule revision change between final %s endpoint checks', async (operation) => {
  const h = await harness(), path = join(h.workspace, 'source'); await writeFile(path, 'keep')
  await h.configure([])
  const source = await h.fs.resolve(path), destination = await h.fs.resolve(join(h.workspace, 'destination'))
  const expected = { version: (await h.fs.stat(source))!.version }, other = await TargetStore.open(h.store, 1000)
  let armed = false
  const arm = () => { armed = true }
  h.fs.internals.beforeFileMutation = arm
  h.fs.internals.inspectBeforeMutation = arm
  const owner = h.ctx.targetProtection
  // oxlint-disable-next-line typescript/unbound-method -- The spy calls the captured method with its owner.
  const check = owner.checkLocalFile
  vi.spyOn(owner, 'checkLocalFile').mockImplementation(async (file, operation, signal) => {
    const result = await check.call(owner, file, operation, signal)
    if (armed && operation === 'mutate' && file === destination.targetKey) {
      armed = false
      const current = other.snapshot()
      other.configure({ mainlandEnabled: false, rules: [rule(path)] }, current.revision)
    }
    return result
  })
  try {
    const result = operation === 'rename' ? h.fs.renameFile(source, destination, expected)
      : h.fs.moveFile(source, destination, { expectedSource: expected })
    await expect(result).rejects.toMatchObject({ code: 'conflict' })
    expect(armed).toBe(false)
    expect(await readFile(path, 'utf8')).toBe('keep')
    await expect(readFile(destination.targetKey)).rejects.toMatchObject({ code: 'ENOENT' })
  } finally { other.close() }
})

it('reports the published move destination and retains a source protected before unlink', async () => {
  const h = await harness(), path = join(h.workspace, 'source'); await writeFile(path, 'keep')
  const source = await h.fs.resolve(path), destination = await h.fs.resolve(join(h.workspace, 'destination'))
  const expectedSource = { version: (await h.fs.stat(source))!.version }
  const other = await TargetStore.open(h.store, 1000)
  try {
    h.fs.internals.removeStagingDir = async (directory) => {
      await rm(directory, { recursive: true, force: true })
      const current = other.snapshot()
      other.configure({ mainlandEnabled: false, rules: [rule(path)] }, current.revision)
    }
    await expect(h.fs.moveFile(source, destination, { expectedSource })).resolves.toMatchObject({
      sourceDeleted: false, sourceFailure: { code: 'FS_PARTIAL_MUTATION' }, destination: { operation: 'create' },
    })
    expect(await readFile(source.targetKey, 'utf8')).toBe('keep')
    expect(await readFile(destination.targetKey, 'utf8')).toBe('keep')
  } finally { other.close() }
})

it('retains native file identity precision instead of rounding large Windows file IDs', async () => {
  const h = await harness()
  for (let index = 0; index < 16; index++) {
    const path = join(h.workspace, `identity-${String(index)}.txt`)
    await writeFile(path, 'owned')
    const native = await stat(path, { bigint: true })
    const identity = await resolveLocalPathIdentity(path, new AbortController().signal)
    expect(identity.fileId).toBe(`${String(native.dev)}:${String(native.ino)}`)
  }
})

it('shares one database policy across its network identity, data file and SQLite companions', async () => {
  const h = await harness(), path = join(h.workspace, 'production.sqlite')
  const database = new DatabaseSync(path)
  try {
    database.exec("PRAGMA journal_mode=WAL; CREATE TABLE evidence(value TEXT); INSERT INTO evidence VALUES('preserve')")
    const files = [path, `${path}-wal`, `${path}-shm`]
    const before = await Promise.all(files.map(file => readFile(file)))
    const resource = rule('192.0.2.10', { match: 'host', port: 5432, database: 'production',
      aliases: [{ match: 'path', address: path }] })
    await h.configure([resource])
    for (const file of [...files, `${path}-journal`]) {
      await expect(h.fs.writeText(target(file), 'corrupt')).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
      await expect(h.fs.readBytes(target(file), undefined, 100000)).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
    }
    expect(await Promise.all(files.map(file => readFile(file)))).toEqual(before)
    expect(database.prepare('SELECT value FROM evidence').get()).toEqual({ value: 'preserve' })
    const decision = await h.ctx.targetProtection.checkLocalFile(path, 'read', new AbortController().signal)
    expect(decision.decision).toMatchObject({ allowed: false, ruleIds: [resource.id] })
    await h.configure([{ ...resource, protection: 'audit' }])
    expect((await h.fs.readBytes(await h.fs.resolve(path), undefined, 100000)).byteLength).toBeGreaterThan(0)
    await expect(h.fs.writeText(target(`${path}-wal`), 'corrupt')).rejects.toMatchObject({ code: 'TARGET_READ_ONLY' })
  } finally { database.close() }
})

it('keeps a separate test database writable while protecting another resource in the same directory', async () => {
  const h = await harness(), production = join(h.workspace, 'prod.sqlite'), testing = join(h.workspace, 'test.sqlite')
  await writeFile(production, 'production'); await writeFile(testing, 'test')
  await h.configure([rule(production), rule(testing, { environment: 'test' })])
  await h.fs.writeText(await h.fs.resolve(testing), 'changed test')
  await h.fs.writeText(await h.fs.resolve(`${testing}-wal`), 'test companion')
  expect(await readFile(testing, 'utf8')).toBe('changed test')
  expect(await readFile(`${testing}-wal`, 'utf8')).toBe('test companion')
  expect(await readFile(production, 'utf8')).toBe('production')
})

it.runIf(process.platform === 'win32')('retains a database rule for companion files belonging to verified aliases', async () => {
  const h = await harness()
  const database = join(h.workspace, 'primary.sqlite'), alias = join(h.workspace, 'archive.sqlite')
  await writeFile(database, 'fixture database')
  await link(database, alias)
  const resource = rule(database)
  await h.configure([resource])
  const signal = new AbortController().signal
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const decision = await h.ctx.targetProtection.checkLocalFile(alias + suffix, 'metadata', signal)
    expect(decision.decision).toMatchObject({ allowed: false, code: 'TARGET_FULLY_PROTECTED', ruleIds: [resource.id] })
  }
  await h.configure([{ ...resource, protection: 'audit' }])
  const decision = await h.ctx.targetProtection.checkLocalFile(alias + '-journal', 'mutate', signal)
  expect(decision.decision).toMatchObject({ allowed: false, code: 'TARGET_READ_ONLY', ruleIds: [resource.id] })
})

it('resolves directory links, changed ancestors and direct hard links before access', async () => {
  const h = await harness(), production = join(h.workspace, 'prod'), safe = join(h.workspace, 'test')
  await mkdir(production); await mkdir(safe)
  const path = join(production, 'data.txt'); await writeFile(path, 'production')
  await writeFile(join(safe, 'data.txt'), 'test')
  const alias = join(h.workspace, 'alias')
  await symlink(safe, alias, process.platform === 'win32' ? 'junction' : 'dir')
  const old = await h.fs.resolve(join(alias, 'data.txt'))
  await h.configure([rule(production)])
  await unlink(alias); await symlink(production, alias, process.platform === 'win32' ? 'junction' : 'dir')
  await expect(h.fs.readText(old)).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  await expect(h.fs.resolve(join(alias, 'missing', 'new.txt'))).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  const hard = join(h.workspace, 'hard.txt'); await link(path, hard)
  await h.configure([rule(path)])
  await expect(h.fs.readText(target(hard))).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  await h.configure([rule(production)])
  await expect(h.fs.readText(target(hard))).rejects.toMatchObject({
    code: process.platform === 'win32' ? 'TARGET_FULLY_PROTECTED' : 'TARGET_IDENTITY_UNVERIFIED',
  })
  expect(await readFile(path, 'utf8')).toBe('production')
})

it.runIf(process.platform === 'win32')('uses complete native aliases to distinguish production links from unrelated test links', async () => {
  const h = await harness(), production = join(h.workspace, 'production'), test = join(h.workspace, 'test')
  await mkdir(production); await mkdir(test)
  const source = join(test, '原稿.txt'), alias = join(test, '副本.txt')
  await writeFile(source, 'test contents'); await link(source, alias)
  await h.configure([rule(production)])
  const identity = await resolveLocalPathIdentity(alias, new AbortController().signal)
  expect(identity.aliases).toEqual(expect.arrayContaining([source, alias]))
  expect(await h.fs.readText(target(alias))).toBe('test contents')
  await h.fs.writeText(target(alias), 'test changed')
  const protectedFile = join(production, 'production.txt'), outside = join(test, 'linked-production.txt')
  await writeFile(protectedFile, 'production contents'); await link(protectedFile, outside)
  await expect(h.fs.readText(target(outside))).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  await h.configure([rule(production, { protection: 'audit' })])
  expect(await h.fs.readText(target(outside))).toBe('production contents')
  await expect(h.fs.writeText(target(outside), 'changed')).rejects.toMatchObject({ code: 'TARGET_READ_ONLY' })
  expect(await readFile(protectedFile, 'utf8')).toBe('production contents')
})

it.runIf(process.platform === 'win32')('denies hard links into an owner directory even when no production rule is enabled', async () => {
  const h = await harness(), secret = join(h.root, 'owner', 'settings.txt'), alias = join(h.workspace, 'settings-link.txt')
  await writeFile(secret, 'owner settings'); await link(secret, alias)
  const custom = new Context(); contexts.push(custom)
  await custom.plugin(TargetProtection, { path: ':memory:', hostsFile: '', ownerPaths: [join(h.root, 'owner')] })
  const current = await custom.targetProtection.snapshot()
  await custom.targetProtection.configure({ mainlandEnabled: false, rules: [] }, current.revision)
  expect((await custom.targetProtection.checkLocalFile(alias, 'read', new AbortController().signal)).decision)
    .toMatchObject({ allowed: false, code: 'TARGET_OWNER_RESOURCE' })
})

it('protects the registry and its sidecars even when ordinary target rules are disabled', async () => {
  const h = await harness(); await h.configure([])
  const before = await readFile(h.store)
  for (const path of [h.store, `${h.store}-wal`, `${h.store}-journal`]) {
    await expect(h.fs.writeText(target(path), 'corrupt')).rejects.toMatchObject({ code: 'TARGET_OWNER_RESOURCE' })
  }
  await expect(h.fs.readBytes(target(h.store), undefined, 100000)).rejects.toMatchObject({ code: 'TARGET_OWNER_RESOURCE' })
  const alias = join(h.workspace, 'rule-copy.sqlite'); await link(h.store, alias)
  await expect(h.fs.writeText(target(alias), 'corrupt')).rejects.toMatchObject({ code: 'TARGET_OWNER_RESOURCE' })
  expect(await readFile(h.store)).toEqual(before)
  expect((await h.ctx.targetProtection.snapshot()).preferences.rules).toEqual([])
})

it('rechecks another connection’s rules at atomic publication and removes staging residue', async () => {
  const h = await harness(), path = join(h.workspace, 'current.txt')
  await writeFile(path, 'before'); await h.configure([])
  const other = await TargetStore.open(h.store, 1000)
  try {
    h.fs.internals.inspectTemp = () => {
      const current = other.snapshot()
      other.configure({ mainlandEnabled: false, rules: [rule(path)] }, current.revision)
    }
    await expect(h.fs.writeText(target(path), 'after')).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
    expect(await readFile(path, 'utf8')).toBe('before')
    expect(await readdir(h.workspace)).toEqual(['current.txt'])
  } finally { other.close() }
})

it('requires one rule revision for file and directory read results', async () => {
  const h = await harness(), path = join(h.workspace, 'fixture.txt')
  await writeFile(path, 'fixture')
  const other = await TargetStore.open(h.store, 1000)
  const update = () => {
    const { revision } = other.snapshot()
    other.configure({ mainlandEnabled: false, rules: [] }, revision)
  }
  try {
    vi.spyOn(LocalFileSystem.prototype, 'readText').mockImplementationOnce(async () => {
      update()
      return 'fixture result'
    })
    await expect(h.fs.readText(target(path))).rejects.toMatchObject({ code: 'TARGET_SETTINGS_CHANGED' })
    vi.spyOn(LocalFileSystem.prototype, 'listDir').mockImplementationOnce(async () => {
      update()
      return []
    })
    await expect(h.fs.listDir(target(h.workspace))).rejects.toMatchObject({ code: 'TARGET_SETTINGS_CHANGED' })
    expect(await h.fs.readText(target(path))).toBe('fixture')
  } finally { other.close() }
})

it('closes a text stream when its rule revision changes before a chunk is returned', async () => {
  const h = await harness(), path = join(h.workspace, 'fixture.txt')
  await writeFile(path, 'fixture')
  const other = await TargetStore.open(h.store, 1000)
  const close = vi.fn(async () => ({ done: true as const, value: undefined }))
  const source = {
    [Symbol.asyncIterator]: () => ({
      next: async () => {
        const { revision } = other.snapshot()
        other.configure({ mainlandEnabled: false, rules: [] }, revision)
        return { done: false as const, value: 'fixture chunk' }
      },
      return: close,
    }),
  }
  vi.spyOn(LocalFileSystem.prototype, 'streamText').mockResolvedValueOnce(source)
  try {
    const stream = await h.fs.streamText(target(path))
    await expect(stream[Symbol.asyncIterator]().next()).rejects.toMatchObject({ code: 'TARGET_SETTINGS_CHANGED' })
    expect(close).toHaveBeenCalledOnce()
  } finally { other.close() }
})

it.each(['return', 'throw'] as const)('closes an admitted text stream on %s before the first read', async (operation) => {
  const h = await harness(), path = join(h.workspace, 'unopened.txt')
  await writeFile(path, 'fixture')
  const next = vi.fn(async () => ({ done: false as const, value: 'fixture' }))
  const close = vi.fn(async () => ({ done: true as const, value: undefined }))
  vi.spyOn(LocalFileSystem.prototype, 'streamText').mockResolvedValueOnce({
    [Symbol.asyncIterator]: () => ({ next, return: close }),
  })

  const stream = await h.fs.streamText(target(path))
  const reader = stream[Symbol.asyncIterator]()
  if (operation === 'return') {
    await expect(reader.return?.()).resolves.toMatchObject({ done: true })
  } else {
    const failure = new Error('stop reading')
    await expect(reader.throw?.(failure)).rejects.toBe(failure)
  }
  expect(next).not.toHaveBeenCalled()
  expect(close).toHaveBeenCalledOnce()
  await h.policy.dispose()
  expect(close).toHaveBeenCalledOnce()
})

it('revokes an unopened stream and old provider references when policy or lifetime changes', async () => {
  const h = await harness(), path = join(h.workspace, 'stream.txt')
  await writeFile(path, 'retain'); await h.configure([])
  const stream = await h.fs.streamText(target(path))
  await h.configure([rule(path)])
  await expect((async () => { for await (const chunk of stream) void chunk })()).rejects.toBeDefined()
  const old = h.fs
  await h.policy.dispose()
  await expect(old.readText(target(path))).rejects.toBeDefined()
})

it('rejects remote paths and network qualifiers on local database rules', async () => {
  const h = await harness()
  await expect(h.configure([rule(join(h.workspace, 'data'), { port: 5432 })])).rejects.toMatchObject({ code: 'invalid' })
  expect(() => canonicalLocalPath('relative.txt')).toThrow()
  if (process.platform === 'win32') {
    for (const path of ['\\\\server\\share\\data', 'C:\\test.txt:stream', 'C:\\ambiguous.\\data', '/var/lib/database', '\\database']) {
      expect(() => canonicalLocalPath(path)).toThrow()
    }
  }
})

it('waits for a paused source iterator to close before withdrawing the file service', async () => {
  const h = await harness(), path = join(h.workspace, 'held.txt')
  await writeFile(path, 'held'); await h.configure([])
  const closing = Promise.withResolvers<boolean>(), release = Promise.withResolvers<boolean>()
  unblock.push(() => { release.resolve(true) })
  let returned = 0, disposed = false
  vi.spyOn(LocalFileSystem.prototype, 'streamText').mockResolvedValue({
    [Symbol.asyncIterator]: () => ({
      next: () => Promise.resolve({ done: false, value: 'chunk' }),
      return: async () => {
        returned++; closing.resolve(true)
        await release.promise
        return { done: true, value: undefined }
      },
    }),
  })
  const iterator = (await h.fs.streamText(target(path)))[Symbol.asyncIterator]()
  expect(await iterator.next()).toEqual({ done: false, value: 'chunk' })
  const disposal = h.policy.dispose().then(() => { disposed = true })
  try {
    await closing.promise
    expect(disposed).toBe(false)
    expect(returned).toBe(1)
  } finally { release.resolve(true) }
  await disposal
  await expect(iterator.next()).rejects.toBeDefined()
  expect(returned).toBe(1)
})

it('waits for a staged native write to stop and removes its temporary files during withdrawal', async () => {
  const h = await harness(), path = join(h.workspace, 'pending.txt')
  await writeFile(path, 'before'); await h.configure([])
  const staged = Promise.withResolvers<boolean>(), release = Promise.withResolvers<boolean>()
  const streamClosed = Promise.withResolvers<boolean>()
  let cleaned = false
  const storageClose: boolean[] = []
  // oxlint-disable-next-line typescript/unbound-method -- The spy forwards with its original TargetStore receiver.
  const originalClose = TargetStore.prototype.close
  vi.spyOn(TargetStore.prototype, 'close').mockImplementation(function (this: TargetStore) {
    storageClose.push(cleaned)
    originalClose.call(this)
  })
  unblock.push(() => { release.resolve(true) })
  vi.spyOn(LocalFileSystem.prototype, 'streamText').mockResolvedValue({
    [Symbol.asyncIterator]: () => ({
      next: () => Promise.resolve({ done: true, value: undefined }),
      return: () => { streamClosed.resolve(true); return Promise.resolve({ done: true, value: undefined }) },
    }),
  })
  await h.fs.streamText(target(path))
  h.fs.internals.inspectTemp = async () => { staged.resolve(true); await release.promise }
  h.fs.internals.removeStagingDir = async (directory) => { await rm(directory, { recursive: true, force: true }); cleaned = true }
  const operation = h.fs.writeText(target(path), 'after')
  const failed = expect(operation).rejects.toBeDefined()
  await staged.promise
  const disposal = h.policy.dispose()
  await streamClosed.promise
  release.resolve(true)
  await failed
  await disposal
  expect(storageClose).toEqual([true])
  expect(await readFile(path, 'utf8')).toBe('before')
  expect(await readdir(h.workspace)).toEqual(['pending.txt'])
})

it('retains the rule store until a committed rename finishes native cleanup during withdrawal', async () => {
  const h = await harness(), path = join(h.workspace, 'source'); await writeFile(path, 'retain')
  await h.configure([])
  const source = await h.fs.resolve(path), destination = await h.fs.resolve(join(h.workspace, 'destination'))
  const entered = Promise.withResolvers<boolean>(), release = Promise.withResolvers<boolean>()
  unblock.push(() => { release.resolve(true) })
  let removed = false
  const closeStates: boolean[] = []
  // oxlint-disable-next-line typescript/unbound-method -- The spy forwards with the original store receiver.
  const close = TargetStore.prototype.close
  vi.spyOn(TargetStore.prototype, 'close').mockImplementation(function (this: TargetStore) {
    closeStates.push(removed); close.call(this)
  })
  h.fs.internals.unlinkFile = async (file) => { entered.resolve(true); await release.promise; await unlink(file); removed = true }
  const expected = { version: (await h.fs.stat(source))!.version }
  const operation = h.fs.renameFile(source, destination, expected)
  await entered.promise
  const disposal = h.policy.dispose()
  expect(closeStates).toEqual([])
  release.resolve(true)
  await operation; await disposal
  expect(closeStates).toEqual([true])
  expect(await readFile(destination.targetKey, 'utf8')).toBe('retain')
  await expect(readFile(source.targetKey)).rejects.toMatchObject({ code: 'ENOENT' })
  await expect(h.fs.removeFile(destination, expected)).rejects.toBeDefined()
})

it('writes one admission record for a multi-chunk text stream', async () => {
  const h = await harness(true), path = join(h.workspace, 'streamed.txt')
  await writeFile(path, 'fixture')
  let reads = 0
  vi.spyOn(LocalFileSystem.prototype, 'streamText').mockResolvedValue({
    [Symbol.asyncIterator]: () => ({
      next: async () => ++reads <= 3 ? { done: false as const, value: 'chunk' } : { done: true as const, value: undefined },
    }),
  })
  const chunks: string[] = []
  for await (const chunk of await h.fs.streamText(target(path))) chunks.push(chunk)
  expect(chunks).toEqual(['chunk', 'chunk', 'chunk'])
  const records = h.ctx.targetProtection.auditHistory().entries
    .filter(entry => entry.operation === 'file' && entry.effect === 'read')
  expect(records).toHaveLength(1)
  expect(records[0]).toMatchObject({ phase: 'execution', decision: 'allow' })
})

it.skipIf(process.platform !== 'win32')('withholds later chunks and records the refusal when a streamed file acquires a protected name', async () => {
  const h = await harness(true), production = join(h.workspace, 'production'), path = join(h.workspace, 'streamed.txt')
  await mkdir(production); await writeFile(path, 'fixture')
  await h.configure([rule(production)])
  let reads = 0
  const close = vi.fn(async () => ({ done: true as const, value: undefined }))
  vi.spyOn(LocalFileSystem.prototype, 'streamText').mockResolvedValue({
    [Symbol.asyncIterator]: () => ({
      next: async () => {
        if (++reads === 2) await link(path, join(production, 'alias.txt'))
        return reads <= 3 ? { done: false as const, value: 'chunk' } : { done: true as const, value: undefined }
      },
      return: close,
    }),
  })
  const reader = (await h.fs.streamText(target(path)))[Symbol.asyncIterator]()
  expect(await reader.next()).toEqual({ done: false, value: 'chunk' })
  await expect(reader.next()).rejects.toMatchObject({ code: 'TARGET_FULLY_PROTECTED' })
  expect(close).toHaveBeenCalledOnce()
  const records = h.ctx.targetProtection.auditHistory().entries
    .filter(entry => entry.operation === 'file' && entry.effect === 'read')
  expect(records.map(entry => entry.decision)).toEqual(['deny', 'allow'])
})
