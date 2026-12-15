/** Check the exact commits sent to DSHU main, including every side of a merge. */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const git = (...args) => execFileSync('git', ['--no-replace-objects', ...args], {
  encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
}).trimEnd()

function requireAncestor(base, head) {
  git('merge-base', '--is-ancestor', base, head)
}

function contributors(head) {
  const accounts = new Set()
  const emails = new Set()
  const table = git('show', head + ':CONTRIBUTORS.md')
  const repo = 'https://github.com/Water-Run/deepseek-harness-uncensored'
  for (const row of table.split('\n')) {
    if (!row.startsWith('| [')) continue
    const [account, source, sample] = row.slice(2).split(' | ')
    const login = /^\[([\w-]+)\]\(https:\/\/github\.com\/\1\)$/.exec(account)?.[1]
    const id = /^\[#(\d+)\]/.exec(source)?.[1]
    const sha = /\/commit\/([a-f0-9]{40})\) \|$/.exec(sample)?.[1]
    if (!login || !sha || sample !== `[${sha.slice(0, 10)}](${repo}/commit/${sha}) |`
      || (login === 'Water-Run' ? source !== '维护者' : !id || source !== `[#${id}](${repo}/pull/${id})`)) {
      throw new Error('Expected a GitHub login, a DSHU PR and an author sample in CONTRIBUTORS.md')
    }
    requireAncestor(sha, head)
    accounts.add(login.toLowerCase())
    emails.add(git('show', '-s', '--format=%ae', sha).toLowerCase())
  }
  if (!accounts.has('water-run')) throw new Error('Missing DSHU maintainer')
  return email => {
    const value = email.toLowerCase()
    const login = /^(?:\d+\+)?([\w-]+)@users\.noreply\.github\.com$/.exec(value)?.[1]
    return emails.has(value) || (login && accounts.has(login))
  }
}

function verify(base, head) {
  requireAncestor(base, head)
  const range = base + '..' + head
  const root = git('rev-list', '--max-parents=0', '--max-count=1', range)
  if (root) throw new Error('Unrelated history at ' + root + '. Import the upstream diff as a single-parent commit.')
  const known = contributors(head)
  const format = '%H%x00%ae%x00%(trailers:key=Co-authored-by,valueonly,unfold,separator=%x1f)'
  const records = git('log', '--no-show-signature', '--format=' + format, range)
  for (const record of records.split('\n')) {
    if (!record) continue
    const [sha, author, others] = record.split('\0')
    const coauthors = others ? others.split('\x1f').map(line => /<([^<>]+)>$/.exec(line)?.[1]) : []
    if (![author, ...coauthors].every(email => email && known(email))) {
      throw new Error('Unregistered author or co-author in ' + sha + '. Verify the PR and CONTRIBUTORS.md before pushing.')
    }
  }
}

function prePush() {
  const input = readFileSync(0, 'utf8').trim()
  if (!input || !git('remote').split('\n').includes('origin')) return
  const origin = git('remote', 'get-url', '--push', 'origin')
  if (!/(?:^|[@/])github\.com[/:]Water-Run\/deepseek-harness-uncensored(?:\.git)?\/?$/i.test(origin)) return
  const updates = input.split(/\r?\n/).map(line => line.split(' '))
  const main = updates.find(([, , ref]) => ref === 'refs/heads/main')?.[1]
  for (const [, head, ref, base] of updates) {
    if (/^0+$/.test(head)) continue
    if (ref === 'refs/heads/main') verify(base, head)
    else if (ref.startsWith('refs/tags/')) requireAncestor(head, main ?? 'refs/remotes/origin/main')
  }
}

try {
  if (process.argv[2] === '--pre-push') prePush()
  else if (process.argv.length === 4) verify(...process.argv.slice(2).map(ref =>
    git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}')))
  else throw new Error('Usage: node scripts/verify-dshu-history.mjs <base> <head>')
} catch (error) {
  console.error('DSHU history check failed:', error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
