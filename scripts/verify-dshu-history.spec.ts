import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { removeFixtureSafely } from './test-fixture-cleanup.ts'

const check = join(import.meta.dirname, 'verify-dshu-history.mjs')
const repo = 'https://github.com/Water-Run/deepseek-harness-uncensored'

it('checks every incoming parent, author and co-author against the candidate roster', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'dshu-history-'))
  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
    env.GIT_CONFIG_GLOBAL = join(cwd, 'empty-config')
    env.GIT_CONFIG_NOSYSTEM = '1'
    const git = (...args: string[]) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()
    git('init', '-q', '-b', 'main')
    git('remote', 'add', 'origin', repo + '.git')
    git('config', 'user.name', 'Water-Run')
    git('config', 'user.email', 'owner@example.test')
    const commit = (text: string, ...parents: string[]) => git('commit-tree', git('write-tree'),
      ...parents.flatMap(parent => ['-p', parent]), '-m', text)
    const maintainer = commit('baseline')
    git('config', 'user.email', 'author@example.test')
    const pr = commit('approved PR', maintainer)
    git('config', 'user.email', 'owner@example.test')
    const rows = [
      `| [Water-Run](https://github.com/Water-Run) | 维护者 | [${maintainer.slice(0, 10)}](${repo}/commit/${maintainer}) |`,
      `| [guest](https://github.com/guest) | [#1](${repo}/pull/1) | [${pr.slice(0, 10)}](${repo}/commit/${pr}) |`,
    ]
    writeFileSync(join(cwd, 'CONTRIBUTORS.md'), rows.join('\n') + '\n')
    git('add', 'CONTRIBUTORS.md')
    const merge = commit('merge PR', maintainer, pr)
    git('update-ref', 'refs/remotes/origin/main', merge)
    const pushed = (tip: string, ref = 'refs/heads/main', base = maintainer) => {
      const input = `HEAD ${tip} ${ref} ${base}\n`
      return spawnSync(process.execPath, [check, '--pre-push'], { cwd, env, input, encoding: 'utf8' })
    }
    expect(pushed(merge).status).toBe(0)
    expect(pushed(commit('credit\n\nCo-authored-by: Guest <1+guest@users.noreply.github.com>', merge)).status).toBe(0)
    const bot = commit('auto credit\n\nCo-Authored-By: Bot <unlisted@example.test>', merge)
    expect(pushed(commit('next change', bot)).stderr).toContain(bot)
    git('config', 'user.email', 'unknown@example.test')
    const foreign = commit('side branch', maintainer)
    git('config', 'user.email', 'owner@example.test')
    expect(pushed(commit('nested merge', merge, foreign)).stderr).toContain(foreign)
    const upstream = commit('unrelated root')
    expect(pushed(commit('import upstream', merge, upstream)).stderr).toContain('Unrelated history')
    expect(pushed(upstream, 'refs/tags/upstream').status).not.toBe(0)
    expect(pushed(merge, 'refs/tags/v2026.12.15.4').status).toBe(0)
    expect(pushed(maintainer, 'refs/heads/main', merge).status).not.toBe(0)
    git('remote', 'set-url', 'origin', 'https://github.com/guest/my-fork.git')
    expect(pushed(bot).status).toBe(0)
  } finally {
    removeFixtureSafely(cwd)
  }
}, 30_000)
