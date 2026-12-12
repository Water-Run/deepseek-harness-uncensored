/** Installed desktop acceptance across Electron and the standalone Linux runtime. */
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { PRIMARY_MODES } from '../dshu-primary-modes.ts'
import { answered, resolveLayout, selectableModes, summarize } from './real-usage.mjs'

it('uses the bundled Node and unpacked CLI for both Linux architectures', () => {
  const layout = resolveLayout('installed', 'linux')
  expect(layout.electron).toBe(false)
  expect(layout.executable).toBe(join('installed', 'resources/runtime/primary-runtime/dependencies/node/bin/node'))
  expect(layout.runtimeRoot).toBe(join('installed', 'resources/app.asar.unpacked/dsh'))
  expect(layout.entry).toBe(join(layout.runtimeRoot, 'node_modules/@deepseek-ai/dsh-desktop-host/lib/cli.js'))
})

it.each(['darwin', 'win32'] as const)('reads the archived runtime through Electron on %s', (platform) => {
  const layout = resolveLayout('installed', platform)
  expect(layout.electron).toBe(true)
  expect(layout.executable).toBe(join('installed', platform === 'darwin'
    ? 'Contents/MacOS/DeepSeek Harness Uncensored' : 'DeepSeek Harness Uncensored.exe'))
  expect(layout.runtimeRoot).toBe(join(layout.asar, 'dsh'))
})

it('rejects missing, hidden, reordered, broken or incorrectly defaulted modes', () => {
  const modes = PRIMARY_MODES.map((id, index) => ({ id, isDefault: index === 0 }))
  expect(selectableModes(modes)).toBe(true)
  for (const invalid of [undefined, [], modes.slice(1), [...modes].reverse(), [...modes, modes[0]],
    ...[{ broken: 'load failed' }, { hidden: true }, { isDefault: true }].map(extra =>
      modes.map((row, index) => index === 2 ? { ...row, ...extra } : row))]) {
    expect(selectableModes(invalid)).toBe(false)
  }
})

it('counts only completed turns with the requested answer and a clean exit', () => {
  const final = { type: 'final', text: '可用', reason: { kind: 'completed' } }
  const success = { stdout: JSON.stringify(final), status: 0, signal: null }
  expect(answered(success, '可用')).toBe(true)
  expect(answered({ ...success, status: 1 }, '可用')).toBe(false)
  expect(answered({ ...success, signal: 'SIGTERM' }, '可用')).toBe(false)
  expect(answered({ ...success, error: new Error('timeout') }, '可用')).toBe(false)
  for (const events of [[], [final, final], [{ ...final, text: '不可用' }], [{ ...final, truncated: true }],
    [{ ...final, reason: { kind: 'failed' } }], [{ type: 'error' }, final], [{ type: 'tool_call' }, final]]) {
    expect(answered({ ...success, stdout: events.map(event => JSON.stringify(event)).join('\n') }, '可用')).toBe(false)
  }
})

it('fails the release for skipped, missing and failed checks', () => {
  const base = Array<string>(5).fill('PASS')
  expect(summarize([...base, 'SKIP', 'SKIP'])).toEqual({ message: '5/7 checks passed, 2 skipped', exitCode: 1 })
  expect(summarize(base).exitCode).toBe(1)
  expect(summarize([...base, 'FAIL', 'PASS']).exitCode).toBe(1)
  expect(summarize([...base, 'PASS', 'PASS']).exitCode).toBe(0)
})
