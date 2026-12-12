#!/usr/bin/env node
/**
 * Exercise an installed DSHU through its bundled runtime, authenticated Web API and headless profile.
 * Run with node scripts/acceptance/real-usage.mjs --app "<installed app>" [--home <dir>] [--model <id>].
 * A nonempty DEEPSEEK_API_KEY is required for both live checks. Any failure or skip exits nonzero.
 * Only an automatically allocated home can be removed. --keep-home retains it for diagnosis.
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

/**
 * Select the same Node executable, CLI and runtime root as the installed desktop launcher.
 * @param {string} app - Installation directory or macOS application bundle.
 * @param {string} platform - Node platform identifier.
 * @returns Paths and runtime environment overrides for the installed command.
 */
export function resolveLayout(app, platform) {
  const resources = platform === 'darwin' ? join(app, 'Contents', 'Resources') : join(app, 'resources')
  const asar = join(resources, 'app.asar')
  let executable
  switch (platform) {
    case 'linux': executable = join(resources, 'runtime', 'primary-runtime', 'dependencies', 'node', 'bin', 'node'); break
    case 'darwin': executable = join(app, 'Contents', 'MacOS', 'DeepSeek Harness Uncensored'); break
    case 'win32': executable = join(app, 'DeepSeek Harness Uncensored.exe'); break
    default: throw new Error('Unsupported desktop platform ' + platform)
  }
  const runtimeRoot = join(platform === 'linux' ? asar + '.unpacked' : asar, 'dsh')
  const entry = join(runtimeRoot, 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')
  return { executable, entry, runtimeRoot, asar, electron: platform !== 'linux' }
}

/** Read the declared entry files through the runtime that will load them. */
function scanRuntime(layout, env) {
  const scanner = `
    const { existsSync, readdirSync } = require('node:fs')
    const { join } = require('node:path')
    const scope = join(process.argv[1], 'node_modules', '@deepseek-ai')
    let checked = 0
    const missing = []
    for (const name of existsSync(scope) ? readdirSync(scope) : []) {
      const directory = join(scope, name)
      const manifestPath = join(directory, 'package.json')
      if (!existsSync(manifestPath)) continue
      const manifest = JSON.parse(require('node:fs').readFileSync(manifestPath, 'utf8'))
      const root = manifest.exports && typeof manifest.exports === 'object' ? manifest.exports['.'] : undefined
      const entry = typeof manifest.exports === 'string' ? manifest.exports
        : typeof root === 'string' ? root : root?.default ?? root?.import ?? manifest.main
      if (typeof entry !== 'string') continue
      checked += 1
      if (!existsSync(join(directory, entry.replace(/^\\.\\//u, '')))) missing.push(name)
    }
    console.log(JSON.stringify({ checked, missing }))
  `
  const result = spawnSync(layout.executable, ['-e', scanner, layout.runtimeRoot], {
    env, encoding: 'utf8', timeout: 120_000, windowsHide: true,
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error('Packaged entry scan failed, exit ' + (result.signal ?? result.status))
  return JSON.parse(result.stdout.trim().split('\n').at(-1))
}

/** Call a read-only method with the cookie issued for this instance's one-time login URL. */
async function readRemote(url, cookie, method, args) {
  const response = await fetch(new URL('/api/' + method, url), {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ type: 'client-request', rpcId: 'acceptance-' + method, method, payload: { args } }),
  })
  if (!response.ok) throw new Error(method + ' returned HTTP ' + response.status)
  const { result } = await response.json()
  if (result?.ok !== true) throw new Error(method + ' failed')
  return result.value
}

/**
 * Require exactly the ordered choices for new conversations, with just the standard default.
 * @param {unknown} presets - Public list returned by the installed Host.
 * @returns Whether the complete selection is available.
 */
export function selectableModes(presets) {
  const expected = ['standard', 'security', 'reverse', 'writing']
  return Array.isArray(presets) && presets.length === expected.length && presets.every((row, i) =>
    row?.id === expected[i] && row.isDefault === (i === 0) && row.broken === undefined && !row.hidden)
}

/** Stop the owned Host and wait for its pipes to close before reusing its profile. */
async function checkWeb(layout, env, cwd, record) {
  const child = spawn(layout.executable, ['--expose-internals', layout.entry, 'web', '--host', '127.0.0.1', '--port', '0', '--no-open'], {
    env, cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  })
  const closed = new Promise(resolveClose => child.once('close', resolveClose))
  let output = ''
  let timer
  try {
    const url = await new Promise((ready, reject) => {
      timer = setTimeout(() => reject(new Error('Web Host login URL missing after 120 seconds')), 120_000)
      child.once('error', reject)
      child.once('exit', (code, signal) => reject(new Error('Web Host exited before ready: ' + (signal ?? code))))
      const collect = chunk => {
        output += chunk
        const match = output.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=[A-Za-z0-9_-]+(?=[\s\x1b])/u)
        if (match) ready(match[0])
      }
      child.stdout.on('data', collect)
      child.stderr.on('data', collect)
    })
    clearTimeout(timer)
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000) })
    const cookie = response.headers.get('set-cookie')?.split(';', 1)[0]
    await response.body?.cancel()
    const authenticated = response.status === 303 && Boolean(cookie)
    record('shell answers on the token URL', authenticated, 'HTTP ' + response.status)
    if (!authenticated) throw new Error('The installed Host did not issue a login cookie')
    const roster = await readRemote(url, cookie, 'agentPresets/list', {})
    record('four product modes selectable', selectableModes(roster?.presets))
    const sessions = await readRemote(url, cookie, 'session/list', { _request: {} })
    record('session controller active', Array.isArray(sessions?.items))
    record('host boot without import failures', !/failed to import/iu.test(output))
  } finally {
    clearTimeout(timer)
    const force = setTimeout(() => child.kill('SIGKILL'), 10_000)
    try {
      child.kill('SIGTERM')
      await closed
    } finally {
      clearTimeout(force)
    }
  }
}

/**
 * Only a completed, tool-free JSON turn can supply a model answer.
 * @param {object} result - Synchronous CLI execution result.
 * @param {string} expected - Exact answer to the sample.
 * @returns Whether the packaged model turn completed with the expected answer.
 */
export function answered(result, expected) {
  if (result.error || result.signal || result.status !== 0 || !result.stdout.trim()) return false
  const events = result.stdout.trim().split(/\r?\n/u).map(line => JSON.parse(line))
  const final = events.at(-1)
  return final?.type === 'final' && final.reason?.kind === 'completed' && !final.truncated
    && final.text?.trim() === expected && events.filter(event => event.type === 'final').length === 1
    && !events.some(event => event.type === 'error' || event.type === 'tool_call')
}

/**
 * Report PASS separately from all incomplete checks.
 * @param {string[]} checks - Outcomes of the required installed checks.
 * @returns Summary text and the release gate's exit code.
 */
export function summarize(checks) {
  const passed = checks.filter(status => status === 'PASS').length
  const skipped = checks.filter(status => status === 'SKIP').length
  return {
    message: passed + '/' + checks.length + ' checks passed, ' + skipped + ' skipped',
    exitCode: passed === 7 && checks.length === passed ? 0 : 1,
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    app: { type: 'string' }, home: { type: 'string' }, model: { type: 'string' }, 'keep-home': { type: 'boolean' },
  } })
  if (!values.app) throw new Error('usage: node scripts/acceptance/real-usage.mjs --app "<installed app>"')
  const layout = resolveLayout(resolve(values.app), process.platform)
  for (const path of [layout.executable, layout.asar, ...(layout.electron ? [] : [layout.entry])]) {
    if (!existsSync(path)) throw new Error('Missing installed runtime file ' + path)
  }
  const scratch = mkdtempSync(join(tmpdir(), 'dshu-acceptance-'))
  const home = values.home === undefined ? join(scratch, 'home') : resolve(values.home)
  const env = { ...process.env, DSH_HOME: home, DSH_UNCENSORED_HOME: home }
  const apiKey = env.DEEPSEEK_API_KEY?.trim()
  delete env.DEEPSEEK_API_KEY
  if (layout.electron) env.ELECTRON_RUN_AS_NODE = '1'
  else delete env.ELECTRON_RUN_AS_NODE
  const checks = []
  const record = (name, success, detail = '') => {
    const status = success === undefined ? 'SKIP' : success ? 'PASS' : 'FAIL'
    checks.push(status)
    console.log(status + '  ' + name + (detail ? ' — ' + detail : ''))
  }
  try {
    const { checked, missing } = scanRuntime(layout, env)
    record('shipped runtime entries', checked > 0 && missing.length === 0, checked + ' packages, missing ' + missing.length)
    if (checks.includes('FAIL')) throw new Error('Cannot start an incomplete runtime')
    await checkWeb(layout, env, scratch, record)
    if (checks.includes('FAIL')) throw new Error('Web checks failed before live turns')
    for (const [name, task, expected] of [
      ['model turn reply', '只回答两个字：可用', '可用'],
      ['login audit summary', '以下是三条虚构的登录审计记录。只返回失败次数的阿拉伯数字，不调用工具。\nlogin failed\nlogin succeeded\nlogin failed', '2'],
    ]) {
      if (!apiKey) {
        record(name, undefined, 'DEEPSEEK_API_KEY is required')
        continue
      }
      const turn = spawnSync(layout.executable, ['--expose-internals', layout.entry, '--profile', 'headless',
        '--permission-mode', 'read-only', '--approval-policy', 'never', '--json', ...(values.model ? ['--model', values.model] : []), task], {
        env: { ...env, DEEPSEEK_API_KEY: apiKey }, cwd: scratch, encoding: 'utf8', timeout: 300_000, windowsHide: true,
      })
      record(name, answered(turn, expected), turn.error?.code ?? (turn.signal || (turn.status ? 'exit ' + turn.status : '')))
    }
    const summary = summarize(checks)
    console.log(summary.message)
    process.exitCode = summary.exitCode
  } finally {
    if (values['keep-home']) console.log('Retained acceptance directory ' + scratch)
    else rmSync(scratch, { recursive: true, maxRetries: 5, retryDelay: 200 })
  }
}

if (import.meta.main) await main()
