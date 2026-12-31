// @vitest-environment jsdom
import { responsiveHooks, contextMenuHook } from '@deepseek-ai/dsh-client-test-runtime'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { allowAllAccess, bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import { Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { AgentPresetSection, type AgentPresetSectionProps, type CurrentModeState } from '../src/client/AgentPresetSection.tsx'
import { ModeSwitchController } from '../src/client/mode-policy-controller.ts'
import type { AgentPresetSectionState } from '../src/client/section-store.ts'
import type { NewConversationDefaultState } from '../src/client/new-conversation-default-controller.ts'
import { LONG_PRESS_MS } from '../src/client/use-mode-card-order.ts'
import { en } from '../src/client/locales.ts'
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers() })
const translations: ReadonlyMap<string, string> = new Map(Object.entries(en))
function unusedHook(): never {
  throw new Error('This section does not read global slot sources')
}
function view(partial: Partial<AgentPresetSectionState> = {}, startCreatorDraft?: () => void, outerClose?: () => void, enabled = true,
  configurable: readonly string[] = [], current: Partial<CurrentModeState> = {},
  modeOrder: readonly string[] = [], orderWritable = true) {
  const modeOrderSettings = createSnapshotStore<ConfigFormSnapshot<{ modeOrder?: string[] }>>({
    status: 'ready', value: { modeOrder: [...modeOrder] }, base: undefined, user: undefined, revision: 1, writable: orderWritable,
  })
  const developerTools = createSnapshotStore(enabled)
  const configurableModes = createSnapshotStore<readonly string[]>(configurable)
  const currentMode = createSnapshotStore<CurrentModeState>({ blank: true, busy: false, ...current })
  const mode = new ModeSwitchController({
    read: async () => ({ allowExistingSessionSwitch: false }),
    begin: async () => { throw new Error('not used') }, confirm: async () => { throw new Error('not used') },
    disable: async () => ({ allowExistingSessionSwitch: false }),
  }, async () => {}, makeTranslate(en))
  const store = createSnapshotStore<AgentPresetSectionState>({ status: 'ready', error: null,
    saving: false, rows: [{ id: 'standard', isDefault: true }, { id: 'mine', name: 'Mine', isDefault: false }],
    view: null, ...partial })
  const actions = { load: vi.fn(async () => {}), view: vi.fn(async () => {}), closeView: vi.fn(), makeDefault: vi.fn(async () => {}),
    close: vi.fn(), selectCurrent: vi.fn(async () => {}), savePolicy: vi.fn(async () => {}), loadPolicy: vi.fn(async () => {}),
    confirmPolicy: vi.fn(async () => {}), cancelPolicy: vi.fn(), dismissModeToast: vi.fn(), dismissNotice: vi.fn(),
    loadNewConversationDefault: vi.fn(async () => {}), saveNewConversationDefault: vi.fn(async () => {}),
    saveModeOrder: vi.fn(async (order: readonly string[]) => {
      const current = modeOrderSettings.getSnapshot()
      modeOrderSettings.set({ ...current, value: { modeOrder: [...order] }, revision: (current.revision ?? 0) + 1 })
      return true
    }) }
  const configured: (string | undefined)[] = []
  const props: AgentPresetSectionProps = { ...actions,
    ...(startCreatorDraft === undefined ? {} : { startCreatorDraft }),
    usePanelInfo: unusedHook, useSessions: unusedHook, useSessionStatus: unusedHook, useSessionRetainInfo: unusedHook,
    useWorkspaces: unusedHook, useResource: unusedHook,
    // The section's own child slot is empty in this fixture: these specs record
    // which mode the page asked to configure.
    renderSlot: ((_name: 'settings.mode.materials', owner: { modeId: string | undefined }) => {
      configured.push(owner.modeId)
      return null
    }) as AgentPresetSectionProps['renderSlot'],
    ...responsiveHooks(),
    ...allowAllAccess,
    useDocumentPortal: unusedHook, useDocumentViewport: unusedHook, useTheme: unusedHook,
    useMediaQuery: unusedHook, useMobile: unusedHook,
    useContextMenu: contextMenuHook(),
    useAgentPresetSection: bindSnapshotSelector(store),
    useCurrentMode: bindSnapshotSelector(currentMode), useModePolicy: bindSnapshotSelector(mode.policy),
    useModeSwitchState: bindSnapshotSelector(mode.state),
    useDeveloperTools: bindSnapshotSelector(developerTools),
    useConfigurableModes: bindSnapshotSelector(configurableModes),
    useModeOrderSettings: bindSnapshotSelector(modeOrderSettings),
    useNewConversationDefault: bindSnapshotSelector(createSnapshotStore<NewConversationDefaultState>({
      status: 'ready', mode: 'always-default', writable: true, saving: false, failed: false,
    })),
    t: (key: string, params?: Record<string, unknown>) => {
      const text = translations.get(key) ?? key
      return params === undefined ? text : text.replace(/\{(\w+)\}/g, (match, name: string) => {
        const value = params[name]
        return typeof value === 'string' || typeof value === 'number' ? String(value) : match
      })
    } }
  render(outerClose === undefined ? <AgentPresetSection {...props} />
    : <Modal open onClose={outerClose} title="Settings" closeLabel="Close"><AgentPresetSection {...props} /></Modal>)
  return { ...actions, store, developerTools, currentMode, configurableModes, mode, configured, modeOrderSettings }
}
function rowFor(id: string): HTMLElement {
  const row = document.querySelector<HTMLElement>(`[data-agent-preset-id="${id}"]`)
  if (row === null) throw new Error(`no card for ${id}`)
  return row
}
it.each([false, true])('offers current-mode choices with Coding Tools %s', (enabled) => {
  const actions = view({ rows: [
    { id: 'standard', isDefault: false }, { id: 'ptc', isDefault: false },
    { id: 'minimal', isDefault: true }, { id: 'cordis', isDefault: false },
    { id: 'mine', name: 'Mine', isDefault: false },
  ] }, vi.fn(), undefined, enabled)
  expect(screen.queryByRole('button', { name: `${en.selectCurrent}: ${en.presetPtcName}` }) !== null).toBe(enabled)
  expect(screen.queryByRole('button', { name: `${en.selected}: ${en.presetMinimalName}` }) !== null).toBe(enabled)
  for (const [id, name] of [['standard', en.presetStandardName], ['cordis', en.presetCordisName], ['mine', 'Mine']]) {
    const button = screen.getByRole<HTMLButtonElement>('button', { name: `${en.selectCurrent}: ${name}` })
    expect(button.disabled).toBe(false)
    fireEvent.click(button)
    expect(actions.selectCurrent).toHaveBeenLastCalledWith(id)
  }
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en.creatorDraft }).disabled).toBe(false)
})
it('updates visible settings choices without writing defaults from the renderer', () => {
  const actions = view({ rows: [
    { id: 'standard', isDefault: false }, { id: 'ptc', isDefault: false },
    { id: 'minimal', isDefault: true }, { id: 'cordis', isDefault: false },
  ] })
  const rows = actions.store.getSnapshot().rows
  act(() => { actions.developerTools.set(false) })
  expect(document.querySelector('[data-agent-preset-id="ptc"]')).toBeNull()
  expect(document.querySelector('[data-agent-preset-id="minimal"]')).toBeNull()
  expect(rowFor('standard')).toBeTruthy()
  expect(rowFor('cordis')).toBeTruthy()
  expect(actions.makeDefault).not.toHaveBeenCalled()
  expect(actions.store.getSnapshot().rows).toBe(rows)
  act(() => { actions.developerTools.set(true) })
  expect(screen.getByRole('button', { name: `${en.selected}: ${en.presetMinimalName}` })).toBeTruthy()
  expect(rowFor('ptc')).toBeTruthy()
})
it.each(['ptc', 'minimal'])('keeps a named custom %s override selectable with Coding Tools off', (id) => {
  const actions = view({ rows: [{ id, name: 'My mode', isDefault: false }] }, undefined, undefined, false)
  fireEvent.click(screen.getByRole('button', { name: `${en.selectCurrent}: My mode` }))
  expect(actions.selectCurrent).toHaveBeenCalledWith(id)
})
it('selects the current mode without exposing a default editor', async () => {
  const actions = view()
  // The sensitive-action preference moved to the General section; the Modes
  // page keeps only the existing-conversation permission.
  expect(screen.getAllByRole('switch')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: `${en.selectCurrent}: Mine` }))
  expect(actions.selectCurrent).toHaveBeenCalledWith('mine')
  expect(actions.makeDefault).not.toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: new RegExp(en.setDefault) })).toBeNull()
  await waitFor(() =>{  expect(actions.load).toHaveBeenCalledOnce() })
  expect(screen.queryByRole('button', { name: /^Edit plugins/ })).toBeNull()
})
it('replaces the default preset group tag with its new-task default status', () => {
  view()
  const standard = rowFor('standard')
  expect(within(standard).queryByText(en.builtInGroup)).toBeNull()
  expect(within(standard).getByText(en.inUse)).toBeTruthy()
  expect(within(standard).getByRole<HTMLButtonElement>('button', { name: `${en.selected}: ${en.presetStandardName}` }).disabled).toBe(true)
  expect(within(rowFor('mine')).getByText(en.customGroup)).toBeTruthy()
})
it('omits an empty group instead of leaving a heading behind', () => {
  view({ rows: [{ id: 'standard', isDefault: true }] })
  expect(screen.getByText(en.presetStandardName)).toBeTruthy()
  expect(screen.queryByRole('heading', { name: en.customGroup })).toBeNull()
})
it('keeps the custom group and its Creator entry while the roster has none', () => {
  view({ rows: [{ id: 'cordis', isDefault: true }] }, vi.fn())
  const group = screen.getByRole('heading', { name: en.customGroup }).closest('section')
  expect(group).not.toBeNull()
  expect(within(group!).queryByRole('list')).toBeNull()
  expect(within(group!).getByRole('button', { name: en.creatorDraft })).toBeTruthy()
})
it('launches a Creator-mode task from the entry and closes the settings dialog', () => {
  const launch = vi.fn()
  const actions = view({ rows: [{ id: 'cordis', isDefault: true }] }, launch)
  fireEvent.click(screen.getByRole('button', { name: en.creatorDraft }))
  expect(launch).toHaveBeenCalledOnce()
  expect(actions.close).toHaveBeenCalledOnce()
})
it('offers no Creator entry without the conversation flow or the cordis preset', () => {
  view({ rows: [{ id: 'cordis', isDefault: true }] })
  expect(screen.queryByRole('button', { name: en.creatorDraft })).toBeNull()
  cleanup()
  view({}, vi.fn())
  expect(screen.queryByRole('button', { name: en.creatorDraft })).toBeNull()
})
it('disables the Creator entry while a default is being saved', () => {
  const launch = vi.fn()
  view({ saving: true, rows: [{ id: 'cordis', isDefault: true }] }, launch)
  const button = screen.getByRole<HTMLButtonElement>('button', { name: en.creatorDraft })
  expect(button.disabled).toBe(true)
  fireEvent.click(button)
  expect(launch).not.toHaveBeenCalled()
})
it('reads a declared composition read-only from every card, broken ones included', () => {
  const actions = view({ rows: [{ id: 'standard', isDefault: true }, { id: 'broken', isDefault: false, broken: 'Missing plugin' }] })
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(within(rowFor('standard')).getByRole('button', { name: `${en.view}: ${en.presetStandardName}` }))
  expect(actions.view).toHaveBeenCalledWith('standard')
  fireEvent.click(within(rowFor('broken')).getByRole('button', { name: `${en.view}: broken` }))
  expect(actions.view).toHaveBeenLastCalledWith('broken')
  expect(actions.makeDefault).not.toHaveBeenCalled()
})
it('shows the open composition under the preset display name, without copy, and closes it from the footer', () => {
  const actions = view({ view: { id: 'standard', title: 'standard', content: '- id: tool-fs\n  name: fs\n' } })
  const dialog = screen.getByRole('dialog', { name: `${en.view} · ${en.presetStandardName}` })
  expect(dialog.querySelector('pre')?.textContent).toBe('- id: tool-fs\n  name: fs\n')
  expect(within(dialog).queryByRole('textbox')).toBeNull()
  expect(dialog.querySelectorAll('p')).toHaveLength(0)
  fireEvent.click(within(dialog).getAllByRole('button', { name: en.close }).at(-1)!)
  expect(actions.closeView).toHaveBeenCalledOnce()
  cleanup()
  view({ view: { id: 'gone', title: 'Gone', content: '[]\n' } })
  expect(screen.getByRole('dialog', { name: `${en.view} · Gone` })).toBeTruthy()
})
it('keeps Escape inside the composition viewer when Settings is also open', () => {
  const closeSettings = vi.fn()
  const actions = view({}, undefined, closeSettings)
  const trigger = within(rowFor('standard')).getByRole('button', { name: `${en.view}: ${en.presetStandardName}` })
  trigger.focus()
  fireEvent.click(trigger)
  act(() => { actions.store.set({ ...actions.store.getSnapshot(), view: { id: 'standard', title: 'standard', content: '[]\n' } }) })
  const dialog = screen.getByRole('dialog', { name: `${en.view} · ${en.presetStandardName}` })
  const [header, footer] = within(dialog).getAllByRole('button', { name: en.close })
  expect(document.activeElement).toBe(footer)
  fireEvent.keyDown(footer!, { key: 'Tab' })
  expect(document.activeElement).toBe(header)
  fireEvent.keyDown(header!, { key: 'Tab', shiftKey: true })
  expect(document.activeElement).toBe(footer)
  fireEvent.keyDown(footer!, { key: 'Escape' })
  expect(actions.closeView).toHaveBeenCalledOnce()
  expect(closeSettings).not.toHaveBeenCalled()
  expect(actions.close).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(trigger)
})
it('clears an open viewer when the settings section unmounts', () => {
  const actions = view({ view: { id: 'standard', title: 'standard', content: '[]\n' } })
  cleanup()
  expect(actions.closeView).toHaveBeenCalledOnce()
})
it('shows roster errors without hiding the roster', () => {
  const actions = view({ error: 'Roster stale', rows: [
    { id: 'broken', isDefault: false, broken: 'Missing plugin' },
    { id: 'mine', name: 'Mine', isDefault: false },
  ] })
  expect(screen.getAllByRole('alert').map(node => node.textContent)).toEqual(['Roster stale', 'Missing plugin'])
  fireEvent.click(screen.getByRole('button', { name: `${en.selectCurrent}: Mine` }))
  expect(actions.selectCurrent).toHaveBeenCalledWith('mine')
})
it('keeps a broken card focusable for diagnostics and refuses to select it', () => {
  const actions = view({ rows: [{ id: 'broken', isDefault: false, broken: 'Missing plugin' }] })
  const card = screen.getByRole<HTMLButtonElement>('button', { name: 'Failed to load: broken' })
  expect(card.disabled).toBe(false)
  expect(card.getAttribute('aria-disabled')).toBe('true')
  fireEvent.click(card)
  expect(actions.makeDefault).not.toHaveBeenCalled()
})
it.each([
  ['standard', en.presetStandardName, 'How it works', 'Fix a bug'],
  ['security', en.presetSecurityName, 'What this mode adds', 'Review an application'],
  ['reverse', en.presetReverseName, 'Analysis workflow', 'Analyze a program'],
  ['writing', en.presetWritingName, 'Writing workflow', 'Continue a scene'],
  ['ptc', en.presetPtcName, 'How tools are called', 'Check a set of configuration files'],
  ['minimal', en.presetMinimalName, 'What is included', 'Compare performance on a small bug fix'],
  ['cordis', en.presetCordisName, 'What you can create', 'Add a UI'],
])('opens both help sections for %s without changing the default', (id, name, heading, exampleTitle) => {
  const actions = view({ rows: [{ id, isDefault: false }] })
  const trigger = within(rowFor(id)).getByRole('button', { name: `${en.modeExplanation}: ${name}` })
  trigger.focus()
  fireEvent.click(trigger)
  const dialog = screen.getByRole('dialog', { name })
  expect(within(dialog).queryByRole('tab', { name: en.guideReview }) !== null).toBe(id === 'security')
  expect(within(dialog).queryByRole('tab', { name: en.guideLibrary }) !== null).toBe(id === 'security')
  expect(within(dialog).getByRole('heading', { name: heading })).toBeTruthy()
  const usage = within(dialog).getByRole('tab', { name: en.howToUse })
  fireEvent.click(usage)
  expect(usage.getAttribute('aria-selected')).toBe('true')
  expect(within(dialog).getByRole('heading', { name: exampleTitle })).toBeTruthy()
  expect(within(dialog).getAllByText(en.guideExampleTask).length).toBeGreaterThan(0)
  fireEvent.click(within(dialog).getByRole('tab', { name: en.modeExplanation }))
  expect(within(dialog).getByRole('heading', { name: heading })).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: en.close }))
  expect(document.activeElement).toBe(trigger)
  expect(actions.makeDefault).not.toHaveBeenCalled()
})
it('searches the local Security library in both languages and exposes its attribution', () => {
  const actions = view({ rows: [{ id: 'security', isDefault: false }] })
  const trigger = within(rowFor('security')).getByRole('button', { name: `${en.modeExplanation}: ${en.presetSecurityName}` })
  trigger.focus()
  fireEvent.click(trigger)
  const dialog = within(screen.getByRole('dialog', { name: en.presetSecurityName }))
  fireEvent.click(dialog.getByRole('tab', { name: en.guideLibrary }))
  const library = within(dialog.getByRole('tabpanel', { name: en.guideLibrary }))
  const search = library.getByRole('searchbox', { name: en.librarySearch })
  expect(library.getByRole('status').textContent).toBe('24 of 24 topics')
  fireEvent.change(search, { target: { value: 'ＩＤＯＲ 租户' } })
  expect(library.getByRole('status').textContent).toBe('1 of 24 topics')
  fireEvent.click(library.getByText('Insecure Direct Object References'))
  expect(library.getByText(/Check the caller, tenant and operation/u)).toBeTruthy()
  expect(library.getByText(/two test tenants/u)).toBeTruthy()
  fireEvent.change(search, { target: { value: 'no-such-reference-1234' } })
  expect(library.getByText(en.libraryEmpty)).toBeTruthy()
  fireEvent.change(search, { target: { value: '' } })
  fireEvent.click(library.getByText(en.librarySource))
  expect(library.getByText(/Copyright \(c\) 2019 Swissky/u)).toBeTruthy()
  expect(library.getByText(/22a2a5f0a301/u)).toBeTruthy()
  fireEvent.keyDown(search, { key: 'Escape' })
  expect(document.activeElement).toBe(trigger)
  expect(actions.makeDefault).not.toHaveBeenCalled()
})
it('keeps defensive checks local to the shipped Security guide and returns focus on dismissal', () => {
  const actions = view({ rows: [{ id: 'security', isDefault: false }] })
  const trigger = within(rowFor('security')).getByRole('button', { name: `${en.modeExplanation}: ${en.presetSecurityName}` })
  trigger.focus()
  fireEvent.click(trigger)
  const dialog = within(screen.getByRole('dialog', { name: en.presetSecurityName }))
  fireEvent.keyDown(dialog.getByRole('tab', { name: en.modeExplanation }), { key: 'End' })
  const panel = dialog.getByRole('tabpanel', { name: en.guideReview })
  expect(panel.id).toBe(dialog.getByRole('tab', { name: en.guideReview }).getAttribute('aria-controls'))
  expect(within(panel).getAllByRole('heading')).toHaveLength(3)
  expect(within(panel).getByText(/request ID/u)).toBeTruthy()
  fireEvent.keyDown(panel, { key: 'Escape' })
  expect(document.activeElement).toBe(trigger)
  expect(actions.makeDefault).not.toHaveBeenCalled()
})
it('opens one reader for both help pages', () => {
  const actions = view({ rows: [{ id: 'standard', isDefault: false }] })
  const trigger = within(rowFor('standard')).getByRole('button', { name: `${en.modeExplanation}: ${en.presetStandardName}` })
  fireEvent.click(trigger)
  const dialog = screen.getByRole('dialog', { name: en.presetStandardName })
  expect(within(dialog).getByRole('tab', { name: en.modeExplanation }).getAttribute('aria-selected')).toBe('true')
  expect(within(dialog).getByRole('tab', { name: en.howToUse }).getAttribute('aria-selected')).toBe('false')
  expect(actions.makeDefault).not.toHaveBeenCalled()
})
it('keeps keyboard focus in help and dismisses only the reader on Escape', () => {
  const closeSettings = vi.fn()
  const actions = view({}, undefined, closeSettings)
  const trigger = within(rowFor('standard')).getByRole('button', { name: `${en.modeExplanation}: ${en.presetStandardName}` })
  trigger.focus()
  fireEvent.click(trigger)
  const dialog = screen.getByRole('dialog', { name: en.presetStandardName })
  const details = within(dialog).getByRole('tab', { name: en.modeExplanation })
  const panel = within(dialog).getByRole('tabpanel', { name: en.modeExplanation })
  const close = within(dialog).getByRole('button', { name: en.close })
  expect(document.activeElement).toBe(details)
  expect(fireEvent.keyDown(details, { key: 'Tab' })).toBe(true)
  panel.focus()
  fireEvent.keyDown(panel, { key: 'Tab' })
  expect(document.activeElement).toBe(close)
  fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
  expect(document.activeElement).toBe(panel)
  fireEvent.keyDown(panel, { key: 'Escape' })
  expect(screen.queryByRole('dialog', { name: en.presetStandardName })).toBeNull()
  expect(screen.getByRole('dialog', { name: 'Settings' })).toBeTruthy()
  expect(document.activeElement).toBe(trigger)
  expect(closeSettings).not.toHaveBeenCalled()
  expect(actions.close).not.toHaveBeenCalled()
})
it('connects keyboard selection to the visible guide panel', () => {
  view()
  fireEvent.click(within(rowFor('standard')).getByRole('button', { name: `${en.modeExplanation}: ${en.presetStandardName}` }))
  const dialog = screen.getByRole('dialog')
  const details = within(dialog).getByRole('tab', { name: en.modeExplanation })
  const usage = within(dialog).getByRole('tab', { name: en.howToUse })
  expect(details.tabIndex).toBe(0)
  expect(usage.tabIndex).toBe(-1)
  fireEvent.keyDown(details, { key: 'ArrowRight' })
  const panel = within(dialog).getByRole('tabpanel', { name: en.howToUse })
  expect(panel.id).toBe(usage.getAttribute('aria-controls'))
  expect(document.activeElement).toBe(usage)
  expect(usage.getAttribute('aria-selected')).toBe('true')
  expect(details.tabIndex).toBe(-1)
  expect(usage.tabIndex).toBe(0)
  expect(within(dialog).queryByRole('tabpanel', { name: en.modeExplanation })).toBeNull()
})
it('does not attach built-in claims to named or unknown presets', () => {
  view({ rows: [{ id: 'ptc', name: 'My PTC', isDefault: false }, { id: 'third-party', isDefault: false }] })
  expect(screen.queryByRole('button', { name: new RegExp(en.modeExplanation) })).toBeNull()
  expect(screen.queryByRole('button', { name: new RegExp(en.howToUse) })).toBeNull()
})
it('leaves help usable while a default is being saved', () => {
  const actions = view({ saving: true })
  fireEvent.click(within(rowFor('standard')).getByRole('button', { name: `${en.modeExplanation}: ${en.presetStandardName}` }))
  expect(screen.getByRole('dialog', { name: en.presetStandardName })).toBeTruthy()
  expect(actions.makeDefault).not.toHaveBeenCalled()
})
it('closes help even when the browser reports no previously focused element', () => {
  const descriptor: TypedPropertyDescriptor<Element | null> = Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement')!
  const readActiveElement = descriptor.get!.bind(document)
  // Only the initial unfocused body is absent; modal controls must observe subsequent focus.
  const activeElement = vi.spyOn(document, 'activeElement', 'get').mockImplementation(() => {
    const focused = readActiveElement()
    return focused === document.body ? null : focused
  })
  try {
    view()
    fireEvent.click(within(rowFor('standard')).getByRole('button', { name: `${en.modeExplanation}: ${en.presetStandardName}` }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: en.close }))
    expect(screen.queryByRole('dialog')).toBeNull()
  } finally {
    activeElement.mockRestore()
  }
})
it.each([false, true])('only offers a description tooltip when the card clips it: %s', (overflow) => {
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(overflow ? 400 : 80)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(80)
  const disconnect = vi.spyOn(ResizeObserver.prototype, 'disconnect')
  vi.useFakeTimers()
  view({ rows: [{ id: 'mine', isDefault: false, description: 'Preset description' }] })
  fireEvent.pointerEnter(screen.getByText('Preset description'))
  act(() => { vi.advanceTimersByTime(400) })
  expect(screen.queryByRole('tooltip')?.textContent ?? null).toBe(overflow ? 'Preset description' : null)
  cleanup()
  expect(disconnect).toHaveBeenCalledTimes(overflow ? 2 : 1)
})
it('renders descriptions and allows selection without resize observation', () => {
  vi.stubGlobal('ResizeObserver', undefined)
  const actions = view({ rows: [{ id: 'mine', name: 'Mine', isDefault: false, description: 'Preset description' }] })
  expect(screen.getByText('Preset description')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: `${en.selectCurrent}: Mine` }))
  expect(actions.selectCurrent).toHaveBeenCalledWith('mine')
})

const CONFIGURABLE = [
  ['standard', false], ['security', false], ['reverse', false],
] as const

function configurableRows() {
  return CONFIGURABLE.map(([id, isDefault]) => ({ id, isDefault }))
}

it('configures a mode through its selector without making it the current mode', () => {
  const actions = view({ rows: configurableRows() }, undefined, undefined, true, ['security', 'reverse'])
  // Default mode has no configuration; the page opens on the first mode that does.
  expect(actions.configured.at(-1)).toBe('security')
  const tabs = screen.getByRole('tablist', { name: en.modeConfigTabs })
  fireEvent.click(within(tabs).getByRole('tab', { name: en.presetReverseName }))
  expect(actions.configured.at(-1)).toBe('reverse')
  expect(actions.selectCurrent).not.toHaveBeenCalled()
  expect(within(tabs).getByRole('tab', { name: en.presetReverseName }).getAttribute('aria-selected')).toBe('true')
  expect(screen.getByRole('tabpanel', { name: en.presetReverseName })).toBeTruthy()
})

it('opens a mode configuration from its card without selecting that mode', () => {
  const actions = view({ rows: configurableRows() }, undefined, undefined, true, ['security', 'reverse'])
  // jsdom omits scrollIntoView by default; choosing a config mode must succeed without it.
  fireEvent.click(within(rowFor('reverse')).getByRole('button', { name: en.configure }))
  expect(actions.configured.at(-1)).toBe('reverse')
  expect(actions.selectCurrent).not.toHaveBeenCalled()

  const scrollIntoView = vi.fn()
  const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView')
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, writable: true, value: scrollIntoView })
  try {
    fireEvent.click(within(rowFor('security')).getByRole('button', { name: en.configure }))
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'start', behavior: 'smooth' })

    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    fireEvent.click(within(rowFor('reverse')).getByRole('button', { name: en.configure }))
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'start', behavior: 'instant' })
  } finally {
    vi.unstubAllGlobals()
    if (originalScroll === undefined) delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView
    else Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScroll)
  }
})

it('reveals the selected conversation mode configuration after an explicit switch', () => {
  const actions = view({ rows: configurableRows() }, undefined, undefined, true, ['security', 'reverse'])
  fireEvent.click(within(screen.getByRole('tablist', { name: en.modeConfigTabs })).getByRole('tab', { name: en.presetReverseName }))
  fireEvent.click(screen.getByRole('button', { name: `${en.selectCurrent}: ${en.presetSecurityName}` }))
  expect(actions.selectCurrent).toHaveBeenCalledWith('security')
  expect(actions.configured.at(-1)).toBe('security')
})

it('names the configured mode in place of a tab strip when only one mode has configuration', () => {
  const actions = view({ rows: configurableRows() }, undefined, undefined, true, ['security'])
  expect(screen.queryByRole('tablist')).toBeNull()
  const region = screen.getByRole('region', { name: en.presetSecurityName })
  expect(region).toBeTruthy()
  expect(actions.configured.at(-1)).toBe('security')
})

it('hides the configuration area when no mode publishes any', () => {
  view({ rows: configurableRows() }, undefined, undefined, true, [])
  expect(screen.queryByRole('heading', { name: en.modeConfig })).toBeNull()
  expect(screen.queryByRole('tablist')).toBeNull()
})

it('opens the configuration on the mode the conversation already runs', () => {
  const actions = view({ rows: configurableRows() }, undefined, undefined, true, ['security', 'reverse'], { id: 'reverse', blank: false })
  expect(actions.configured.at(-1)).toBe('reverse')
  expect(screen.getByRole('tab', { name: en.presetReverseName }).getAttribute('aria-selected')).toBe('true')
})

it('explains why an established conversation keeps its mode until switching is allowed', async () => {
  const actions = view({}, undefined, undefined, true, [], { sessionId: 's1', blank: false })
  expect(screen.getByText(en['modeSwitch.locked'])).toBeTruthy()
  // Reading the permission is not enough; only an accepted permission clears it.
  await act(async () => { await actions.mode.load() })
  expect(screen.getByText(en['modeSwitch.locked'])).toBeTruthy()
  act(() => { actions.mode.accept({ allowExistingSessionSwitch: true }) })
  expect(screen.queryByText(en['modeSwitch.locked'])).toBeNull()
})

it('keeps a new conversation free of the lock notice', () => {
  view({}, undefined, undefined, true, [], { blank: true })
  expect(screen.queryByText(en['modeSwitch.locked'])).toBeNull()
})

it('reports a refused switch in place instead of over the dialog', () => {
  const actions = view({ rows: [{ id: 'standard', isDefault: true }, { id: 'reverse', isDefault: false }] },
    undefined, undefined, true, [], { sessionId: 's1', blank: false })
  act(() => { actions.mode.refuse('locked') })
  const notice = screen.getByRole('alert')
  expect(notice.textContent).toBe(en['modeSwitch.blocked'])
  // The refusal names what happened, so it takes the place of the standing lock note.
  expect(screen.queryByText(en['modeSwitch.locked'])).toBeNull()
  // The notice belongs to the page: it leaves with it.
  cleanup()
  expect(actions.dismissNotice).toHaveBeenCalled()
})

it('asks the owner instead of failing silently when an established conversation cannot switch', () => {
  const actions = view({ rows: [{ id: 'standard', isDefault: true }, { id: 'reverse', isDefault: false }] },
    undefined, undefined, true, [], { sessionId: 's1', blank: false })
  const card = screen.getByRole<HTMLButtonElement>('button', { name: `${en.selectCurrent}: ${en.presetReverseName}` })
  // Focusable and clickable, so the refusal reaches the person as a notice.
  expect(card.disabled).toBe(false)
  expect(card.getAttribute('aria-disabled')).toBe('true')
  expect(card.title).toBe(en['modeSwitch.blocked'])
  fireEvent.click(card)
  expect(actions.selectCurrent).toHaveBeenCalledExactlyOnceWith('reverse')
})

it('lets a new conversation select an enabled card without the lock notice', () => {
  const actions = view({ rows: [{ id: 'standard', isDefault: true }, { id: 'reverse', isDefault: false }] },
    undefined, undefined, true, [], { blank: true })
  const card = screen.getByRole<HTMLButtonElement>('button', { name: `${en.selectCurrent}: ${en.presetReverseName}` })
  expect(card.getAttribute('aria-disabled')).toBe('false')
  expect(card.title).toBe(en.selectCurrent)
  fireEvent.click(card)
  expect(actions.selectCurrent).toHaveBeenCalledExactlyOnceWith('reverse')
})

function fourModeRows(): AgentPresetSectionState['rows'] {
  return [
    { id: 'standard', isDefault: true }, { id: 'security', isDefault: false },
    { id: 'reverse', isDefault: false }, { id: 'writing', isDefault: false },
    { id: 'mine', name: 'Mine', isDefault: false },
  ]
}

function renderedIds(): string[] {
  return Array.from(document.querySelectorAll('[data-agent-preset-id]'), el => el.getAttribute('data-agent-preset-id') ?? '')
}

function positionOfBadge(id: string): string | null {
  return rowFor(id).querySelector('[data-mode-position]')?.getAttribute('data-mode-position') ?? null
}

function cardBodyFor(name: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>('button', { name: new RegExp(`^(?:${en.selectCurrent}|${en.selected}): ${name}$`) })
}

function stageCardLayout(): HTMLElement {
  const list = rowFor('standard').parentElement as HTMLElement
  list.getBoundingClientRect = () => ({ left: 0, top: 0, width: 440, height: 360, right: 440, bottom: 360, x: 0, y: 0 } as DOMRect)
  for (const el of Array.from(list.querySelectorAll<HTMLElement>(':scope > [data-agent-preset-id]'))) {
    const slot = () => Array.prototype.indexOf.call((el.parentElement as HTMLElement).children, el)
    el.getBoundingClientRect = () => {
      const index = slot()
      const left = 20 + (index % 2) * 220
      const top = 100 + Math.floor(index / 2) * 160
      return { left, top, right: left + 200, bottom: top + 140, width: 200, height: 140, x: left, y: top } as DOMRect
    }
  }
  return list
}

function slotCenter(index: number): { x: number; y: number } {
  return { x: 20 + (index % 2) * 220 + 100, y: 100 + Math.floor(index / 2) * 160 + 70 }
}

it('numbers the four main cards, omits dedicated drag handles, and only lets the three specialized cards reorder', () => {
  vi.useFakeTimers()
  view({ rows: fourModeRows() }, undefined, undefined, true, ['security', 'reverse', 'writing'])
  expect(renderedIds()).toEqual(['standard', 'security', 'reverse', 'writing', 'mine'])
  expect(positionOfBadge('standard')).toBe('1')
  expect(positionOfBadge('security')).toBe('2')
  expect(positionOfBadge('reverse')).toBe('3')
  expect(positionOfBadge('writing')).toBe('4')
  expect(positionOfBadge('mine')).toBeNull()
  expect(document.querySelector('[data-reorder-handle]')).toBeNull()
  fireEvent.pointerDown(rowFor('standard'), { button: 0, pointerId: 3, clientX: 50, clientY: 50 })
  act(() => { vi.advanceTimersByTime(250) })
  fireEvent.pointerMove(window, { pointerId: 3, clientX: 200, clientY: 200 })
  fireEvent.pointerUp(window, { pointerId: 3, clientX: 200, clientY: 200 })
  expect(renderedIds().slice(0, 4)).toEqual(['standard', 'security', 'reverse', 'writing'])
})

it('reorders cards optimistically by keyboard on the card body and reorders configuration tabs from the saved form value', async () => {
  const actions = view({ rows: fourModeRows() }, undefined, undefined, true, ['security', 'reverse', 'writing'])
  const writingCard = cardBodyFor(en.presetWritingName)
  writingCard.focus()
  fireEvent.keyDown(writingCard, { key: 'ArrowLeft' })
  expect(document.activeElement).toBe(writingCard)
  await waitFor(() => { expect(actions.saveModeOrder).toHaveBeenCalledWith(['security', 'writing', 'reverse']) })
  expect(renderedIds().slice(0, 4)).toEqual(['standard', 'security', 'writing', 'reverse'])
  expect(positionOfBadge('writing')).toBe('3')
  expect(positionOfBadge('reverse')).toBe('4')
  expect(positionOfBadge('standard')).toBe('1')
  const tabLabels = () => Array.from(document.querySelectorAll<HTMLElement>('[class*="configTabs"] [role="tab"]')).map(tab => tab.textContent)
  expect(tabLabels()).toEqual([en.presetSecurityName, en.presetWritingName, en.presetReverseName])

  // The Host reload publishes the saved roster order; optimistic preview settles without snapping back.
  const updated = fourModeRows()
  actions.store.set({
    ...actions.store.getSnapshot(),
    rows: [updated[0]!, updated[1]!, updated[3]!, updated[2]!, updated[4]!],
  })
  await waitFor(() => { expect(renderedIds().slice(0, 4)).toEqual(['standard', 'security', 'writing', 'reverse']) })

  fireEvent.keyDown(cardBodyFor(en.presetWritingName), { key: 'ArrowRight' })
  await waitFor(() => { expect(actions.saveModeOrder).toHaveBeenLastCalledWith(['security', 'reverse', 'writing']) })
  fireEvent.keyDown(cardBodyFor(en.presetSecurityName), { key: 'ArrowUp' })
  // Boundary shift is a no-op write against the already-current order, but does not throw.
  await waitFor(() => { expect(actions.saveModeOrder).toHaveBeenCalledTimes(2) })
  fireEvent.keyDown(writingCard, { key: 'Enter' })
  expect(actions.saveModeOrder).toHaveBeenCalledTimes(2)
})

it('long-presses and drags a card with GPU slot preview, settles, and persists on drop', () => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', undefined)
  const actions = view({ rows: fourModeRows() })
  stageCardLayout()
  const source = rowFor('security')
  const start = slotCenter(1)
  fireEvent.pointerDown(source.querySelector('[data-mode-card-body]')!, {
    button: 0, pointerId: 7, pointerType: 'touch', clientX: start.x, clientY: start.y,
  })
  expect(source.getAttribute('data-pressing')).toBe('true')
  expect(source.hasAttribute('data-dragging')).toBe(false)
  act(() => { vi.advanceTimersByTime(LONG_PRESS_MS + 20) })
  expect(rowFor('security').getAttribute('data-dragging')).toBe('true')
  // Move pointer onto the writing card's slot (slot 3) to place security last.
  const target = slotCenter(3)
  fireEvent.pointerMove(window, { pointerId: 7, clientX: target.x, clientY: target.y })
  expect(positionOfBadge('reverse')).toBe('2')
  expect(positionOfBadge('writing')).toBe('3')
  expect(positionOfBadge('security')).toBe('4')
  fireEvent.pointerUp(window, { pointerId: 7, clientX: target.x, clientY: target.y })
  expect(rowFor('security').getAttribute('data-settling')).toBe('true')
  act(() => { vi.advanceTimersByTime(260) })
  expect(actions.saveModeOrder).toHaveBeenCalledWith(['reverse', 'writing', 'security'])
  expect(renderedIds().slice(0, 4)).toEqual(['standard', 'reverse', 'writing', 'security'])
  expect(positionOfBadge('reverse')).toBe('2')
  expect(positionOfBadge('security')).toBe('4')
})

it('starts mouse dragging immediately on movement without requiring a 420ms hold', () => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', undefined)
  const actions = view({ rows: fourModeRows() })
  stageCardLayout()
  const source = rowFor('security')
  const start = slotCenter(1)
  fireEvent.pointerDown(source.querySelector('[data-mode-card-body]')!, {
    button: 0, pointerId: 11, pointerType: 'mouse', clientX: start.x, clientY: start.y,
  })
  expect(source.hasAttribute('data-pressing')).toBe(false)
  const target = slotCenter(3)
  fireEvent.pointerMove(window, { pointerId: 11, clientX: target.x, clientY: target.y })
  expect(rowFor('security').getAttribute('data-dragging')).toBe('true')
  expect(positionOfBadge('security')).toBe('4')
  fireEvent.pointerUp(window, { pointerId: 11, clientX: target.x, clientY: target.y })
  act(() => { vi.advanceTimersByTime(260) })
  expect(actions.saveModeOrder).toHaveBeenCalledWith(['reverse', 'writing', 'security'])
})

it('grays out Default when hovered during a long-press drag and refuses to drop or save there', () => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', undefined)
  const actions = view({ rows: fourModeRows() })
  stageCardLayout()
  const start = slotCenter(1)
  fireEvent.pointerDown(rowFor('security'), { button: 0, pointerId: 9, clientX: start.x, clientY: start.y })
  act(() => { vi.advanceTimersByTime(LONG_PRESS_MS + 20) })
  const standardCenter = slotCenter(0)
  fireEvent.pointerMove(window, { pointerId: 9, clientX: standardCenter.x, clientY: standardCenter.y })
  expect(rowFor('standard').getAttribute('data-drop-forbidden')).toBe('true')
  expect(within(rowFor('standard')).getByText(en.modePinned)).toBeTruthy()
  fireEvent.pointerUp(window, { pointerId: 9, clientX: standardCenter.x, clientY: standardCenter.y })
  act(() => { vi.advanceTimersByTime(260) })
  expect(actions.saveModeOrder).not.toHaveBeenCalled()
  expect(renderedIds().slice(0, 4)).toEqual(['standard', 'security', 'reverse', 'writing'])
  expect(rowFor('standard').hasAttribute('data-drop-forbidden')).toBe(false)
})

it('reverts a pointer drop on pointer cancel and ignores non-primary or footer-button presses', () => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', undefined)
  const actions = view({ rows: fourModeRows() }, undefined, undefined, true, ['security', 'reverse', 'writing'])
  stageCardLayout()
  // Right button does not start a pending hold.
  fireEvent.pointerDown(rowFor('security'), { button: 2, pointerId: 11, clientX: 120, clientY: 170 })
  act(() => { vi.advanceTimersByTime(220) })
  // Pressing Configure is not a drag origin.
  fireEvent.pointerDown(screen.getAllByRole('button', { name: en.configure })[0]!, { button: 0, pointerId: 12, clientX: 120, clientY: 170 })
  act(() => { vi.advanceTimersByTime(220) })
  expect(renderedIds().slice(0, 4)).toEqual(['standard', 'security', 'reverse', 'writing'])

  const start = slotCenter(1)
  fireEvent.pointerDown(rowFor('security'), { button: 0, pointerId: 13, clientX: start.x, clientY: start.y })
  act(() => { vi.advanceTimersByTime(LONG_PRESS_MS + 20) })
  fireEvent.pointerMove(window, { pointerId: 99, clientX: 390, clientY: 330 })
  expect(rowFor('security').getAttribute('data-dragging')).toBe('true')
  fireEvent.pointerCancel(window, { pointerId: 13, clientX: 390, clientY: 330 })
  act(() => { vi.advanceTimersByTime(260) })
  expect(renderedIds().slice(0, 4)).toEqual(['standard', 'security', 'reverse', 'writing'])
  expect(actions.saveModeOrder).not.toHaveBeenCalled()
})

it('disables pointer and keyboard reordering when the order settings are read-only', () => {
  vi.useFakeTimers()
  const actions = view({ rows: fourModeRows() }, undefined, undefined, true, [], {}, [], false)
  stageCardLayout()
  fireEvent.pointerDown(rowFor('security'), { button: 0, pointerId: 15, clientX: 120, clientY: 170 })
  act(() => { vi.advanceTimersByTime(220) })
  fireEvent.pointerMove(window, { pointerId: 15, clientX: 390, clientY: 330 })
  fireEvent.pointerUp(window, { pointerId: 15, clientX: 390, clientY: 330 })
  fireEvent.keyDown(cardBodyFor(en.presetSecurityName), { key: 'ArrowRight' })
  expect(renderedIds().slice(0, 4)).toEqual(['standard', 'security', 'reverse', 'writing'])
  expect(actions.saveModeOrder).not.toHaveBeenCalled()
})

it('reports a refused or rejected order save and restores the saved card order', async () => {
  const refused = view({ rows: fourModeRows() })
  refused.saveModeOrder.mockResolvedValueOnce(false)
  fireEvent.keyDown(cardBodyFor(en.presetReverseName), { key: 'ArrowRight' })
  await screen.findByText(en.orderSaveFailed)
  expect(renderedIds().slice(0, 4)).toEqual(['standard', 'security', 'reverse', 'writing'])
  cleanup()

  const rejected = view({ rows: fourModeRows() })
  rejected.saveModeOrder.mockRejectedValueOnce(new Error('offline'))
  fireEvent.keyDown(cardBodyFor(en.presetReverseName), { key: 'ArrowLeft' })
  await screen.findByText(en.orderSaveFailed)
  expect(renderedIds().slice(0, 4)).toEqual(['standard', 'security', 'reverse', 'writing'])
})

it('coalesces rapid keyboard presses into the latest queued write after the active save settles', async () => {
  const gate = Promise.withResolvers<boolean>()
  const actions = view({ rows: fourModeRows() })
  actions.saveModeOrder.mockImplementationOnce(async () => gate.promise)
  const reverseCard = cardBodyFor(en.presetReverseName)
  fireEvent.keyDown(reverseCard, { key: 'ArrowLeft' })
  expect(actions.saveModeOrder).toHaveBeenCalledTimes(1)
  // A second press during the active save previews immediately and queues only the newest target.
  fireEvent.keyDown(cardBodyFor(en.presetWritingName), { key: 'ArrowLeft' })
  expect(actions.saveModeOrder).toHaveBeenCalledTimes(1)
  expect(renderedIds().slice(0, 4)).toEqual(['standard', 'reverse', 'writing', 'security'])
  gate.resolve(true)
  await waitFor(() => { expect(actions.saveModeOrder).toHaveBeenCalledTimes(2) })
  expect(actions.saveModeOrder).toHaveBeenLastCalledWith(['reverse', 'writing', 'security'])
})

it('reorders configuration tabs immediately during live optimistic card reordering before save settles', async () => {
  const gate = Promise.withResolvers<boolean>()
  const actions = view({ rows: fourModeRows() }, undefined, undefined, true, ['security', 'reverse', 'writing'])
  actions.saveModeOrder.mockImplementationOnce(async () => gate.promise)
  const tabLabels = () => Array.from(document.querySelectorAll<HTMLElement>('[class*="configTabs"] [role="tab"]')).map(tab => tab.textContent)
  expect(tabLabels()).toEqual([en.presetSecurityName, en.presetReverseName, en.presetWritingName])
  fireEvent.keyDown(cardBodyFor(en.presetWritingName), { key: 'ArrowLeft' })
  // Before saveModeOrder resolves and storedOrder updates, configuration tabs already match live cardOrder.
  expect(tabLabels()).toEqual([en.presetSecurityName, en.presetWritingName, en.presetReverseName])
  gate.resolve(true)
  await waitFor(() => { expect(actions.saveModeOrder).toHaveBeenCalledWith(['security', 'writing', 'reverse']) })
})

it('keeps the selected specialized mode card keyboard-focusable for arrow reordering without re-selecting it on click', async () => {
  const actions = view({ rows: fourModeRows() }, undefined, undefined, true, [], { id: 'security' })
  const selectedBody = within(rowFor('security')).getByRole<HTMLButtonElement>('button', {
    name: `${en.selected}: ${en.presetSecurityName}`,
  })
  expect(selectedBody.disabled).toBe(false)
  expect(selectedBody.getAttribute('aria-disabled')).toBe('true')
  expect(selectedBody.getAttribute('aria-description')).toBe(en.reorderModeHint)
  expect(selectedBody.getAttribute('aria-keyshortcuts')).toBe('ArrowLeft ArrowRight ArrowUp ArrowDown')

  fireEvent.click(selectedBody)
  expect(actions.selectCurrent).not.toHaveBeenCalled()

  fireEvent.keyDown(selectedBody, { key: 'ArrowRight' })
  await waitFor(() => { expect(actions.saveModeOrder).toHaveBeenCalledWith(['reverse', 'security', 'writing']) })
})

it('opens a mobile bottom sheet when tapping a locked or busy mode card and scrolls to the switch setting', () => {
  const scrollIntoView = vi.fn()
  Element.prototype.scrollIntoView = scrollIntoView
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('pointer: coarse'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  const actions = view({ rows: fourModeRows() }, undefined, undefined, true, [], { sessionId: 's1', blank: false, busy: false })
  fireEvent.click(cardBodyFor(en.presetSecurityName))
  const dialog = screen.getByRole('dialog', { name: en['modeSwitch.current'].replace('{mode}', en.presetSecurityName) })
  expect(within(dialog).getByText(en['modeSwitch.blocked'])).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: en['modeSwitch.jumpToAllow'] }))
  expect(scrollIntoView).toHaveBeenCalled()
  expect(screen.queryByRole('dialog')).toBeNull()

  // Busy conversation opens the sheet with the running explanation and no switch jump button.
  act(() => { actions.currentMode.set({ sessionId: 's1', blank: false, busy: true }) })
  fireEvent.click(cardBodyFor(en.presetReverseName))
  const runningDialog = screen.getByRole('dialog')
  expect(within(runningDialog).getByText(en['modeSwitch.running'])).toBeTruthy()
  expect(within(runningDialog).queryByRole('button', { name: en['modeSwitch.jumpToAllow'] })).toBeNull()
  const closeButtons = within(runningDialog).getAllByRole('button', { name: en.close })
  fireEvent.click(closeButtons[closeButtons.length - 1]!)
  expect(screen.queryByRole('dialog')).toBeNull()

  // Reduced motion uses instant scroll when jumping to the switch setting.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('pointer: coarse') || query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  act(() => { actions.currentMode.set({ sessionId: 's1', blank: false, busy: false }) })
  fireEvent.click(cardBodyFor(en.presetSecurityName))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: en['modeSwitch.jumpToAllow'] }))
  expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'center', behavior: 'instant' })
})

it('scrolls the refusal notice into view on desktop and tablet layouts', () => {
  const scrollIntoView = vi.fn()
  Element.prototype.scrollIntoView = scrollIntoView
  const actions = view({ rows: fourModeRows() }, undefined, undefined, true, [], { sessionId: 's1', blank: false })
  act(() => { actions.mode.refuse('locked') })
  expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest', behavior: 'smooth' })
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  act(() => { actions.mode.refuse('running') })
  expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest', behavior: 'instant' })
})

it('limits entrance and selection-pop animations so drag reordering never flashes cards', () => {
  vi.useFakeTimers()
  const actions = view({ rows: fourModeRows() }, undefined, undefined, true, [], { id: 'standard', blank: true, busy: false })
  const list = rowFor('standard').parentElement as HTMLElement
  expect(list.className).toContain('cardsEntering')
  expect(rowFor('standard').className).not.toContain('cardPopping')

  act(() => { vi.advanceTimersByTime(360) })
  expect(list.className).not.toContain('cardsEntering')

  act(() => { actions.currentMode.set({ id: 'security', blank: true, busy: false }) })
  expect(rowFor('security').className).toContain('cardPopping')
  act(() => { vi.advanceTimersByTime(560) })
  expect(rowFor('security').className).not.toContain('cardPopping')
})
