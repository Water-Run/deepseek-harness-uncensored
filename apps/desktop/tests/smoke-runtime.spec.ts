/** Behavioral checks for packaged smoke probe results. */

import { describe, expect, it } from 'vitest'
import {
  assertAttachmentProbe,
  assertOfficeSkillsLoadable,
  ATTACHMENT_PROBE_FILE_TEXT,
  ATTACHMENT_PROBE_IMAGE_EDGE,
  ATTACHMENT_PROBE_REQUEST_EDGE,
  hostRuntimeDirectory,
  type AttachmentProbeResult,
} from '../scripts/smoke-runtime.ts'

/** Split an absolute path so expectations hold with either separator. */
const segments = (path: string): string[] => path.split(/[\\/]/u)

const probe: AttachmentProbeResult = {
  image: {
    mediaType: 'image/png', width: ATTACHMENT_PROBE_IMAGE_EDGE, height: ATTACHMENT_PROBE_IMAGE_EDGE, storedBytes: 611,
    request: { mediaType: 'image/jpeg', width: ATTACHMENT_PROBE_REQUEST_EDGE, height: ATTACHMENT_PROBE_REQUEST_EDGE, depth: 'uchar', space: 'srgb' },
  },
  // The probe text is ASCII, so its length is its byte length.
  file: { bytes: ATTACHMENT_PROBE_FILE_TEXT.length, text: ATTACHMENT_PROBE_FILE_TEXT },
}

const loadedSkills = [
  { name: 'office', bytes: 772 },
  { name: 'office-docx', bytes: 4543 },
  { name: 'office-pptx', bytes: 5167 },
  { name: 'office-xlsx', bytes: 5611 },
]

describe('assertOfficeSkillsLoadable', () => {
  it('accepts all four Office skills with nonempty bodies and no path', () => {
    expect(() => { assertOfficeSkillsLoadable(loadedSkills) }).not.toThrow()
  })

  it('rejects an unlisted or empty Office skill and reports every result', () => {
    const results = loadedSkills.map(skill => skill.name === 'office-docx' ? { ...skill, bytes: 0 } : skill)
    expect(() => { assertOfficeSkillsLoadable(results) }).toThrow(
      `desktop runtime: packaged Office skills are not loadable: ${JSON.stringify(results)}`,
    )
  })

  it('rejects results missing a bundled Office skill', () => {
    const results = loadedSkills.filter(skill => skill.name !== 'office-xlsx')
    expect(() => { assertOfficeSkillsLoadable(results) }).toThrow(
      `desktop runtime: packaged Office skills are not loadable: ${JSON.stringify(results)}`,
    )
  })

  it('ignores empty results for skills outside the bundled Office set', () => {
    expect(() => { assertOfficeSkillsLoadable([...loadedSkills, { name: 'other', bytes: 0 }]) }).not.toThrow()
  })
})

describe('assertAttachmentProbe', () => {
  it('accepts a normalized PNG, its smaller request version and the verbatim file', () => {
    expect(() => { assertAttachmentProbe(probe) }).not.toThrow()
  })

  it('accepts a WebP request version for an image with alpha', () => {
    const webp = { ...probe, image: { ...probe.image, request: { ...probe.image.request, mediaType: 'image/webp' } } }
    expect(() => { assertAttachmentProbe(webp) }).not.toThrow()
  })

  const rejected: ReadonlyArray<readonly [string, AttachmentProbeResult]> = [
    ['an unnormalized image size', { ...probe, image: { ...probe.image, width: ATTACHMENT_PROBE_IMAGE_EDGE + 1 } }],
    ['a missing stored object', { ...probe, image: { ...probe.image, storedBytes: 0 } }],
    ['an enlarged request image', { ...probe, image: { ...probe.image, request: { ...probe.image.request, width: ATTACHMENT_PROBE_IMAGE_EDGE } } }],
    ['an unverified request colour space', { ...probe, image: { ...probe.image, request: { ...probe.image.request, space: 'rgb' } } }],
    ['a truncated file body', { ...probe, file: { bytes: ATTACHMENT_PROBE_FILE_TEXT.length - 1, text: ATTACHMENT_PROBE_FILE_TEXT } }],
    ['different file bytes', { ...probe, file: { ...probe.file, text: 'desktop runtime attachment smoke' } }],
  ]
  it.each(rejected)('rejects %s and reports the complete result', (_case, result) => {
    expect(() => { assertAttachmentProbe(result) }).toThrow(
      `desktop runtime: image or file attachment round-trip failed: ${JSON.stringify(result)}`,
    )
  })
})

describe('hostRuntimeDirectory', () => {
  it('reads a packaged Linux runtime from its unpacked copy', () => {
    expect(segments(hostRuntimeDirectory('/install/resources/app.asar/dsh', 'linux')))
      .toEqual(['', 'install', 'resources', 'app.asar.unpacked', 'dsh'])
  })

  it.each(['win32', 'darwin'] as const)('keeps the archived runtime for packaged %s', (platform) => {
    const runtime = '/install/resources/app.asar/dsh'
    expect(hostRuntimeDirectory(runtime, platform)).toBe(runtime)
  })

  it('keeps a prepared Linux runtime outside an application archive', () => {
    const runtime = '/build/targets/linux-x64/dsh'
    expect(hostRuntimeDirectory(runtime, 'linux')).toBe(runtime)
  })
})
