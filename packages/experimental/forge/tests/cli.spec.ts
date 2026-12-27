import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { beforeEach, describe, expect, it, onTestFinished } from 'vitest'
import { missingWindowsCommand } from '../src/cli.ts'

describe('code review executable lookup', () => {
  let root: string
  beforeEach(async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dsh-forge-cli-'))
    onTestFinished(() => rmdir(directory))
    root = directory
  })

  it('looks a command up in the PATH and the working directory of the child', async () => {
    const node = basename(process.execPath)
    const bin = dirname(process.execPath)

    await expect(missingWindowsCommand(node, { PATH: bin }, root)).resolves.toBe(false)
    // Environment names compare without case on Windows.
    await expect(missingWindowsCommand(node, { Path: bin }, root)).resolves.toBe(false)
    await expect(missingWindowsCommand(node, { PATH: root }, root)).resolves.toBe(true)
    await expect(missingWindowsCommand(node, {}, root)).resolves.toBe(true)
    await expect(missingWindowsCommand(process.execPath, {}, root)).resolves.toBe(false)
    await expect(missingWindowsCommand(join(root, 'absent-gh'), { PATH: bin }, root)).resolves.toBe(true)
    // A relative path and a relative PATH entry are resolved against the child's directory, not the Host's.
    await expect(missingWindowsCommand(`./${node}`, {}, bin)).resolves.toBe(false)
    await expect(missingWindowsCommand(`./${node}`, {}, root)).resolves.toBe(true)
    await expect(missingWindowsCommand(node, { PATH: basename(bin) }, dirname(bin))).resolves.toBe(false)
    await expect(missingWindowsCommand(node, { PATH: basename(bin) }, root)).resolves.toBe(true)
  })

  it('finds a command that names its extension, with and without PATHEXT', async () => {
    const executable = join(root, 'gh.cmd')
    await writeFile(executable, '', { mode: 0o755 })
    onTestFinished(() => unlink(executable))

    await expect(missingWindowsCommand('gh.cmd', { PATH: root }, tmpdir())).resolves.toBe(false)
    await expect(missingWindowsCommand('gh.cmd', { PATH: root, PATHEXT: '.EXE' }, tmpdir())).resolves.toBe(false)
    await expect(missingWindowsCommand('gh', { PATH: root, PATHEXT: '.EXE' }, tmpdir())).resolves.toBe(true)
  })

  it.runIf(process.platform === 'win32')('finds a command in a PATH entry wrapped in double quotes', async () => {
    await expect(missingWindowsCommand(basename(process.execPath), { PATH: `"${dirname(process.execPath)}"` }, root)).resolves.toBe(false)
  })
})
