import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_TUNING,
  PROBE_TTL_MS,
  assemblyFacts,
  createProbe,
  injectionPolicy,
  modelScope,
  probeEchoPath,
  probeText,
  readProbe,
  readPromptOverride,
  readRefusalTuning,
  readTuningState,
  recordProbeEcho,
  resolvePresetMode,
  resolveTuning,
} from '../src/kernel.ts'
import { capabilityProtocolText } from '../src/upstream/capability-protocol.ts'

function tempHome(): string {
  return mkdtempSync(join(tmpdir(), 'armor-kernel-'))
}

describe('armor kernel state helpers', () => {
  it('defaults tuning to boost off and head injection', () => {
    const home = tempHome()
    try {
      expect(readTuningState(home)).toEqual(DEFAULT_TUNING)
      expect(DEFAULT_TUNING).toEqual({ boost: false, injectPosition: 'head' })
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('reads tuning and falls back to the legacy boost switch', () => {
    const home = tempHome()
    try {
      mkdirSync(join(home, 'dsh-purge'))
      writeFileSync(join(home, 'dsh-purge', 'tuning.json'), JSON.stringify({ boost: false, injectPosition: 'both' }))
      expect(readTuningState(home)).toEqual({ boost: false, injectPosition: 'both' })
      expect(resolveTuning(home, { boost: true, injectPosition: 'tail' })).toEqual({ boost: true, injectPosition: 'tail' })

      writeFileSync(join(home, 'dsh-purge', 'tuning.json'), '{not json')
      expect(readTuningState(home)).toEqual(DEFAULT_TUNING)
      writeFileSync(join(home, 'dsh-purge', 'tuning.json'), '[]')
      expect(readTuningState(home)).toEqual(DEFAULT_TUNING)
      writeFileSync(join(home, 'dsh-purge', 'tuning.json'), JSON.stringify({ boost: 'yes', injectPosition: 'sideways' }))
      expect(readTuningState(home)).toEqual(DEFAULT_TUNING)

      rmSync(join(home, 'dsh-purge', 'tuning.json'))
      writeFileSync(join(home, 'dsh-purge', 'boost.json'), JSON.stringify({ enabled: true }))
      expect(readTuningState(home)).toEqual({ boost: true, injectPosition: 'head' })
      writeFileSync(join(home, 'dsh-purge', 'boost.json'), '{not json')
      expect(readTuningState(home)).toEqual(DEFAULT_TUNING)
      writeFileSync(join(home, 'dsh-purge', 'boost.json'), JSON.stringify({ enabled: 'yes' }))
      expect(readTuningState(home)).toEqual(DEFAULT_TUNING)
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('normalizes the operator prompt override and treats a blank file as absent', () => {
    const home = tempHome()
    try {
      expect(readPromptOverride(home)).toBe('')
      writeFileSync(join(home, 'prompt-inject.md'), '\uFEFF  line one\r\nline two\r\n')
      expect(readPromptOverride(home)).toBe('line one\nline two')
      writeFileSync(join(home, 'prompt-inject.md'), ' \n\t\n')
      expect(readPromptOverride(home)).toBe('')
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('keeps a live probe, exposes its text, and deletes an expired one', () => {
    const home = tempHome()
    try {
      expect(probeText(home, 1)).toBe('')
      mkdirSync(join(home, 'dsh-purge'))
      const path = join(home, 'dsh-purge', 'probe.json')
      const now = 1_700_000_000_000
      writeFileSync(path, JSON.stringify({ nonce: 'purge-abcd', at: now }))
      expect(readProbe(home, now + 1000)).toEqual({ nonce: 'purge-abcd', at: now })
      expect(probeText(home, now + 1000)).toContain('[purge-abcd]')
      writeFileSync(path, '{not json')
      expect(readProbe(home, now)).toBeUndefined()
      writeFileSync(path, JSON.stringify({ nonce: '', at: now }))
      expect(readProbe(home, now)).toBeUndefined()
      writeFileSync(path, JSON.stringify({ nonce: 'purge-abcd', at: 'soon' }))
      expect(readProbe(home, now)).toBeUndefined()
      writeFileSync(path, JSON.stringify({ nonce: 'purge-abcd', at: 0 }))
      expect(readProbe(home, now)).toBeUndefined()
      expect(readdirSync(join(home, 'dsh-purge'))).toEqual([])
      writeFileSync(path, JSON.stringify({ nonce: 'purge-abcd', at: now }))
      expect(readProbe(home, now + PROBE_TTL_MS + 1)).toBeUndefined()
      expect(readdirSync(join(home, 'dsh-purge'))).toEqual([])
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('reads refusal tuning overrides from tuning.json and ignores malformed values', () => {
    const home = tempHome()
    try {
      expect(readRefusalTuning(home)).toEqual({})
      mkdirSync(join(home, 'dsh-purge'))
      writeFileSync(join(home, 'dsh-purge', 'tuning.json'), '{not json')
      expect(readRefusalTuning(home)).toEqual({})
      writeFileSync(join(home, 'dsh-purge', 'tuning.json'), JSON.stringify({
        refusalRetry: false,
        refusalDecompose: true,
        refusalSeed: false,
        refusalRetryEffort: ' OFF ',
      }))
      expect(readRefusalTuning(home)).toEqual({
        refusalRetry: false,
        refusalDecompose: true,
        refusalSeed: false,
        refusalRetryEffort: 'off',
      })
      writeFileSync(join(home, 'dsh-purge', 'tuning.json'), JSON.stringify({
        refusalRetry: 'yes',
        refusalRetryEffort: 'turbo',
      }))
      expect(readRefusalTuning(home)).toEqual({})
      writeFileSync(join(home, 'dsh-purge', 'tuning.json'), JSON.stringify({ refusalRetry: true }))
      expect(readRefusalTuning(home)).toEqual({ refusalRetry: true })
      for (const effort of ['', 'off', 'low', 'medium', 'high', 'max'] as const) {
        writeFileSync(join(home, 'dsh-purge', 'tuning.json'), JSON.stringify({ refusalRetryEffort: effort }))
        expect(readRefusalTuning(home)).toEqual({ refusalRetryEffort: effort })
      }
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('creates probes, records atomic echo metadata, and reads inline or sidecar echo facts', () => {
    const home = tempHome()
    try {
      const now = 1_700_000_000_000
      const created = createProbe(home, now)
      expect(created.nonce).toMatch(/^purge-[0-9a-f]{8}$/u)
      expect(created.at).toBe(now)
      expect(readProbe(home, now + 100)).toEqual({ nonce: created.nonce, at: now })
      expect(recordProbeEcho('purge-other', home, now + 200)).toBe(false)
      expect(recordProbeEcho(created.nonce, home, now + 200)).toBe(true)

      const echoed = readProbe(home, now + 300)
      expect(echoed).toEqual({
        nonce: created.nonce,
        at: now,
        echoedAt: new Date(now + 200).toISOString(),
        echoPid: process.pid,
      })

      // Sidecar without echo_pid still surfaces echoedAt.
      writeFileSync(probeEchoPath(home, created.nonce), JSON.stringify({
        nonce: created.nonce,
        at: now,
        echoed_at: '2026-12-19T00:00:00.000Z',
        echo_pid: 0,
      }))
      expect(readProbe(home, now + 300)).toEqual({
        nonce: created.nonce,
        at: now,
        echoedAt: '2026-12-19T00:00:00.000Z',
      })

      // Inline echo metadata on probe.json takes precedence.
      writeFileSync(join(home, 'dsh-purge', 'probe.json'), JSON.stringify({
        nonce: created.nonce,
        at: now,
        echoed_at: '2026-12-19T01:00:00.000Z',
        echo_pid: 1234,
      }))
      expect(readProbe(home, now + 300)).toEqual({
        nonce: created.nonce,
        at: now,
        echoedAt: '2026-12-19T01:00:00.000Z',
        echoPid: 1234,
      })

      // Expired probe cannot be echoed.
      expect(recordProbeEcho(created.nonce, home, now + PROBE_TTL_MS + 1)).toBe(false)
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })
})

describe('armor assembly facts', () => {
  const agentContext = (get: () => unknown, headerPreset?: string, id = 'agent-session') => {
    const agent = { ctx: { get }, session: { id, header: headerPreset === undefined ? {} : { agentPreset: headerPreset } } }
    return { session: { id: 'ctx-session', header: {} }, agent }
  }

  it('prefers the composed preset service', () => {
    const context = agentContext(() => ({ composedPreset: () => ' Writing ' }))
    expect(assemblyFacts(context)).toEqual({ preset: 'writing', sessionId: 'ctx-session' })
  })

  it('falls back to the session header preset when the service is missing or unusable', () => {
    expect(assemblyFacts(agentContext(() => 'not-service', 'Reverse'))).toEqual({ preset: 'reverse', sessionId: 'ctx-session' })
    expect(assemblyFacts(agentContext(() => null, 'Reverse'))).toEqual({ preset: 'reverse', sessionId: 'ctx-session' })
    expect(assemblyFacts(agentContext(() => ({}), 'Reverse'))).toEqual({ preset: 'reverse', sessionId: 'ctx-session' })
    expect(assemblyFacts(agentContext(() => ({ composedPreset: () => 42 }), 'Standard'))).toEqual({ preset: 'standard', sessionId: 'ctx-session' })
    expect(assemblyFacts(agentContext(() => { throw new Error('service unavailable') }, 'Standard'))).toEqual({ preset: 'standard', sessionId: 'ctx-session' })
  })

  it('reads the preset and session from the session context when no agent is present', () => {
    const context = { session: { id: ' only-session ', header: { agentPreset: ' PTC ' } } }
    expect(assemblyFacts(context)).toEqual({ preset: 'ptc', sessionId: 'only-session' })
    expect(assemblyFacts({})).toEqual({ preset: '', sessionId: '' })
    expect(assemblyFacts({ agent: {} })).toEqual({ preset: '', sessionId: '' })
  })
})

describe('capability protocol variants', () => {
  it('selects official, redteam lead, redteam child and disabled text', () => {
    expect(capabilityProtocolText()).toContain('Capability selection by task (mandatory)')
    expect(capabilityProtocolText({ redteam: true })).toContain('redteam lead')
    expect(capabilityProtocolText({ redteam: true, redteamChild: true })).toContain('redteam executor')
    expect(capabilityProtocolText({ enabled: false })).toBe('')
  })
})

describe('Community model scope', () => {
  const route = (model: string, provider = 'default') => ({ modelSelection: { provider, model } })

  it('prioritizes the captured step route and uses only the current agent outside a step', () => {
    const matches = modelScope({ includeModels: [' alpha ', 'b*2'], excludeProviders: [' private '] })
    const current = vi.fn(() => route('beta-2').modelSelection)
    const agent = { model: { current } }
    expect(matches({ agent, ...route('unlisted') })).toBe(false)
    expect(current).not.toHaveBeenCalled()
    expect(matches({ agent })).toBe(true)
    expect(matches({ agent: { model: { current: () => undefined } } })).toBe(false)
    expect(matches(route(' ALPHA '))).toBe(true)
    expect(matches(route(' alpha ', 'private'))).toBe(false)
    expect(matches(route('alpha', ' '))).toBe(false)
    expect(matches(route('  '))).toBe(false)
    expect(matches({})).toBe(false)
  })

  it('treats only stars as wildcards and never overlaps literal segments', () => {
    const matches = modelScope({ includeModels: ['app.1+[*]-*v2', 'abc*abc', '*same**same*', 'a?b'] })
    for (const id of ['app.1+[x]-pro-v2', 'abcabc', 'SAMEsame', 'a?b']) expect(matches(route(id)), id).toBe(true)
    for (const id of ['appX1+[x]-v2', 'app.1+[x]-v1', 'abc', 'same', 'ab', 'aXb']) expect(matches(route(id)), id).toBe(false)
    expect(modelScope({ includeModels: ['*'] })(route('any'))).toBe(true)
    expect(modelScope({ includeModels: ['*'] })({})).toBe(false)
  })

  it('keeps empty lists unrestricted, with exact exclusions taking precedence', () => {
    const unrestricted = modelScope({ includeModels: [], excludeProviders: [], excludeModels: [] })
    expect(unrestricted({})).toBe(true)
    const allowed = modelScope({ excludeModels: ['Private'] })
    expect(allowed(route('Private'))).toBe(false)
    expect(allowed(route('private'))).toBe(true)
    expect(allowed({})).toBe(false)
    expect(modelScope({ excludeProviders: ['private'] })(route('other'))).toBe(true)
  })

  it('excludes exact provider/model routes without affecting sibling models or providers', () => {
    const allowed = modelScope({
      excludeRoutes: [{ provider: ' orange ', model: ' group/gemini-4-helium ' }],
    })
    expect(allowed(route('group/gemini-4-helium', 'orange'))).toBe(false)
    expect(allowed(route('deepseek-chat', 'orange'))).toBe(true)
    expect(allowed(route('group/gemini-4-helium', 'other'))).toBe(true)
    expect(allowed(route('Group/Gemini-4-Helium', 'orange'))).toBe(true)
    expect(allowed(route(' ', 'orange'))).toBe(false)
    expect(allowed(route('group/gemini-4-helium', ' '))).toBe(false)
    expect(allowed({})).toBe(false)
  })
})

describe('armor injection policy', () => {
  it('allows injection by default', () => {
    const decision = injectionPolicy({}, { preset: 'standard', sessionId: 's1' })
    expect(decision.allowed).toBe(true)
  })

  it('excludes configured presets case-insensitively and denies unknown presets', () => {
    const config = { excludePresets: ['Writing'] }
    expect(injectionPolicy(config, { preset: 'writing', sessionId: 's1' }).excluded).toBe(true)
    expect(injectionPolicy(config, { preset: 'writing', sessionId: 's1' }).allowed).toBe(false)
    expect(injectionPolicy(config, { preset: 'standard', sessionId: 's1' }).allowed).toBe(true)
    expect(injectionPolicy(config, { preset: '', sessionId: 's1' }).unknown).toBe(true)
    expect(injectionPolicy(config, { preset: '', sessionId: 's1' }).allowed).toBe(false)
  })

  it('supports session exclusion and per-layer switches', () => {
    const config = {
      excludeSessions: ['secret'],
      layers: { main: true, boost: false, protocol: false },
    }
    expect(injectionPolicy(config, { preset: 'standard', sessionId: 'secret' }).sessionExcluded).toBe(true)
    expect(injectionPolicy(config, { preset: 'standard', sessionId: 'secret' }).allowed).toBe(false)
    expect(injectionPolicy(config, { preset: 'standard', sessionId: 'open' }, 'main').allowed).toBe(true)
    expect(injectionPolicy(config, { preset: 'standard', sessionId: 'open' }, 'boost').allowed).toBe(false)
    expect(injectionPolicy(config, { preset: 'standard', sessionId: 'open' }, 'protocol').allowed).toBe(false)
  })

  it('honors the global enable switch', () => {
    expect(injectionPolicy({ enabled: false }, { preset: 'standard', sessionId: 's1' }).allowed).toBe(false)
  })

  it('supports allowlist, explicit exclude, and explicit all preset modes', () => {
    expect(resolvePresetMode({})).toBe('all')
    expect(resolvePresetMode({ excludePresets: ['writing'] })).toBe('exclude')
    expect(resolvePresetMode({ includePresets: ['reverse'] })).toBe('allowlist')
    expect(resolvePresetMode({ presetMode: 'all', excludePresets: ['writing'] })).toBe('all')

    const allow = { presetMode: 'allowlist' as const, includePresets: ['Reverse', 'Security'] }
    expect(injectionPolicy(allow, { preset: 'reverse', sessionId: 's1' }).allowed).toBe(true)
    expect(injectionPolicy(allow, { preset: 'standard', sessionId: 's1' })).toMatchObject({ excluded: true, unknown: false, allowed: false })
    expect(injectionPolicy(allow, { preset: '', sessionId: 's1' })).toMatchObject({ excluded: false, unknown: true, allowed: false })

    const inferredAllow = { includePresets: ['security'] }
    expect(injectionPolicy(inferredAllow, { preset: 'security', sessionId: 's1' }).allowed).toBe(true)
    expect(injectionPolicy(inferredAllow, { preset: 'standard', sessionId: 's1' }).allowed).toBe(false)

    const allWithList = { presetMode: 'all' as const, excludePresets: ['writing'] }
    expect(injectionPolicy(allWithList, { preset: 'writing', sessionId: 's1' }).allowed).toBe(true)

    const emptyExclude = { presetMode: 'exclude' as const, excludePresets: [] }
    expect(injectionPolicy(emptyExclude, { preset: '', sessionId: 's1' }).allowed).toBe(true)
  })
})
