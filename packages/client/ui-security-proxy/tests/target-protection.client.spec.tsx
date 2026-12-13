// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { responsiveHooks, allowAllAccess, bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { TargetProtectionSettingsState } from '@deepseek-ai/dsh-target-protection/settings'
import { RemoteError, type RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import { afterEach, expect, it, vi } from 'vitest'
import type {} from '../src/client/index.ts'
import { TargetProtectionSection } from '../src/client/TargetProtectionSection.tsx'
import { TargetSettingsController, type TargetSettingsRemote } from '../src/client/target-protection-controller.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

function snapshot(revision = 4): TargetProtectionSettingsState {
  return { snapshot: { revision, preferences: { mainlandEnabled: false, rules: [] } },
    protection: { state: 'disabled', revision, capabilities: [] }, country: null, routes: { webFetch: true, independentProxy: true } }
}

function mount(remote: Pick<TargetSettingsRemote, 'get' | 'configure'> & Partial<Pick<TargetSettingsRemote, 'updateCountry'>>) {
  const controller = new TargetSettingsController({ updateCountry: async () => ({ ok: true, value: snapshot() }), ...remote })
  const unused = (): never => { throw new Error('Unused settings hook') }
  const screenHandle = render(<TargetProtectionSection modeId="security" t={makeTranslate(en)} {...allowAllAccess} {...responsiveHooks()}
    useTargetSettings={bindSnapshotSelector(controller.state)} load={controller.load} save={controller.save}
    updateCountry={controller.updateCountry}
    usePanelInfo={unused} useSessions={unused} useSessionStatus={unused} useSessionRetainInfo={unused}
    useWorkspaces={unused} useResource={unused} useContextMenu={unused} useDocumentPortal={unused}
    useDocumentViewport={unused} useTheme={unused} useMediaQuery={unused} useMobile={unused} />)
  return { controller, ...screenHandle }
}

it('keeps optional settings unread across reconnects until the panel is opened', async () => {
  const get = vi.fn<TargetSettingsRemote['get']>(async () => ({ ok: true, value: snapshot() }))
  const controller = new TargetSettingsController({ get, configure: vi.fn(), updateCountry: vi.fn() })
  try {
    controller.reset()
    controller.reset()
    controller.refresh()
    expect(get).not.toHaveBeenCalled()
    expect(controller.state.getSnapshot()).toMatchObject({ generation: 2, value: null })
    controller.load()
    await waitFor(() => { expect(controller.state.getSnapshot().value).toEqual(snapshot()) })
    expect(get).toHaveBeenCalledOnce()
    controller.reset()
    await waitFor(() => { expect(controller.state.getSnapshot().value).toEqual(snapshot()) })
    expect(get).toHaveBeenCalledTimes(2)
  } finally { controller.dispose() }
  controller.reset()
  expect(get).toHaveBeenCalledTimes(2)
})

it('shows how to enable the optional protection profile when its endpoint is absent', async () => {
  const configure = vi.fn<TargetSettingsRemote['configure']>()
  mount({
    get: async () => ({ ok: false, error: new RemoteError('gateway/invocation-unavailable', 'unavailable', { endpoint: 'fixture' }) }),
    configure,
  })
  expect(await screen.findByText(en['target.failure.notMounted'])).toBeTruthy()
  expect(screen.queryByRole('button', { name: en['target.save'] })).toBeNull()
  expect(configure).not.toHaveBeenCalled()
})

it.each(['missing', 'admission-only', 'native-gateway', 'native-offline'] as const)('shows the Host-reported %s executor coverage', async (processes) => {
  const value = { ...snapshot(), execution: { files: true, processes } }
  mount({ get: async () => ({ ok: true, value }), configure: vi.fn() })
  await screen.findByText(en['target.execution.files'])
  expect(screen.getByText(en[`target.execution.${processes}`])).toBeTruthy()
  expect(screen.getByText(en['target.execution.processes'])).toBeTruthy()
  if (processes === 'admission-only') expect(screen.getByText(en['target.execution.admissionHint'])).toBeTruthy()
})

it('does not infer local executor coverage from an older Host response', async () => {
  mount({ get: async () => ({ ok: true, value: snapshot() }), configure: vi.fn() })
  await screen.findByText('Rule revision 4')
  expect(screen.queryByText(en['target.execution.files'])).toBeNull()
  expect(screen.queryByText(en['target.execution.processes'])).toBeNull()
})

it('shows verified SSH counts and configured database bindings in the expanded coverage list', async () => {
  const value: TargetProtectionSettingsState = { ...snapshot(), execution: { files: true, processes: 'admission-only',
    ssh: { connections: 2, pathProtectedConnections: 1 }, databases: { sqlite: 0, postgres: 1, mysql: null } } }
  mount({ get: async () => ({ ok: true, value }), configure: vi.fn() })
  const toggle = await screen.findByText(en['target.execution.more'])
  fireEvent.click(toggle)
  expect(screen.getByText('Verified connections · 2')).toBeTruthy()
  expect(screen.getByText('Connections with remote path rules · 1')).toBeTruthy()
  expect(screen.getByText('Configured bindings · 0')).toBeTruthy()
  expect(screen.getByText('Configured bindings · 1')).toBeTruthy()
  expect(screen.getByText(en['target.route.missing'])).toBeTruthy()
})

it('stages aliases with the original revision and preserves edits on a conflict', async () => {
  let revision = 4
  const configure = vi.fn<TargetSettingsRemote['configure']>(async () => ({
    ok: false, error: new RemoteError('target-protection/conflict', 'stale', {}),
  }))
  mount({ get: async () => ({ ok: true, value: snapshot(revision) }), configure })
  fireEvent.click(await screen.findByRole('button', { name: en['target.add'] }))
  const form = within(screen.getByRole('dialog', { name: en['target.add'] }))
  fireEvent.change(form.getByLabelText(en['target.name']), { target: { value: 'Production web' } })
  fireEvent.change(form.getByLabelText(en['target.address']), { target: { value: 'prod.example.test' } })
  fireEvent.click(form.getByRole('button', { name: en['target.addAlias'] }))
  fireEvent.change(form.getAllByLabelText(en['target.address'])[1]!, { target: { value: '127.0.0.1' } })
  fireEvent.change(form.getAllByLabelText(en['target.port'])[1]!, { target: { value: '443' } })
  fireEvent.click(form.getByRole('button', { name: en['target.apply'] }))
  expect(configure).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: en['target.save'] }))
  expect(await screen.findByText(en['target.failure.conflict'])).toBeTruthy()
  const ruleId = configure.mock.calls[0]?.[0].preferences.rules[0]?.id
  expect(ruleId).toEqual(expect.any(String))
  expect(configure).toHaveBeenCalledWith({ expectedRevision: 4, preferences: { mainlandEnabled: false, rules: [{
    id: ruleId, enabled: true, name: 'Production web', environment: 'production', protection: 'full',
    kind: 'server', match: 'host', address: 'prod.example.test', aliases: [{ match: 'host', address: '127.0.0.1', port: 443 }],
  }] } })
  expect(screen.getByText('Production web')).toBeTruthy()
  revision = 5
  fireEvent.click(screen.getByRole('button', { name: en['target.refresh'] }))
  await screen.findByText('Rule revision 5')
  expect(screen.getByText('Production web')).toBeTruthy()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en['target.save'] }).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: en['target.discard'] }))
  await screen.findByText(en['target.empty'])
  expect(screen.queryByText('Production web')).toBeNull()
})

it('does not publish a save reply from a departed connection', async () => {
  const oldSave = Promise.withResolvers<RemoteResult<TargetProtectionSettingsState>>()
  const controller = new TargetSettingsController({ get: async () => ({ ok: true, value: snapshot(1) }),
    configure: () => oldSave.promise, updateCountry: async () => ({ ok: true, value: snapshot() }) })
  const pending = controller.save({ expectedRevision: 4, preferences: { mainlandEnabled: true, rules: [] } })
  controller.reset()
  await waitFor(() => { expect(controller.state.getSnapshot().value?.snapshot.revision).toBe(1) })
  oldSave.resolve({ ok: true, value: snapshot(5) })
  expect(await pending).toBe(false)
  expect(controller.state.getSnapshot()).toMatchObject({ generation: 1, saving: false, saved: false })
  expect(controller.state.getSnapshot().value?.snapshot.revision).toBe(1)
})

it('shows an update failure without clearing the country status or the rule draft', async () => {
  const value = { ...snapshot(), countryUpdateAvailable: true as const }
  const updateCountry = vi.fn<TargetSettingsRemote['updateCountry']>(async () => ({ ok: false,
    error: new RemoteError('target-protection/country-update-failed', 'invalid', {}) }))
  mount({ get: async () => ({ ok: true, value }), configure: vi.fn(), updateCountry })
  fireEvent.click(await screen.findByRole('switch', { name: en['target.mainland'] }))
  fireEvent.click(screen.getByRole('button', { name: en['target.countryUpdate'] }))
  expect(await screen.findByText(en['target.failure.countryUpdate'])).toBeTruthy()
  expect(screen.getByText(en['target.unsaved'])).toBeTruthy()
  expect(screen.getByText('Rule revision 4')).toBeTruthy()
  expect(updateCountry).toHaveBeenCalledOnce()
})

it('keeps an old draft visible and blocks saving it to another connection with the same rule revision', async () => {
  const configure = vi.fn<TargetSettingsRemote['configure']>()
  const { controller } = mount({ get: async () => ({ ok: true, value: snapshot() }), configure })
  fireEvent.click(await screen.findByRole('switch', { name: en['target.mainland'] }))
  expect(screen.getByText(en['target.unsaved'])).toBeTruthy()
  await act(async () => { controller.reset() })
  expect(await screen.findByText(en['target.connectionChanged'])).toBeTruthy()
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en['target.save'] }).disabled).toBe(true)
  expect(configure).not.toHaveBeenCalled()
})

it('preserves the draft when a guarded route disappears and restores saving after it returns', async () => {
  let value = snapshot()
  const configure = vi.fn<TargetSettingsRemote['configure']>()
  const { controller } = mount({ get: async () => ({ ok: true, value }), configure })
  fireEvent.click(await screen.findByRole('switch', { name: en['target.mainland'] }))
  value = { ...value, routes: { webFetch: true, independentProxy: false } }
  controller.refresh()
  await screen.findByText(en['target.routesRequired'])
  expect(screen.getByText(en['target.route.missing'])).toBeTruthy()
  expect(screen.getByRole('switch', { name: en['target.mainland'] }).getAttribute('aria-checked')).toBe('true')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: en['target.save'] }).disabled).toBe(true)
  expect(configure).not.toHaveBeenCalled()
  value = snapshot()
  controller.refresh()
  await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>('button', { name: en['target.save'] }).disabled).toBe(false) })
  expect(screen.getByText(en['target.unsaved'])).toBeTruthy()
})

it('refreshes a Host change received during save without losing its success feedback', async () => {
  const writing = Promise.withResolvers<RemoteResult<TargetProtectionSettingsState>>()
  const get = vi.fn<TargetSettingsRemote['get']>()
    .mockResolvedValueOnce({ ok: true, value: snapshot(4) }).mockResolvedValueOnce({ ok: true, value: snapshot(6) })
  const { controller } = mount({ get, configure: () => writing.promise })
  fireEvent.click(await screen.findByRole('switch', { name: en['target.mainland'] }))
  fireEvent.click(screen.getByRole('button', { name: en['target.save'] }))
  controller.refresh()
  expect(get).toHaveBeenCalledOnce()
  writing.resolve({ ok: true, value: snapshot(5) })
  await screen.findByText('Rule revision 6')
  expect(screen.getByText(en['target.saved'])).toBeTruthy()
  expect(get).toHaveBeenCalledTimes(2)
})

it('keeps the rule draft and reports a completed country update', async () => {
  const value = { ...snapshot(), countryUpdateAvailable: true as const }
  const updateCountry = vi.fn<TargetSettingsRemote['updateCountry']>(async () => ({ ok: true, value: snapshot(4) }))
  mount({ get: async () => ({ ok: true, value }), configure: vi.fn(), updateCountry })
  fireEvent.click(await screen.findByRole('switch', { name: en['target.mainland'] }))
  fireEvent.click(screen.getByRole('button', { name: en['target.countryUpdate'] }))
  await screen.findByText(en['target.countryChecked'])
  expect(screen.getByText(en['target.unsaved'])).toBeTruthy()
  expect(screen.getByText('Rule revision 4')).toBeTruthy()
  expect(updateCountry).toHaveBeenCalledOnce()
})

it('clears saved feedback and the displayed rules when the Host settings become unavailable', async () => {
  const get = vi.fn<TargetSettingsRemote['get']>().mockResolvedValueOnce({ ok: true, value: snapshot(4) })
    .mockResolvedValueOnce({ ok: false, error: new RemoteError('gateway/invocation-unavailable', 'unavailable', { endpoint: 'fixture' }) })
  const { controller } = mount({ get, configure: async () => ({ ok: true, value: snapshot(5) }) })
  fireEvent.click(await screen.findByRole('switch', { name: en['target.mainland'] }))
  fireEvent.click(screen.getByRole('button', { name: en['target.save'] }))
  await screen.findByText(en['target.saved'])
  act(() => { controller.refresh() })
  await screen.findByText(en['target.failure.notMounted'])
  expect(screen.queryByText(en['target.saved'])).toBeNull()
  expect(screen.queryByText('Rule revision 5')).toBeNull()
  expect(controller.state.getSnapshot()).toMatchObject({ value: null, saved: false, loading: false })
})

it('saves against an older Host that reports no route status', async () => {
  const { routes: _routes, ...value } = snapshot()
  const configure = vi.fn<TargetSettingsRemote['configure']>(async () => ({ ok: true, value: snapshot(5) }))
  mount({ get: async () => ({ ok: true, value }), configure })
  fireEvent.click(await screen.findByRole('switch', { name: en['target.mainland'] }))
  expect(screen.queryByText(en['target.routesRequired'])).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: en['target.save'] }))
  await screen.findByText(en['target.saved'])
  expect(configure).toHaveBeenCalledOnce()
})
