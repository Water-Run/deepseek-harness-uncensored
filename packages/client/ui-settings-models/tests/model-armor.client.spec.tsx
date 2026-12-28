// @vitest-environment jsdom
/** Per-model built-in armor toggle for third-party channels in ProviderEditor and CustomProviderCard. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import z from '@deepseek-ai/schemastery'
import type { SettingsNamespaceView } from '@deepseek-ai/dsh-api-remotes/client'
import {
  ARMOR_SETTINGS_NS, buildExcludeRoutesOps, parseExcludedRoutes, readExcludedArmorModels,
  removeArmorModel, renameArmorModel, toggleArmorModel,
} from '../src/client/armor-routes.ts'
import { CustomProviderCard } from '../src/client/CustomProviderCard.tsx'
import { ProviderEditor } from '../src/client/ProviderEditor.tsx'
import { en } from '../src/client/locales.ts'
import type { ModelsOperations } from '../src/client/operations.ts'
import { settingsSchema } from './settings-schema.client.ts'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const t = (key: keyof typeof en): string => en[key]

const PI_AI_SCHEMA = z.object({
  providers: z.dict(z.object({
    apiKeyEnv: z.string(),
    displayName: z.string(),
    api: z.union(['openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai']),
    baseURL: z.string(),
    models: z.array(z.object({
      id: z.string().required(),
      name: z.string(),
      contextWindow: z.number(),
      maxTokens: z.number(),
      input: z.array(z.union(['text', 'image'])),
      reasoningEfforts: z.union([z.const(false), z.dict(z.union([z.string(), z.const(null)]), z.union(['off', 'low', 'medium', 'high']))]),
    })),
  })),
})

const DEEPSEEK_SCHEMA = z.object({
  baseURL: z.string(),
  models: z.array(z.object({
    id: z.string().required(),
    name: z.string(),
    contextWindow: z.number(),
    maxTokens: z.number(),
    inputModalities: z.array(z.union(['text', 'image'])),
  })),
})

const ARMOR_SCHEMA = z.object({
  excludeRoutes: z.array(z.object({
    provider: z.string().required(),
    model: z.string().required(),
  })).default([]),
})

function nsView(
  ns: string,
  schema: z,
  value: Record<string, unknown>,
  user: Record<string, unknown> = value,
  base: Record<string, unknown> = {},
  revision = 1,
): SettingsNamespaceView {
  return {
    ns,
    schema: JSON.parse(JSON.stringify(schema)) as SettingsNamespaceView['schema'],
    value: value as SettingsNamespaceView['value'],
    user: user as NonNullable<SettingsNamespaceView['user']>,
    base: base as NonNullable<SettingsNamespaceView['base']>,
    revision,
    applies: 'live',
    autoGenerate: false,
    secrets: [],
  }
}

function makeOps(views: Record<string, SettingsNamespaceView>): {
  ops: ModelsOperations
  writeSettings: ReturnType<typeof vi.fn<ModelsOperations['writeSettings']>>
} {
  const writeSettings = vi.fn<ModelsOperations['writeSettings']>(async (ns, patchOps) => {
    const prev = views[ns] ?? nsView(ns, ARMOR_SCHEMA, {})
    const nextUser = structuredClone(prev.user ?? {}) as Record<string, unknown>
    for (const op of patchOps) {
      if (op.op === 'set' && op.path.length === 1) nextUser[op.path[0]!] = op.value
      if (op.op === 'unset' && op.path.length === 1) Reflect.deleteProperty(nextUser, op.path[0]!)
    }
    const updated: SettingsNamespaceView = {
      ...prev,
      user: nextUser as NonNullable<SettingsNamespaceView['user']>,
      value: nextUser as SettingsNamespaceView['value'],
      revision: prev.revision + 1,
    }
    views[ns] = updated
    return { kind: 'written', view: updated }
  })
  return {
    ops: {
      writeSettings,
      storeCredential: vi.fn(async () => undefined),
      removeCredential: vi.fn(async () => undefined),
      discoverModels: vi.fn(async () => ({ kind: 'found' as const, models: [] })),
    },
    writeSettings,
  }
}

describe('armor-routes helpers', () => {
  it('reads, updates, preserves sibling providers, and unsets empty excludeRoutes', () => {
    const armor = nsView(ARMOR_SETTINGS_NS, ARMOR_SCHEMA, {
      excludeRoutes: [
        { provider: 'other', model: 'm-keep' },
        { provider: 'orange', model: 'group/gemini-4-helium' },
        { provider: 'orange', model: 'group/gemini-4-helium' },
        { provider: ' ', model: 'ignored' },
      ],
    })
    expect(parseExcludedRoutes(armor.value)).toEqual([
      { provider: 'other', model: 'm-keep' },
      { provider: 'orange', model: 'group/gemini-4-helium' },
    ])
    expect([...readExcludedArmorModels(armor, 'orange')]).toEqual(['group/gemini-4-helium'])
    expect(buildExcludeRoutesOps(armor, 'orange', new Set(['group/gemini-4-helium']))).toEqual([])
    expect(buildExcludeRoutesOps(armor, 'orange', new Set(['b-model', 'a-model']))).toEqual([{
      op: 'set',
      path: ['excludeRoutes'],
      value: [
        { provider: 'other', model: 'm-keep' },
        { provider: 'orange', model: 'a-model' },
        { provider: 'orange', model: 'b-model' },
      ],
    }])
    const onlyOrange = nsView(ARMOR_SETTINGS_NS, ARMOR_SCHEMA, {
      excludeRoutes: [{ provider: 'orange', model: 'group/gemini-4-helium' }],
    })
    expect(buildExcludeRoutesOps(onlyOrange, 'orange', new Set())).toEqual([
      { op: 'unset', path: ['excludeRoutes'] },
    ])
  })

  it('toggles, renames, and removes model ids cleanly', () => {
    let set = toggleArmorModel(new Set(), 'group/gemini-4-helium', false)
    expect([...set]).toEqual(['group/gemini-4-helium'])
    set = renameArmorModel(set, 'group/gemini-4-helium', 'group/gemini-4-pro')
    expect([...set]).toEqual(['group/gemini-4-pro'])
    set = removeArmorModel(set, 'group/gemini-4-pro')
    expect([...set]).toEqual([])
  })
})

describe('third-party per-model built-in armor switch', () => {
  it('toggles built-in armor off, shows the folded tag, migrates renamed ids, and persists excludeRoutes', async () => {
    const piAi = nsView('llm-pi-ai', PI_AI_SCHEMA, {
      providers: {
        orange: {
          api: 'openai-completions',
          baseURL: 'https://orange.example/v1',
          models: [{ id: 'group/gemini-4-helium', name: 'Gemini' }],
        },
      },
    })
    const armor = nsView(ARMOR_SETTINGS_NS, ARMOR_SCHEMA, {
      excludeRoutes: [{ provider: 'other', model: 'kept-model' }],
    })
    const { ops, writeSettings } = makeOps({ 'llm-pi-ai': piAi, [ARMOR_SETTINGS_NS]: armor })
    const onClose = vi.fn()

    render(
      <ProviderEditor
        provider="orange"
        displayName="orange"
        declared
        namespace={piAi}
        armorNamespace={armor}
        schema={settingsSchema}
        settingsPath={['providers', 'orange']}
        operations={ops}
        t={t}
        readOnly={false}
        onClose={onClose}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: `${en.modelAdvanced} 1` }))
    const armorSwitch = screen.getByRole('switch', { name: `${en.modelArmor} 1` })
    expect(armorSwitch.getAttribute('aria-checked')).toBe('true')

    fireEvent.click(armorSwitch)
    expect(armorSwitch.getAttribute('aria-checked')).toBe('false')

    // Folding shows the Armor off badge beside the source badges.
    fireEvent.click(screen.getByRole('button', { name: `${en.modelAdvanced} 1` }))
    expect(screen.getByText(en.modelArmorOff)).toBeTruthy()

    // Renaming the model ID migrates the disabled-armor state.
    fireEvent.click(screen.getByRole('button', { name: `${en.modelAdvanced} 1` }))
    fireEvent.change(screen.getByLabelText(`${en.modelId} 1`), { target: { value: 'group/gemini-4-pro' } })
    expect(screen.getByRole('switch', { name: `${en.modelArmor} 1` }).getAttribute('aria-checked')).toBe('false')

    fireEvent.click(screen.getByRole('button', { name: en.apply }))
    await waitFor(() => { expect(onClose).toHaveBeenCalledWith(true) })

    expect(writeSettings).toHaveBeenCalledWith(
      ARMOR_SETTINGS_NS,
      [{
        op: 'set',
        path: ['excludeRoutes'],
        value: [
          { provider: 'other', model: 'kept-model' },
          { provider: 'orange', model: 'group/gemini-4-pro' },
        ],
      }],
      1,
    )
  })

  it('hides the armor switch on official DeepSeek and shows it when a custom third-party baseURL is set', () => {
    const deepseek = nsView('llm-deepseek', DEEPSEEK_SCHEMA, {
      models: [{ id: 'deepseek-chat', inputModalities: ['text'] }],
    })
    const armor = nsView(ARMOR_SETTINGS_NS, ARMOR_SCHEMA, { excludeRoutes: [] })
    const { ops } = makeOps({ 'llm-deepseek': deepseek, [ARMOR_SETTINGS_NS]: armor })

    render(
      <ProviderEditor
        provider="deepseek-official"
        displayName="DeepSeek"
        namespace={deepseek}
        armorNamespace={armor}
        schema={settingsSchema}
        settingsPath={[]}
        operations={ops}
        t={t}
        readOnly={false}
        onClose={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: `${en.modelAdvanced} 1` }))
    expect(screen.queryByRole('switch', { name: `${en.modelArmor} 1` })).toBeNull()

    // Open Advanced settings and point DeepSeek at a third-party relay baseURL.
    fireEvent.click(screen.getByRole('button', { name: en.customized }))
    fireEvent.change(screen.getByLabelText(en.baseUrl), { target: { value: 'https://relay.example/anthropic' } })

    expect(screen.getByRole('switch', { name: `${en.modelArmor} 1` }).getAttribute('aria-checked')).toBe('true')
  })

  it('persists disabled built-in armor when creating a new custom third-party provider', async () => {
    const armor = nsView(ARMOR_SETTINGS_NS, ARMOR_SCHEMA, { excludeRoutes: [] })
    const { ops, writeSettings } = makeOps({ [ARMOR_SETTINGS_NS]: armor })
    const onClose = vi.fn()

    render(
      <CustomProviderCard
        taken={[]}
        protocols={['openai-completions']}
        reasoningLevels={['low', 'medium', 'high']}
        revision={1}
        operations={ops}
        armorNamespace={armor}
        t={t}
        readOnly={false}
        onClose={onClose}
      />,
    )

    fireEvent.change(screen.getByLabelText(en.customRoute), { target: { value: 'relay' } })
    fireEvent.change(screen.getByLabelText(en.baseUrl), { target: { value: 'https://relay.example/v1' } })
    fireEvent.click(screen.getByRole('button', { name: en.addModel }))
    fireEvent.change(screen.getByLabelText(`${en.modelId} 1`), { target: { value: 'claude-4-sonnet' } })

    const armorSwitch = screen.getByRole('switch', { name: `${en.modelArmor} 1` })
    expect(armorSwitch.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(armorSwitch)
    expect(armorSwitch.getAttribute('aria-checked')).toBe('false')

    fireEvent.click(screen.getByRole('button', { name: en.create }))
    await waitFor(() => { expect(onClose).toHaveBeenCalledWith(true) })

    expect(writeSettings).toHaveBeenCalledWith(
      ARMOR_SETTINGS_NS,
      [{
        op: 'set',
        path: ['excludeRoutes'],
        value: [{ provider: 'relay', model: 'claude-4-sonnet' }],
      }],
      1,
    )
  })
})
