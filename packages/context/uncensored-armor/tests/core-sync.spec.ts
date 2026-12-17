import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import product from '../../../../product.json' with { type: 'json' }
import { CORE_EN } from '../src/core/en.ts'
import { CORE_ZH } from '../src/core/zh.ts'
import { BOOST_EN } from '../src/boost/en.ts'
import { BOOST_ZH } from '../src/boost/zh.ts'
import { UPSTREAM_DEFAULT_PROMPT } from '../src/upstream/default-prompt.ts'

const packageRoot = join(import.meta.dirname, '..')

/** One generated fragment: its id in the lock and the text the model receives. */
const FRAGMENTS = [
  { id: 'CORE_EN', text: CORE_EN },
  { id: 'CORE_ZH', text: CORE_ZH },
  { id: 'BOOST_EN', text: BOOST_EN },
  { id: 'BOOST_ZH', text: BOOST_ZH },
] as const

/** SHA-256 of one fragment, matching `scripts/sync-armor-core.mjs`. */
function digest(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

describe('armor core lock', () => {
  const lock = JSON.parse(readFileSync(join(packageRoot, 'armor-core.lock.json'), 'utf8')) as {
    repository: string
    tag: string
    license: string
    sources: Record<string, string>
    kernel: { source: string; defaultPromptSha256: string; defaultPromptBytes: number }
    fragments: Record<string, string>
  }

  const upstreamSources = [
    'lib/patches/shared.mjs',
    'lib/boost.js',
    'lib/asset-table.js',
    'lib/table-key.js',
    'lib/table-read.js',
  ] as const

  it('pins the community release this build ports from', () => {
    expect(lock.repository).toBe('https://github.com/kingcharleslzy-ai/dsh-purge')
    const { tag, version, commit, commitTime } = product.purge
    expect(tag).toBe(`v${version}`)
    expect(lock).toMatchObject({ tag, commit, commitTime })
    expect(lock.license).toBe('MIT')
  })

  it('pins every tracked upstream source and the sealed default prompt digest', () => {
    for (const path of upstreamSources) {
      expect(lock.sources[path], path).toMatch(/^[a-f0-9]{64}$/u)
    }
    expect(lock.kernel.source).toBe('lib/asset-table.js')
    expect(lock.kernel.defaultPromptSha256).toMatch(/^[a-f0-9]{64}$/u)
    expect(Number.isInteger(lock.kernel.defaultPromptBytes) && lock.kernel.defaultPromptBytes > 0).toBe(true)
  })

  it('matches the pinned sealed upstream default prompt byte-for-byte', () => {
    expect(digest(UPSTREAM_DEFAULT_PROMPT)).toBe(lock.kernel.defaultPromptSha256)
    expect(Buffer.byteLength(UPSTREAM_DEFAULT_PROMPT, 'utf8')).toBe(lock.kernel.defaultPromptBytes)
  })

  it('records a digest for every fragment', () => {
    for (const fragment of FRAGMENTS) {
      expect(lock.fragments[fragment.id], fragment.id).toMatch(/^[a-f0-9]{64}$/u)
    }
  })

  it('matches the committed fragments', () => {
    for (const fragment of FRAGMENTS) {
      expect(digest(fragment.text), fragment.id).toBe(lock.fragments[fragment.id])
    }
  })
})
