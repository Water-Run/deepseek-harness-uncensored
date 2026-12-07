/** Desktop carriers keep a complete interpreter payload even when SDK carriers choose Python-only. */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { smokePrimaryRuntime } from '../scripts/prepare-primary-runtime.ts'

it.each([
  ['Python-only', { python: '3.12.14', pythonPackages: { numpy: '2.3.5', pandas: '3.0.1' } }],
  ['without Kuna', { python: '3.12.14', node: '24.22.3', pnpm: '11.28.5', pythonPackages: { numpy: '2.3.5' } }],
])('rejects a %s native Desktop payload before executing interpreters', async (_name, components) => {
  const root = await mkdtemp(join(tmpdir(), 'desktop-incomplete-payload-'))
  try {
    await writeFile(join(root, 'runtime.json'), JSON.stringify({
      desktopVersion: '1.0.0', platform: process.platform, arch: process.arch, ...components,
    }))
    expect(() => { smokePrimaryRuntime(root) }).toThrow('Desktop payload must declare node, pnpm and kuna')
  } finally { await rm(root, { recursive: true, force: true }) }
})
