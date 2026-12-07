import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { Config } from '../src/index.ts'
import { bundledReaEntry, resolveReaEngines, resolveReaLaunch } from '../src/launch.ts'
import type { ReaOptions } from '../src/types.ts'

afterEach(() => { vi.unstubAllEnvs() })

const options: ReaOptions = { enabled: true, nodePath: '', cliPath: '', kunaPath: '', ghidraPath: '', javaHome: '', idaConfig: '',
  provider: 'auto', startupTimeoutMs: 60000, toolTimeoutMs: 180000, catalogPageSize: 20 }
const defaults = { nodePath: '/runtime/node', cliPath: () => '/bundle/rea.mjs' }

it('uses bundled paths without writing them into saved preferences', () => {
  expect(Config({}).enabled.get()).toBe(true)
  expect(Config({}).kunaPath.get()).toBe('')
  expect(Config({ kunaPath: '/custom/kuna' }).kunaPath.get()).toBe('/custom/kuna')
  expect(Config({ enabled: false }).enabled.get()).toBe(false)
  const launch = resolveReaLaunch(options, defaults)
  expect(launch).toMatchObject({ nodePath: '/runtime/node', cliPath: '/bundle/rea.mjs', kunaPath: '' })
  expect(options).toMatchObject({ nodePath: '', cliPath: '' })
})

it('retains independent owner overrides and resolves only missing paths', () => {
  const cliPath = vi.fn(() => '/bundle/rea.mjs')
  expect(resolveReaLaunch({ ...options, nodePath: ' /custom/node ', cliPath: ' /custom/rea.mjs ' },
    { nodePath: '/runtime/node', cliPath })).toMatchObject({ nodePath: '/custom/node', cliPath: '/custom/rea.mjs' })
  expect(cliPath).not.toHaveBeenCalled()
  expect(resolveReaLaunch({ ...options, nodePath: '/custom/node' }, { nodePath: '/runtime/node', cliPath }).cliPath).toBe('/bundle/rea.mjs')
})

it('takes the Kuna executable from the owner, then the carrier, and refuses a Kuna selection without one', () => {
  const kunaPath = '/bundle/kuna'
  expect(resolveReaLaunch({ ...options, kunaPath: ' /custom/kuna ' }, { ...defaults, kunaPath }).kunaPath).toBe('/custom/kuna')
  expect(resolveReaLaunch(options, { ...defaults, kunaPath: ' /bundle/kuna ' }).kunaPath).toBe('/bundle/kuna')
  expect(resolveReaLaunch(options, defaults).kunaPath).toBe('')
  expect(() => { resolveReaLaunch({ ...options, provider: 'kuna' }, defaults) }).toThrow('no Kuna executable is available')
})

it('resolves the installed npm package with an application-owned Node executable', () => {
  vi.stubEnv('DSH_REA_NODE_PATH', '/carrier/node')
  vi.stubEnv('DSH_REA_KUNA_PATH', '/carrier/kuna')
  const launch = resolveReaLaunch(options)
  expect(launch.nodePath).toBe('/carrier/node')
  expect(launch.kunaPath).toBe('/carrier/kuna')
  expect(launch.cliPath).toContain(join('rea-agents', 'scripts', 'rea.mjs'))
  vi.stubEnv('DSH_REA_NODE_PATH', '')
  vi.stubEnv('DSH_REA_KUNA_PATH', '')
  expect(resolveReaLaunch(options)).toMatchObject({ nodePath: process.execPath, kunaPath: '' })
})

it('maps only Electron app.asar paths to the unpacked package tree', () => {
  expect(bundledReaEntry(join('/resources', 'app.asar', 'dsh', 'node_modules', 'rea-agents', 'package.json')))
    .toBe(join('/resources', 'app.asar.unpacked', 'dsh', 'node_modules', 'rea-agents', 'scripts', 'rea.mjs'))
  expect(bundledReaEntry(join('/source', 'node_modules', 'rea-agents', 'package.json')))
    .toBe(join('/source', 'node_modules', 'rea-agents', 'scripts', 'rea.mjs'))
})

it('offers automatic selection one engine and passes a selected engine through', () => {
  expect(resolveReaEngines(options)).toEqual({ provider: undefined, kuna: true })
  expect(resolveReaEngines({ ...options, ghidraPath: ' /ghidra ' })).toEqual({ provider: undefined, kuna: false })
  expect(resolveReaEngines({ ...options, idaConfig: ' /ida.json ' })).toEqual({ provider: undefined, kuna: false })
  expect(resolveReaEngines({ ...options, ghidraPath: ' ', idaConfig: ' ' })).toEqual({ provider: undefined, kuna: true })
  for (const provider of ['ghidra', 'ida', 'hopper'] as const) {
    expect(resolveReaEngines({ ...options, provider })).toEqual({ provider, kuna: false })
  }
  expect(resolveReaEngines({ ...options, provider: 'kuna' })).toEqual({ provider: 'kuna', kuna: true })
})
