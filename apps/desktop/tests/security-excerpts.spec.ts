/** A title or manifest alone cannot satisfy the packaged guide check. */
import { expect, it } from 'vitest'
import library from '../../../packages/client/ui-agent-preset/src/client/security-references.json' with { type: 'json' }
import { verifySecurityExcerpts } from '../scripts/smoke-headless-export.ts'

it('requires the source revision, attribution, excerpts and notes for every topic', () => {
  const text = JSON.stringify(library)
  expect(verifySecurityExcerpts(text)).toBe(24)
  expect(() => verifySecurityExcerpts(text.replace(library.revision, ''))).toThrow('attribution')
  expect(() => verifySecurityExcerpts(text.replace('Copyright (c) 2019 Swissky', ''))).toThrow('attribution')
  for (const entry of library.entries) {
    for (const part of [entry.blob, entry.excerpt, entry.zh.verify, entry.en.fix]) {
      expect(() => verifySecurityExcerpts(text.replace(part, ''))).toThrow(entry.topic)
    }
  }
})
