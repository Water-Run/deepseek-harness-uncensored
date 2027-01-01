// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'

const shiki = vi.hoisted(() => ({ created: 0 }))

vi.mock('shiki/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('shiki/core')>()
  return {
    ...actual,
    createHighlighterCoreSync: (...args: Parameters<typeof actual.createHighlighterCoreSync>) => {
      shiki.created += 1
      return actual.createHighlighterCoreSync(...args)
    },
  }
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.resetModules()
  document.body.removeAttribute('data-ds-low-end')
  shiki.created = 0
})

describe('highlighter warm-up', () => {
  it('builds the highlighter in the first idle period instead of a task queued at module load', async () => {
    const idle: (() => void)[] = []
    vi.stubGlobal('requestIdleCallback', vi.fn((callback: () => void) => { idle.push(callback); return idle.length }))
    const timeout = vi.spyOn(globalThis, 'setTimeout')

    const { highlightToHtml } = await import('../src/client/markdown/highlight.ts')

    expect(timeout).not.toHaveBeenCalled()
    expect(idle).toHaveLength(1)
    expect(shiki.created).toBe(0)
    idle[0]!()
    expect(shiki.created).toBe(1)
    expect(highlightToHtml('const a = 1', 'ts')).toContain('<pre class="shiki')
    expect(shiki.created).toBe(1)
  })

  it('skips the idle warm-up on a low-end device and builds on the first highlight', async () => {
    document.body.setAttribute('data-ds-low-end', '')
    const idle = vi.fn()
    vi.stubGlobal('requestIdleCallback', idle)
    const timeout = vi.spyOn(globalThis, 'setTimeout')

    const { highlightToHtml, highlightLines } = await import('../src/client/markdown/highlight.ts')

    expect(idle).not.toHaveBeenCalled()
    expect(timeout).not.toHaveBeenCalled()
    expect(shiki.created).toBe(0)
    expect(highlightToHtml('const a = 1', 'ts')).toContain('<pre class="shiki')
    expect(shiki.created).toBe(1)
    const long = `const t = "${'a'.repeat(588)}"`
    expect(highlightLines(long, 'javascript')).toEqual([[{ text: long, style: { color: '' } }]])
  })
})
