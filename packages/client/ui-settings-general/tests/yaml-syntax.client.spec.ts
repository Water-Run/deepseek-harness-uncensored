import { describe, expect, it } from 'vitest'
import { analyzeCordisPatchYaml, tokenizeYamlLine } from '../src/client/yaml-syntax.ts'

describe('yaml-syntax', () => {
  it('tokenizes comments, keys, list dashes, strings, tags, and primitives', () => {
    const comment = tokenizeYamlLine('  # comment here')
    expect(comment.some(t => t.kind === 'comment')).toBe(true)

    const kv = tokenizeYamlLine('- id: "ui-settings-general" # inline')
    expect(kv.some(t => t.kind === 'punctuation' && t.text === '-')).toBe(true)
    expect(kv.some(t => t.kind === 'key' && t.text === 'id')).toBe(true)
    expect(kv.some(t => t.kind === 'string' && t.text === '"ui-settings-general"')).toBe(true)
    expect(kv.some(t => t.kind === 'comment')).toBe(true)

    const tag = tokenizeYamlLine('  trustedHosts: !!js ctx.webStartup.trustedHosts')
    expect(tag.some(t => t.kind === 'tag' && t.text === '!!js')).toBe(true)

    const boolLine = tokenizeYamlLine('  environmentPrompt: true')
    expect(boolLine.some(t => t.kind === 'boolean' && t.text === 'true')).toBe(true)

    const numLine = tokenizeYamlLine('  port: 8080')
    expect(numLine.some(t => t.kind === 'number' && t.text === '8080')).toBe(true)
  })

  it('validates a well-formed cordis.patch.yml and counts top-level entries', () => {
    const yaml = [
      '# header comment',
      '- id: ui-settings-general',
      '  config:',
      '    theme: dark',
      '- id: prompt-appends',
      '  config:',
      '    environmentPrompt: true',
    ].join('\n')
    const result = analyzeCordisPatchYaml(yaml)
    expect(result.diagnostics).toEqual([])
    expect(result.entryCount).toBe(2)
    expect(result.valid).toBe(true)
  })

  it('treats blank or [] documents as valid empty configurations', () => {
    expect(analyzeCordisPatchYaml('   \n# only comments\n')).toMatchObject({
      diagnostics: [],
      entryCount: 0,
      valid: true,
    })
    expect(analyzeCordisPatchYaml('[]\n')).toMatchObject({
      diagnostics: [],
      entryCount: 0,
      valid: true,
    })
  })

  it('flags tab indentation, unclosed quotes, non-list root, single-bang !js, and missing colon spaces', () => {
    const tabRes = analyzeCordisPatchYaml('- id: foo\n\tname: bar')
    expect(tabRes.diagnostics.some(d => d.code === 'tabIndent' && d.line === 2)).toBe(true)

    const quoteRes = analyzeCordisPatchYaml('- id: "unterminated')
    expect(quoteRes.diagnostics.some(d => d.code === 'unclosedQuote' && d.line === 1)).toBe(true)

    const mapRoot = analyzeCordisPatchYaml('id: not-a-list')
    expect(mapRoot.diagnostics.some(d => d.code === 'expectedList' && d.line === 1)).toBe(true)

    const bangJs = analyzeCordisPatchYaml('- id: x\n  config:\n    v: !js 1 + 1')
    expect(bangJs.diagnostics.some(d => d.code === 'singleBangJs' && d.line === 3)).toBe(true)

    const colonSpace = analyzeCordisPatchYaml('- id:foo')
    expect(colonSpace.diagnostics.some(d => d.code === 'missingColonSpace' && d.line === 1)).toBe(true)
  })

  it('does not falsely flag colons inside URLs or quoted strings', () => {
    const urlYaml = '- id: models\n  config:\n    baseUrl: "https://api.deepseek.com:443/v1"'
    expect(analyzeCordisPatchYaml(urlYaml).diagnostics).toEqual([])
  })
})
