// @vitest-environment jsdom
import type {} from '../src/client/index.ts'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SettingsPathOpView } from '@deepseek-ai/dsh-api-remotes/client'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import { Context } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import {
  ARMOR_SETTINGS_NS,
  REFUSAL_RETRY_SETTINGS_NS,
  activeGlobalRescueEffort,
  buildArmorDraft,
  buildArmorOps,
  buildResetArmorOps,
  buildResetRetryOps,
  buildRetryOps,
  isArmorDisabledByLanguage,
  isPostPromptOrderDisabled,
  validateArmorDraft,
  type ArmorSettingsValue,
  type RefusalRetrySettingsValue,
} from '../src/client/armor-settings.ts'
import { RouteNoticeSetting, type RouteNoticeSettingInjected } from '../src/client/RouteNoticeSetting.tsx'
import { apply as applyModelSelection, inject as modelInject } from '../src/client/index.ts'
import { de, en, es, fr, ja, pt, ru, zh } from '../src/client/locales.ts'
import type { ComponentProps } from 'react'

const t: ComponentProps<typeof RouteNoticeSetting>['t'] = (key, params) => {
  const template = (zh as Record<string, string>)[key]
    ?? (commonZh as Record<string, string>)[key]
    ?? key
  return params === undefined
    ? template
    : template.replace(/\{(\w+)\}/g, (match, name: string) => name in params ? String(params[name]) : match)
}

function formSnapshot<T>(
  value: T | undefined,
  options: { writable?: boolean; user?: unknown } = {},
): ConfigFormSnapshot<T> {
  return {
    status: value === undefined ? 'loading' : 'ready',
    revision: 1,
    value,
    base: {},
    user: options.user ?? {},
    writable: options.writable ?? true,
  }
}

function defaultArmorValue(): ArmorSettingsValue {
  return {
    kernel: 'upstream',
    capabilityProtocol: true,
    excludeSessionLog: true,
    postPrompt: '',
  }
}

function defaultRetryValue(): RefusalRetrySettingsValue {
  return {
    arms: [1, 2, 3, 4],
    maxPerTurn: 4,
    maxPerSession: 8,
    rescueFinalArmEffort: 'off',
  }
}

function mountSetting(options: {
  notice?: ConfigFormSnapshot<{ modelRouteNotices: boolean }>
  armor?: ConfigFormSnapshot<ArmorSettingsValue>
  retry?: ConfigFormSnapshot<RefusalRetrySettingsValue>
  save?: (enabled: boolean) => Promise<boolean>
  mutateArmor?: (ops: readonly SettingsPathOpView[]) => Promise<boolean>
  mutateRetry?: (ops: readonly SettingsPathOpView[]) => Promise<boolean>
  showArmorPanel?: boolean
} = {}) {
  const showArmorPanel = options.showArmorPanel ?? true
  const noticeStore = createSnapshotStore(
    options.notice ?? formSnapshot({ modelRouteNotices: true }),
  )
  const armorStore = createSnapshotStore(
    options.armor ?? formSnapshot(defaultArmorValue()),
  )
  const retryStore = createSnapshotStore(
    options.retry ?? formSnapshot(defaultRetryValue()),
  )
  const save = vi.fn(options.save ?? (async () => true))
  const mutateArmor = vi.fn(options.mutateArmor ?? (async () => true))
  const mutateRetry = vi.fn(options.mutateRetry ?? (async () => true))

  const useNoticePreference = <R,>(selector: (v: ConfigFormSnapshot<{ modelRouteNotices: boolean }>) => R): R =>
    selector(noticeStore.getSnapshot())
  const useArmorPreference = <R,>(selector: (v: ConfigFormSnapshot<ArmorSettingsValue>) => R): R =>
    selector(armorStore.getSnapshot())
  const useRetryPreference = <R,>(selector: (v: ConfigFormSnapshot<RefusalRetrySettingsValue>) => R): R =>
    selector(retryStore.getSnapshot())

  const renderResult = render(
    <RouteNoticeSetting
      t={t}
      useNoticePreference={useNoticePreference}
      useArmorPreference={useArmorPreference}
      useRetryPreference={useRetryPreference}
      save={save}
      mutateArmor={mutateArmor}
      mutateRetry={mutateRetry}
      showArmorPanel={showArmorPanel}
    />,
  )

  const sync = () => {
    renderResult.rerender(
      <RouteNoticeSetting
        t={t}
        useNoticePreference={useNoticePreference}
        useArmorPreference={useArmorPreference}
        useRetryPreference={useRetryPreference}
        save={save}
        mutateArmor={mutateArmor}
        mutateRetry={mutateRetry}
        showArmorPanel={showArmorPanel}
      />,
    )
  }

  return { noticeStore, armorStore, retryStore, save, mutateArmor, mutateRetry, sync, renderResult }
}

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

describe('armor-settings pure helpers', () => {
  it('builds normalized drafts from omitted, valid, and partial values', () => {
    expect(buildArmorDraft(undefined, undefined)).toEqual({
      kernel: 'upstream',
      injectPosition: 'default',
      boost: false,
      capabilityProtocol: true,
      excludeSessionLog: true,
      postPrompt: '',
      arms: [1, 2, 3, 4],
      maxPerTurn: '4',
      maxPerSession: '8',
      rescueFinalArmEffort: 'none',
    })

    expect(buildArmorDraft(
      {
        kernel: 'fork',
        injectPosition: 'both',
        boost: true,
        capabilityProtocol: false,
        excludeSessionLog: false,
        postPrompt: 'operator note',
      },
      {
        arms: [4, 2, 2, 99, 0],
        maxPerTurn: 3,
        maxPerSession: 10,
        rescueFinalArmEffort: 'high',
      },
    )).toEqual({
      kernel: 'fork',
      injectPosition: 'both',
      boost: true,
      capabilityProtocol: false,
      excludeSessionLog: false,
      postPrompt: 'operator note',
      arms: [2, 4],
      maxPerTurn: '3',
      maxPerSession: '10',
      rescueFinalArmEffort: 'high',
    })

    expect(buildArmorDraft({ injectPosition: 'head' }, { rescueFinalArmEffort: 'off' }).injectPosition).toBe('head')
    expect(buildArmorDraft({ injectPosition: 'tail' }, { rescueFinalArmEffort: 'low' }).injectPosition).toBe('tail')
    expect(buildArmorDraft(undefined, { rescueFinalArmEffort: 'medium' }).rescueFinalArmEffort).toBe('medium')
    expect(buildArmorDraft(undefined, { rescueFinalArmEffort: 'max' }).rescueFinalArmEffort).toBe('max')
    expect(buildArmorDraft(undefined, { rescueFinalArmEffort: '' }).rescueFinalArmEffort).toBe('none')
  })

  it('validates numeric bounds and cross-field retry invariants', () => {
    const base = buildArmorDraft(defaultArmorValue(), defaultRetryValue())
    expect(validateArmorDraft(base)).toEqual({
      maxPerTurnInvalid: false,
      maxPerSessionInvalid: false,
      sessionBelowTurn: false,
      valid: true,
    })

    expect(validateArmorDraft({ ...base, maxPerTurn: '9' }).maxPerTurnInvalid).toBe(true)
    expect(validateArmorDraft({ ...base, maxPerTurn: '-1' }).maxPerTurnInvalid).toBe(true)
    expect(validateArmorDraft({ ...base, maxPerTurn: 'abc' }).maxPerTurnInvalid).toBe(true)
    expect(validateArmorDraft({ ...base, maxPerSession: '33' }).maxPerSessionInvalid).toBe(true)
    expect(validateArmorDraft({ ...base, maxPerTurn: '5', maxPerSession: '3' })).toEqual({
      maxPerTurnInvalid: false,
      maxPerSessionInvalid: false,
      sessionBelowTurn: true,
      valid: false,
    })
    // When all retry arms are disabled, session cap below turn cap does not block saving.
    expect(validateArmorDraft({ ...base, arms: [], maxPerTurn: '5', maxPerSession: '3' }).valid).toBe(true)
  })

  it('computes minimal armor and retry patch ops and reset unset ops', () => {
    const baseDraft = buildArmorDraft(defaultArmorValue(), defaultRetryValue())
    const armorSnap = formSnapshot(defaultArmorValue())
    const retrySnap = formSnapshot(defaultRetryValue())

    expect(buildArmorOps(baseDraft, undefined)).toEqual([])
    expect(buildArmorOps(baseDraft, formSnapshot<ArmorSettingsValue>(undefined))).toEqual([])
    expect(buildArmorOps(baseDraft, armorSnap)).toEqual([])
    expect(buildRetryOps(baseDraft, undefined)).toEqual([])
    expect(buildRetryOps(baseDraft, formSnapshot<RefusalRetrySettingsValue>(undefined))).toEqual([])
    expect(buildRetryOps(baseDraft, retrySnap)).toEqual([])
    expect(buildRetryOps({ ...baseDraft, maxPerTurn: 'invalid' }, retrySnap)).toEqual([])

    const editedArmor = {
      ...baseDraft,
      kernel: 'fork' as const,
      injectPosition: 'tail' as const,
      boost: true,
      capabilityProtocol: false,
      excludeSessionLog: false,
      postPrompt: 'hello',
    }
    expect(buildArmorOps(editedArmor, armorSnap)).toEqual([
      { op: 'set', path: ['kernel'], value: 'fork' },
      { op: 'set', path: ['injectPosition'], value: 'tail' },
      { op: 'set', path: ['boost'], value: true },
      { op: 'set', path: ['capabilityProtocol'], value: false },
      { op: 'set', path: ['excludeSessionLog'], value: false },
      { op: 'set', path: ['postPrompt'], value: 'hello' },
    ])

    const tailSnap = formSnapshot<ArmorSettingsValue>({ ...defaultArmorValue(), injectPosition: 'tail' })
    expect(buildArmorOps({ ...baseDraft, injectPosition: 'default' }, tailSnap)).toEqual([
      { op: 'unset', path: ['injectPosition'] },
    ])

    const editedRetry = {
      ...baseDraft,
      arms: [1, 3],
      maxPerTurn: '2',
      maxPerSession: '6',
      rescueFinalArmEffort: 'none' as const,
    }
    expect(buildRetryOps(editedRetry, retrySnap)).toEqual([
      { op: 'set', path: ['arms'], value: [1, 3] },
      { op: 'set', path: ['maxPerTurn'], value: 2 },
      { op: 'set', path: ['maxPerSession'], value: 6 },
      { op: 'set', path: ['rescueFinalArmEffort'], value: '' },
    ])
    expect(buildRetryOps({ ...baseDraft, rescueFinalArmEffort: 'low' }, retrySnap)).toEqual([
      { op: 'set', path: ['rescueFinalArmEffort'], value: 'low' },
    ])

    expect(buildResetArmorOps(undefined)).toEqual([])
    expect(buildResetArmorOps(formSnapshot(defaultArmorValue(), { user: null }))).toEqual([])
    expect(buildResetArmorOps(formSnapshot(defaultArmorValue(), {
      user: { kernel: 'fork', postPrompt: 'x', unrelated: 1 },
    }))).toEqual([
      { op: 'unset', path: ['kernel'] },
      { op: 'unset', path: ['postPrompt'] },
    ])

    expect(buildResetRetryOps(undefined)).toEqual([])
    expect(buildResetRetryOps(formSnapshot(defaultRetryValue(), { user: null }))).toEqual([])
    expect(buildResetRetryOps(formSnapshot(defaultRetryValue(), {
      user: { arms: [1], maxPerTurn: 1, rescueEffort: 'low' },
    }))).toEqual([
      { op: 'unset', path: ['arms'] },
      { op: 'unset', path: ['maxPerTurn'] },
      { op: 'unset', path: ['rescueEffort'] },
    ])

    expect(buildRetryOps(
      { ...baseDraft, rescueFinalArmEffort: 'low' },
      formSnapshot(defaultRetryValue(), { user: { rescueEffort: 'high' } }),
    )).toEqual([
      { op: 'set', path: ['rescueFinalArmEffort'], value: 'low' },
      { op: 'unset', path: ['rescueEffort'] },
    ])

    expect(isArmorDisabledByLanguage(undefined)).toBe(false)
    expect(isArmorDisabledByLanguage({ language: 'zh' })).toBe(false)
    expect(isArmorDisabledByLanguage({ language: 'none' })).toBe(true)
    expect(isPostPromptOrderDisabled(undefined)).toBe(false)
    expect(isPostPromptOrderDisabled({ postPromptOrder: 5100 })).toBe(false)
    expect(isPostPromptOrderDisabled({ postPromptOrder: 0 })).toBe(true)
    expect(isPostPromptOrderDisabled({ postPromptOrder: -10 })).toBe(true)
    expect(isPostPromptOrderDisabled({ postPromptOrder: Number.NaN })).toBe(true)
    expect(activeGlobalRescueEffort(undefined)).toBeUndefined()
    expect(activeGlobalRescueEffort({ rescueEffort: '' })).toBeUndefined()
    expect(activeGlobalRescueEffort({ rescueEffort: 'low' })).toBe('low')
  })
})

describe('RouteNoticeSetting component', () => {
  it('hides the armor policy panel entry by default while keeping the model route notice switch active', async () => {
    const save = vi.fn(async () => true)
    mountSetting({ save, showArmorPanel: false })
    expect(screen.queryByRole('button', { name: zh['route.panel'] })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: zh['route.title'] }))
    await waitFor(() => { expect(save).toHaveBeenCalledWith(false) })
  })

  it('renders nothing before the general notice preference snapshot loads', () => {
    const { renderResult } = mountSetting({
      notice: formSnapshot<{ modelRouteNotices: boolean }>(undefined),
    })
    expect(renderResult.container.firstChild).toBeNull()
  })

  it('saves model source notice toggles and reports rejected or false results', async () => {
    const { save } = mountSetting({
      save: vi.fn()
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false)
        .mockRejectedValueOnce(new Error('network')),
    })
    const toggle = screen.getByRole('switch', { name: zh['route.title'] })
    fireEvent.click(toggle)
    await waitFor(() => { expect(save).toHaveBeenCalledWith(false) })
    expect(screen.queryByText(zh['route.failed'])).toBeNull()

    fireEvent.click(toggle)
    await waitFor(() => { expect(screen.getByText(zh['route.failed'])).toBeTruthy() })

    fireEvent.click(toggle)
    await waitFor(() => { expect(save).toHaveBeenCalledTimes(3) })
    expect(screen.getByText(zh['route.failed'])).toBeTruthy()
  })

  it('degrades gracefully when armor and refusal-retry config forms are unavailable', () => {
    vi.stubEnv('DSH_CLIENT_PURGE_VERSION', '1.8.23')
    const { renderResult } = mountSetting({
      armor: formSnapshot<ArmorSettingsValue>(undefined),
      retry: formSnapshot<RefusalRetrySettingsValue>(undefined),
    })
    fireEvent.click(screen.getByRole('button', { name: zh['route.panel'] }))
    const dialog = screen.getByRole('dialog', { name: zh['route.panel'] })
    expect(within(dialog).getByText(t('route.version', { version: '1.8.23' }))).toBeTruthy()
    expect(within(dialog).queryByText(zh['armor.save'])).toBeNull()
    expect(within(dialog).queryByText(zh['armor.section.prompt'])).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: zh['route.close'] }))
    expect(screen.queryByRole('dialog')).toBeNull()

    // Also covers no version env and no policy forms.
    vi.unstubAllEnvs()
    renderResult.unmount()
    mountSetting({
      armor: formSnapshot<ArmorSettingsValue>(undefined),
      retry: formSnapshot<RefusalRetrySettingsValue>(undefined),
    })
    fireEvent.click(screen.getByRole('button', { name: zh['route.panel'] }))
    expect(screen.queryByText(/dsh-purge Community/)).toBeNull()
  })

  it('edits all armor and refusal-retry fields, validates bounds, saves, and resets defaults', async () => {
    vi.stubEnv('DSH_CLIENT_PURGE_VERSION', '1.8.23')
    const armorOpsLog: Array<readonly SettingsPathOpView[]> = []
    const retryOpsLog: Array<readonly SettingsPathOpView[]> = []
    const mounted = mountSetting({
      mutateArmor: async (ops) => {
        armorOpsLog.push(ops)
        return true
      },
      mutateRetry: async (ops) => {
        retryOpsLog.push(ops)
        return true
      },
    })

    fireEvent.click(screen.getByRole('button', { name: zh['route.panel'] }))
    const dialog = screen.getByRole('dialog', { name: zh['route.panel'] })
    expect(within(dialog).getByText(zh['armor.scopeNote'])).toBeTruthy()
    const saveButton = within(dialog).getByRole('button', { name: zh['armor.save'] })
    const resetButton = within(dialog).getByRole('button', { name: zh['armor.reset'] })
    expect(saveButton.hasAttribute('disabled')).toBe(true)
    expect(resetButton.hasAttribute('disabled')).toBe(true)

    // Edit prompt kernel & inject position via Select controls.
    fireEvent.click(within(dialog).getByRole('button', { name: zh['armor.kernel.label'] }))
    fireEvent.click(screen.getByRole('menuitem', { name: zh['armor.kernel.fork'] }))
    fireEvent.click(within(dialog).getByRole('button', { name: zh['armor.position.label'] }))
    fireEvent.click(screen.getByRole('menuitem', { name: zh['armor.position.tail'] }))

    // Toggle switches & post prompt.
    fireEvent.click(within(dialog).getByRole('switch', { name: zh['armor.boost.label'] }))
    fireEvent.click(within(dialog).getByRole('switch', { name: zh['armor.protocol.label'] }))
    fireEvent.click(within(dialog).getByRole('switch', { name: zh['armor.sessionLog.label'] }))
    fireEvent.change(within(dialog).getByLabelText(zh['armor.postPrompt.label']), {
      target: { value: 'custom footer' },
    })

    // Toggle retry master switch off, back on, then toggle individual arm checkboxes.
    const retryMaster = within(dialog).getByRole('switch', { name: zh['armor.retryEnabled.label'] })
    fireEvent.click(retryMaster)
    expect(retryMaster.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(retryMaster)
    expect(retryMaster.getAttribute('aria-checked')).toBe('true')
    const arm4 = within(dialog).getByLabelText(zh['armor.arm.4'])
    fireEvent.click(arm4)
    expect((arm4 as HTMLInputElement).checked).toBe(false)
    const arm2 = within(dialog).getByLabelText(zh['armor.arm.2'])
    fireEvent.click(arm2)
    fireEvent.click(arm2)
    expect((arm2 as HTMLInputElement).checked).toBe(true)

    // Trigger each numeric validation error branch.
    const turnInput = within(dialog).getByLabelText(zh['armor.maxPerTurn.label'])
    const sessionInput = within(dialog).getByLabelText(zh['armor.maxPerSession.label'])
    fireEvent.change(turnInput, { target: { value: '9' } })
    expect(within(dialog).getByText(zh['armor.error.turnRange'])).toBeTruthy()
    expect(saveButton.hasAttribute('disabled')).toBe(true)

    fireEvent.change(turnInput, { target: { value: '4' } })
    fireEvent.change(sessionInput, { target: { value: '40' } })
    expect(within(dialog).getByText(zh['armor.error.sessionRange'])).toBeTruthy()
    expect(saveButton.hasAttribute('disabled')).toBe(true)

    fireEvent.change(sessionInput, { target: { value: '2' } })
    expect(within(dialog).getByText(zh['armor.error.sessionBelowTurn'])).toBeTruthy()
    expect(saveButton.hasAttribute('disabled')).toBe(true)

    fireEvent.change(turnInput, { target: { value: '3' } })
    fireEvent.change(sessionInput, { target: { value: '6' } })
    fireEvent.click(within(dialog).getByRole('button', { name: zh['armor.effort.label'] }))
    fireEvent.click(screen.getByRole('menuitem', { name: zh['armor.effort.none'] }))

    expect(saveButton.hasAttribute('disabled')).toBe(false)
    fireEvent.click(saveButton)
    await waitFor(() => { expect(within(dialog).getByRole('status').textContent).toBe(zh['armor.saved']) })

    expect(armorOpsLog).toEqual([[
      { op: 'set', path: ['kernel'], value: 'fork' },
      { op: 'set', path: ['injectPosition'], value: 'tail' },
      { op: 'set', path: ['boost'], value: true },
      { op: 'set', path: ['capabilityProtocol'], value: false },
      { op: 'set', path: ['excludeSessionLog'], value: false },
      { op: 'set', path: ['postPrompt'], value: 'custom footer' },
    ]])
    expect(retryOpsLog).toEqual([[
      { op: 'set', path: ['arms'], value: [1, 2, 3] },
      { op: 'set', path: ['maxPerTurn'], value: 3 },
      { op: 'set', path: ['maxPerSession'], value: 6 },
      { op: 'set', path: ['rescueFinalArmEffort'], value: '' },
    ]])

    // Reflect persisted Host snapshots with user overrides so Reset becomes enabled.
    act(() => {
      mounted.armorStore.set(formSnapshot<ArmorSettingsValue>({
        kernel: 'fork',
        injectPosition: 'tail',
        boost: true,
        capabilityProtocol: false,
        excludeSessionLog: false,
        postPrompt: 'custom footer',
      }, { user: { kernel: 'fork', postPrompt: 'custom footer' } }))
      mounted.retryStore.set(formSnapshot<RefusalRetrySettingsValue>({
        arms: [1, 2, 3],
        maxPerTurn: 3,
        maxPerSession: 6,
        rescueFinalArmEffort: '',
      }, { user: { arms: [1, 2, 3] } }))
      mounted.sync()
    })

    expect(resetButton.hasAttribute('disabled')).toBe(false)
    fireEvent.click(resetButton)
    await waitFor(() => { expect(within(dialog).getByRole('status').textContent).toBe(zh['armor.resetDone']) })
    expect(armorOpsLog.at(-1)).toEqual([
      { op: 'unset', path: ['kernel'] },
      { op: 'unset', path: ['postPrompt'] },
    ])
    expect(retryOpsLog.at(-1)).toEqual([
      { op: 'unset', path: ['arms'] },
    ])
  })

  it('handles save/reset failures, single-form updates, and partial read-only forms', async () => {
    let resolvePending!: (ok: boolean) => void
    const mutateArmor = vi.fn<RouteNoticeSettingInjected['mutateArmor']>()
      .mockImplementationOnce(() => new Promise<boolean>((resolve) => { resolvePending = resolve }))
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('reset boom'))
    const mutateRetry = vi.fn<RouteNoticeSettingInjected['mutateRetry']>().mockResolvedValue(true)

    mountSetting({
      armor: formSnapshot(defaultArmorValue(), { user: { boost: true } }),
      retry: formSnapshot(defaultRetryValue(), { writable: false, user: { arms: [1] } }),
      mutateArmor,
      mutateRetry,
    })

    fireEvent.click(screen.getByRole('button', { name: zh['route.panel'] }))
    const dialog = screen.getByRole('dialog', { name: zh['route.panel'] })

    // Retry controls are disabled while armor controls remain editable.
    expect(within(dialog).getByRole('switch', { name: zh['armor.retryEnabled.label'] }).hasAttribute('disabled')).toBe(true)
    fireEvent.click(within(dialog).getByRole('switch', { name: zh['armor.boost.label'] }))

    const saveButton = within(dialog).getByRole('button', { name: zh['armor.save'] })
    fireEvent.click(saveButton)
    expect(within(dialog).getByRole('button', { name: zh['armor.saving'] }).hasAttribute('disabled')).toBe(true)
    await act(async () => { resolvePending(true) })
    await waitFor(() => { expect(within(dialog).getByRole('status').textContent).toBe(zh['armor.saved']) })
    expect(mutateRetry).not.toHaveBeenCalled()

    // Trigger false response then rejected response on save.
    fireEvent.click(within(dialog).getByRole('switch', { name: zh['armor.protocol.label'] }))
    fireEvent.click(saveButton)
    await waitFor(() => { expect(within(dialog).getByRole('alert').textContent).toBe(zh['armor.saveFailed']) })

    fireEvent.click(saveButton)
    await waitFor(() => { expect(within(dialog).getByRole('alert').textContent).toBe(zh['armor.saveFailed']) })

    // Trigger false response then rejected response on reset (only writable armor ops sent).
    const resetButton = within(dialog).getByRole('button', { name: zh['armor.reset'] })
    fireEvent.click(resetButton)
    await waitFor(() => { expect(within(dialog).getByRole('alert').textContent).toBe(zh['armor.saveFailed']) })
    fireEvent.click(resetButton)
    await waitFor(() => { expect(within(dialog).getByRole('alert').textContent).toBe(zh['armor.saveFailed']) })
    expect(mutateRetry).not.toHaveBeenCalled()
  })

  it('saves and resets retry-only overrides without invoking mutateArmor', async () => {
    const mutateArmor = vi.fn<RouteNoticeSettingInjected['mutateArmor']>().mockResolvedValue(true)
    const mutateRetry = vi.fn<RouteNoticeSettingInjected['mutateRetry']>().mockResolvedValue(true)
    mountSetting({
      armor: formSnapshot(defaultArmorValue(), { user: {} }),
      retry: formSnapshot(defaultRetryValue(), { user: { maxPerTurn: 3 } }),
      mutateArmor,
      mutateRetry,
    })

    fireEvent.click(screen.getByRole('button', { name: zh['route.panel'] }))
    const dialog = screen.getByRole('dialog', { name: zh['route.panel'] })
    fireEvent.change(within(dialog).getByLabelText(zh['armor.maxPerTurn.label']), { target: { value: '2' } })
    fireEvent.click(within(dialog).getByRole('button', { name: zh['armor.save'] }))
    await waitFor(() => { expect(within(dialog).getByRole('status').textContent).toBe(zh['armor.saved']) })
    expect(mutateArmor).not.toHaveBeenCalled()
    expect(mutateRetry).toHaveBeenCalledWith([{ op: 'set', path: ['maxPerTurn'], value: 2 }])

    fireEvent.click(within(dialog).getByRole('button', { name: zh['armor.reset'] }))
    await waitFor(() => { expect(within(dialog).getByRole('status').textContent).toBe(zh['armor.resetDone']) })
    expect(mutateArmor).not.toHaveBeenCalled()
    expect(mutateRetry).toHaveBeenLastCalledWith([{ op: 'unset', path: ['maxPerTurn'] }])
  })

  it('disables controls when language is none, flags disabled postPromptOrder, surfaces rescueEffort override, and reports partial dual-form saves', async () => {
    const disabledMount = mountSetting({
      armor: formSnapshot({ ...defaultArmorValue(), language: 'none', postPromptOrder: 0 }),
      retry: formSnapshot({ ...defaultRetryValue(), rescueEffort: 'low' }),
    })
    fireEvent.click(screen.getByRole('button', { name: zh['route.panel'] }))
    const disabledDialog = screen.getByRole('dialog', { name: zh['route.panel'] })
    expect(within(disabledDialog).getByText(zh['armor.notice.disabledByLanguage'])).toBeTruthy()
    expect(within(disabledDialog).getByText(zh['armor.notice.postPromptDisabled'])).toBeTruthy()
    expect(within(disabledDialog).getByText(t('armor.notice.globalEffortOverride', { effort: 'low' }))).toBeTruthy()
    expect(within(disabledDialog).getByLabelText(zh['armor.postPrompt.label']).hasAttribute('disabled')).toBe(true)
    expect(within(disabledDialog).getByRole('switch', { name: zh['armor.boost.label'] }).hasAttribute('disabled')).toBe(true)
    expect(within(disabledDialog).getByRole('button', { name: zh['armor.save'] }).hasAttribute('disabled')).toBe(true)
    disabledMount.renderResult.unmount()

    // Partial failure across armor + retry reports partial save on both save and reset.
    const mutateArmor = vi.fn<RouteNoticeSettingInjected['mutateArmor']>().mockResolvedValue(true)
    const mutateRetry = vi.fn<RouteNoticeSettingInjected['mutateRetry']>().mockResolvedValue(false)
    mountSetting({
      armor: formSnapshot(defaultArmorValue(), { user: { boost: true } }),
      retry: formSnapshot(defaultRetryValue(), { user: { maxPerTurn: 2 } }),
      mutateArmor,
      mutateRetry,
    })
    fireEvent.click(screen.getByRole('button', { name: zh['route.panel'] }))
    const dialog = screen.getByRole('dialog', { name: zh['route.panel'] })
    fireEvent.click(within(dialog).getByRole('switch', { name: zh['armor.boost.label'] }))
    fireEvent.change(within(dialog).getByLabelText(zh['armor.maxPerTurn.label']), { target: { value: '3' } })
    fireEvent.click(within(dialog).getByRole('button', { name: zh['armor.save'] }))
    await waitFor(() => { expect(within(dialog).getByRole('alert').textContent).toBe(zh['armor.savePartial']) })

    fireEvent.click(within(dialog).getByRole('button', { name: zh['armor.reset'] }))
    await waitFor(() => { expect(within(dialog).getByRole('alert').textContent).toBe(zh['armor.savePartial']) })
  })
})

describe('model locale completeness', () => {
  it('defines every key in all eight shipped locales', () => {
    const keys = Object.keys(zh)
    for (const locale of [zh, en, ja, es, fr, de, ru, pt]) {
      expect(Object.keys(locale).sort()).toEqual([...keys].sort())
      for (const key of keys) {
        expect((locale as Record<string, string>)[key]!.trim().length).toBeGreaterThan(0)
      }
    }
  })
})

describe('ui-model-selection configForms wiring', () => {
  it('binds notice, armor, and refusal-retry config forms to the settings.general.item slot', async () => {
    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())
    const generalStore = createSnapshotStore(formSnapshot({ modelRouteNotices: true }))
    const armorStore = createSnapshotStore(formSnapshot(defaultArmorValue()))
    const retryStore = createSnapshotStore(formSnapshot(defaultRetryValue()))
    const generalSet = vi.fn(async () => true)
    const armorMutate = vi.fn(async () => true)
    const retryMutate = vi.fn(async () => true)

    const seats = new Map<string, () => RouteNoticeSettingInjected>()
    ctx.provide('commandUi', { register: () => () => {} })
    ctx.provide('locale', new LocaleRuntime(ctx))
    ctx.provide('sessions', { scope: () => undefined, binding: () => undefined, subagentAddress: () => undefined })
    ctx.provide('slots', {
      inject(_name: string, callback: () => () => void) { return callback() },
      register(options: { name: string; inject?: () => RouteNoticeSettingInjected }) {
        if (options.inject !== undefined) seats.set(options.name, options.inject)
        return () => { seats.delete(options.name) }
      },
    })
    ctx.provide('remote', { on: () => () => {} })
    ctx.reflect.provide('remote.session', {})
    ctx.reflect.provide('remote.models', {})
    ctx.reflect.provide('remote.subagents', {})
    ctx.provide('uiResponsive', {})
    ctx.provide('configForms', {
      get: (ns: string) => {
        if (ns === 'ui-settings-general') return Object.assign(generalStore, { set: generalSet })
        if (ns === ARMOR_SETTINGS_NS) return Object.assign(armorStore, { mutate: armorMutate })
        if (ns === REFUSAL_RETRY_SETTINGS_NS) return Object.assign(retryStore, { mutate: retryMutate })
        throw new Error(`unexpected settings namespace: ${ns}`)
      },
    })

    const fiber = ctx.plugin({ inject: [...modelInject], apply: applyModelSelection })
    await fiber.await()
    const injectFn = await vi.waitFor(() => {
      const fn = seats.get('settings.general.item')
      expect(fn).toBeDefined()
      return fn!
    })
    const injected = injectFn()
    expect(await injected.save(false)).toBe(true)
    expect(generalSet).toHaveBeenCalledWith('modelRouteNotices', false)
    const ops: SettingsPathOpView[] = [{ op: 'set', path: ['boost'], value: true }]
    expect(await injected.mutateArmor(ops)).toBe(true)
    expect(armorMutate).toHaveBeenCalledWith(ops)
    const retryOps: SettingsPathOpView[] = [{ op: 'set', path: ['maxPerTurn'], value: 2 }]
    expect(await injected.mutateRetry(retryOps)).toBe(true)
    expect(retryMutate).toHaveBeenCalledWith(retryOps)
  })
})
