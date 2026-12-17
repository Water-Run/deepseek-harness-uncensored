import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { verifyMacOSCuaHelper } from '../scripts/verify-macos-cua-helper.ts'

it('rejects an unsigned macOS runtime that omits the Computer Use helper', () => {
  const root = mkdtempSync(join(tmpdir(), 'verify-macos-cua-helper-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  expect(() => { verifyMacOSCuaHelper(root, 'arm64') }).toThrow('macOS Computer Use helper is missing or invalid')
})

it('rejects a helper directory without its receipt', () => {
  const root = mkdtempSync(join(tmpdir(), 'verify-macos-cua-helper-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  mkdirSync(join(root, 'node_modules/@deepseek-ai/dsh-cua-macos/native/bin/darwin-arm64'), { recursive: true })
  writeFileSync(join(root, 'node_modules/@deepseek-ai/dsh-cua-macos/native/bin/darwin-arm64/current.json'), '{}\n')
  expect(() => { verifyMacOSCuaHelper(root, 'arm64') }).toThrow('macOS Computer Use helper is missing or invalid')
})
