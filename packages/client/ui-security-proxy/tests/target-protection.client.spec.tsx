// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { responsiveHooks, allowAllAccess, bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { TargetProtectionAssembly, TargetProtectionSettingsState } from '@deepseek-ai/dsh-target-protection/settings'
import type { TargetRule, TargetRuleId } from '@deepseek-ai/dsh-target-protection/types'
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

function mount(remote: Pick<TargetSettingsRemote, 'get' | 'configure'>
  & Partial<Pick<TargetSettingsRemote, 'updateCountry' | 'assembly' | 'enable' | 'disable'>>, modeId = 'security') {
  const controller = new TargetSettingsController({ updateCountry: async () => ({ ok: true, value: snapshot() }), ...remote })
  const unused = (): never => { throw new Error('Unused settings hook') }
  const screenHandle = render(<TargetProtectionSection modeId={modeId} t={makeTranslate(en)} {...allowAllAccess} {...responsiveHooks()}
    useTargetSettings={bindSnapshotSelector(controller.state)} load={controller.load} save={controller.save}
    loadBindings={controller.loadBindings} updateCountry={controller.updateCountry} switchAssembly={controller.switchAssembly}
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

const OFF: TargetProtectionAssembly = { state: 'off', problems: [] }
const ON: TargetProtectionAssembly = { state: 'on', problems: [] }
const NOT_MOUNTED = () => new RemoteError('target-protection/not-mounted', 'off', {})

/** A Host whose guarded rows follow the owner's switch. */
function switchedHost() {
  let on = false
  const get = vi.fn<TargetSettingsRemote['get']>(async () => on ? { ok: true, value: snapshot() } : { ok: false, error: NOT_MOUNTED() })
  const assembly = vi.fn<NonNullable<TargetSettingsRemote['assembly']>>(async () => ({ ok: true, value: on ? ON : OFF }))
  const enable = vi.fn<NonNullable<TargetSettingsRemote['enable']>>(async () => { on = true; return { ok: true, value: ON } })
  const disable = vi.fn<NonNullable<TargetSettingsRemote['disable']>>(async () => { on = false; return { ok: true, value: OFF } })
  return { get, assembly, enable, disable }
}

it('switches the guarded rows on and off from the panel, each after a confirmation', async () => {
  const host = switchedHost()
  mount({ ...host, configure: vi.fn() })
  const turnOn = await screen.findByRole('button', { name: en['target.assembly.enable'] })
  expect(screen.getByText(en['target.assembly.off'])).toBeTruthy()
  expect(screen.queryByText(en['target.failure.notMounted'])).toBeNull()
  expect(screen.queryByRole('button', { name: en['target.save'] })).toBeNull()
  fireEvent.click(turnOn)
  expect(await screen.findByText(en['target.assembly.confirmEnableHint'])).toBeTruthy()
  expect(host.enable).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: en['target.assembly.confirmEnable'] }))
  await screen.findByText('Rule revision 4')
  await waitFor(() => { expect(host.enable).toHaveBeenCalledOnce() })
  expect(screen.queryByRole('button', { name: en['target.assembly.enable'] })).toBeNull()
  const turnOff = screen.getByRole('button', { name: en['target.assembly.disable'] })
  fireEvent.click(turnOff)
  expect(await screen.findByText(en['target.assembly.confirmDisableHint'])).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: en['target.cancel'] }))
  await screen.findByRole('button', { name: en['target.assembly.disable'] })
  expect(host.disable).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: en['target.assembly.disable'] }))
  fireEvent.click(await screen.findByRole('button', { name: en['target.assembly.confirmDisable'] }))
  await screen.findByRole('button', { name: en['target.assembly.enable'] })
  expect(host.disable).toHaveBeenCalledOnce()
})

it('requires a new confirmation when the connection changes', async () => {
  const host = switchedHost()
  const { controller } = mount({ ...host, configure: vi.fn() })
  fireEvent.click(await screen.findByRole('button', { name: en['target.assembly.enable'] }))
  await screen.findByText(en['target.assembly.confirmEnableHint'])
  await act(async () => { controller.reset() })
  await screen.findByRole('button', { name: en['target.assembly.enable'] })
  expect(screen.queryByText(en['target.assembly.confirmEnableHint'])).toBeNull()
  expect(host.enable).not.toHaveBeenCalled()
})

it('keeps externally managed providers visible without offering to remove them', async () => {
  mount({ get: async () => ({ ok: true, value: snapshot() }), configure: vi.fn(),
    assembly: async () => ({ ok: true, value: { state: 'on', problems: [{ row: 'target-protection', problem: 'custom' }] } }) })
  await screen.findByText('Rule revision 4')
  await screen.findByText('target-protection uses a custom configuration. Manage it in the profile.')
  expect(screen.queryByRole('button', { name: en['target.assembly.disable'] })).toBeNull()
})

it('lists the rows that keep protection off and keeps the switch disabled', async () => {
  const value: TargetProtectionAssembly = { state: 'off', problems: [
    { row: 'subprocess', problem: 'off' }, { row: 'rea', problem: 'missing' }, { row: 'web', problem: 'fetch-provider' },
  ] }
  const enable = vi.fn<NonNullable<TargetSettingsRemote['enable']>>()
  mount({ get: async () => ({ ok: false, error: NOT_MOUNTED() }), configure: vi.fn(), enable,
    assembly: async () => ({ ok: true, value }) })
  const turnOn = await screen.findByRole('button', { name: en['target.assembly.enable'] })
  expect(turnOn.hasAttribute('disabled')).toBe(true)
  for (const text of ['subprocess is switched off. Switch it on first.', 'rea is not part of this profile.']) expect(screen.getByText(text)).toBeTruthy()
  expect(screen.getByText(en['target.assembly.problem.fetch-provider'])).toBeTruthy()
  expect(screen.queryByText(en['target.failure.notMounted'])).toBeNull()
})

it('reports a partly mounted assembly without a switch', async () => {
  mount({ get: async () => ({ ok: false, error: NOT_MOUNTED() }), configure: vi.fn(),
    assembly: async () => ({ ok: true, value: { state: 'partial', problems: [{ row: 'target-protected-fs', problem: 'added' }] } }) })
  expect(await screen.findByText(en['target.assembly.partial'])).toBeTruthy()
  expect(screen.getByText('target-protected-fs is already managed by this profile. Check its configuration.')).toBeTruthy()
  expect(screen.queryByRole('button', { name: en['target.assembly.enable'] })).toBeNull()
  expect(screen.queryByRole('button', { name: en['target.assembly.disable'] })).toBeNull()
})

it('shows the Host reason when a switch is refused', async () => {
  const host = switchedHost()
  mount({ ...host, configure: vi.fn(), enable: async () => ({ ok: false,
    error: new RemoteError('target-protection/assembly-failed', 'Configuration entry "rea" is not switched on', {}) }) })
  fireEvent.click(await screen.findByRole('button', { name: en['target.assembly.enable'] }))
  fireEvent.click(await screen.findByRole('button', { name: en['target.assembly.confirmEnable'] }))
  expect(await screen.findByText('Configuration entry "rea" is not switched on')).toBeTruthy()
  expect(screen.getByText(en['target.failure.switchFailed'])).toBeTruthy()
  expect(screen.getByRole('button', { name: en['target.assembly.enable'] })).toBeTruthy()
})

it.each(['resolve', 'reject'])('ignores a late switch %s after the connection changes and blocks overlapping switches', async (outcome) => {
  const switching = Promise.withResolvers<RemoteResult<TargetProtectionAssembly>>()
  const controller = new TargetSettingsController({ get: async () => ({ ok: false, error: NOT_MOUNTED() }), configure: vi.fn(),
    updateCountry: vi.fn(), assembly: async () => ({ ok: true, value: OFF }), enable: () => switching.promise,
    disable: async () => ({ ok: true, value: OFF }) })
  try {
    controller.load()
    await waitFor(() => { expect(controller.state.getSnapshot().assembly).toEqual(OFF) })
    const pending = controller.switchAssembly('enable')
    expect(controller.state.getSnapshot().switching).toBe(true)
    expect(await controller.switchAssembly('disable')).toBe(false)
    controller.reset()
    if (outcome === 'resolve') switching.resolve({ ok: true, value: ON })
    else switching.reject(new Error('disconnected'))
    expect(await pending).toBe(false)
    await waitFor(() => {
      expect(controller.state.getSnapshot()).toMatchObject({ assembly: OFF, switching: false, generation: 1, switchDetail: null })
    })
  } finally { controller.dispose() }
})

it.each([
  ['reports no assembly', async () => ({ ok: false as const,
    error: new RemoteError('gateway/invocation-unavailable', 'unavailable', { endpoint: 'fixture' }) })],
  ['does not answer', async (): Promise<RemoteResult<TargetProtectionAssembly>> => { throw new Error('offline') }],
] as const)('keeps the rule settings when the assembly read %s', async (_case, assembly) => {
  const controller = new TargetSettingsController({ get: async () => ({ ok: true, value: snapshot() }), configure: vi.fn(),
    updateCountry: vi.fn(), assembly })
  try {
    controller.load()
    await waitFor(() => { expect(controller.state.getSnapshot().value).toEqual(snapshot()) })
    expect(controller.state.getSnapshot()).toMatchObject({ assembly: null, failure: null })
  } finally { controller.dispose() }
})

it.each(['answers', 'fails'] as const)('ignores an assembly reply that %s after the connection changed', async (kind) => {
  const late = Promise.withResolvers<RemoteResult<TargetProtectionAssembly>>()
  let first = true
  const assembly = vi.fn<NonNullable<TargetSettingsRemote['assembly']>>(() => {
    if (first) { first = false; return late.promise }
    return Promise.resolve({ ok: true, value: ON })
  })
  const controller = new TargetSettingsController({ get: async () => ({ ok: true, value: snapshot() }), configure: vi.fn(),
    updateCountry: vi.fn(), assembly })
  try {
    controller.load()
    await waitFor(() => { expect(assembly).toHaveBeenCalledOnce() })
    controller.reset()
    await waitFor(() => { expect(controller.state.getSnapshot().assembly).toEqual(ON) })
    if (kind === 'answers') late.resolve({ ok: true, value: OFF })
    else late.reject(new Error('closed'))
    expect(controller.state.getSnapshot().assembly).toEqual(ON)
  } finally { controller.dispose() }
})

it('leaves the assembly unknown on an older Host and switches nothing there', async () => {
  const remote = {
    get: async () => ({ ok: false as const,
      error: new RemoteError('gateway/invocation-unavailable', 'unavailable', { endpoint: 'fixture' }) }),
    configure: vi.fn<TargetSettingsRemote['configure']>(), updateCountry: vi.fn<TargetSettingsRemote['updateCountry']>(),
  }
  const controller = new TargetSettingsController(remote)
  const half = new TargetSettingsController({ ...remote, enable: async () => ({ ok: true, value: ON }) })
  try {
    controller.load()
    await waitFor(() => { expect(controller.state.getSnapshot().failure).toBe('notMounted') })
    expect(controller.state.getSnapshot().assembly).toBeNull()
    expect(await controller.switchAssembly('enable')).toBe(false)
    expect(await half.switchAssembly('disable')).toBe(false)
  } finally { controller.dispose(); half.dispose() }
})

it.each([
  ['denies it', async () => ({ ok: false as const, error: new RemoteError('target-protection/owner-required', 'owner', {}) }), 'denied', null],
  ['loses the request', async (): Promise<RemoteResult<TargetProtectionAssembly>> => { throw new Error('connection closed') },
    'switchFailed', 'connection closed'],
  ['closes without an Error', async (): Promise<RemoteResult<TargetProtectionAssembly>> => { throw 'closed' }, 'switchFailed', null],
] as const)('publishes a switch the Host %s', async (_case, request, failure, detail) => {
  const enable = vi.fn(request)
  const controller = new TargetSettingsController({ get: async () => ({ ok: false, error: NOT_MOUNTED() }), configure: vi.fn(),
    updateCountry: vi.fn(), enable })
  try {
    controller.load()
    await waitFor(() => { expect(controller.state.getSnapshot().failure).toBe('notMounted') })
    expect(await controller.switchAssembly('enable')).toBe(false)
    expect(controller.state.getSnapshot()).toMatchObject({ switching: false, failure, switchDetail: detail })
  } finally { controller.dispose() }
})

it('stays out of the panels of the other modes', () => {
  const get = vi.fn<TargetSettingsRemote['get']>()
  const { container } = mount({ get, configure: vi.fn() }, 'developer')
  expect(container.querySelector('section')).toBeNull()
  expect(get).not.toHaveBeenCalled()
})

it('cancels turning target protection on without asking the Host', async () => {
  const host = switchedHost()
  mount({ ...host, configure: vi.fn() })
  fireEvent.click(await screen.findByRole('button', { name: en['target.assembly.enable'] }))
  await screen.findByText(en['target.assembly.confirmEnableHint'])
  fireEvent.click(screen.getByRole('button', { name: en['target.cancel'] }))
  await waitFor(() => { expect(screen.queryByText(en['target.assembly.confirmEnableHint'])).toBeNull() })
  expect(screen.getByRole('button', { name: en['target.assembly.enable'] })).toBeTruthy()
  expect(host.enable).not.toHaveBeenCalled()
})

it('edits and removes one stored rule through the draft, and closes the editor without a change', async () => {
  const rule: TargetRule = { id: 'stored' as TargetRuleId, name: 'Stored database', kind: 'database', environment: 'production',
    protection: 'full', match: 'host', address: 'db.example.test', port: 5432, database: 'production', enabled: false }
  const kept: TargetRule = { id: 'staging' as TargetRuleId, name: 'Staging server', kind: 'server', environment: 'test',
    protection: 'audit', match: 'domain', address: 'staging.example.test', enabled: true }
  const value = snapshot()
  value.snapshot.preferences = { mainlandEnabled: false, rules: [rule, kept] }
  const configure = vi.fn<TargetSettingsRemote['configure']>(async update => ({
    ok: true, value: { ...snapshot(5), snapshot: { revision: 5, preferences: update.preferences } } }))
  const { controller } = mount({ get: async () => ({ ok: true, value }), configure })
  await screen.findByText('Stored database')
  expect(screen.getByText(en['target.disabled'])).toBeTruthy()
  expect(screen.getByText(`${en['target.match.host']} · db.example.test:5432 / production`)).toBeTruthy()
  fireEvent.click(screen.getAllByRole('button', { name: en['target.edit'] })[0]!)
  let editor = within(screen.getByRole('dialog', { name: en['target.edit'] }))
  fireEvent.change(editor.getByLabelText(en['target.name']), { target: { value: 'Renamed database' } })
  fireEvent.click(editor.getByRole('button', { name: en['target.apply'] }))
  expect(screen.getByText('Renamed database')).toBeTruthy()
  expect(screen.getByText(en['target.unsaved'])).toBeTruthy()
  expect(configure).not.toHaveBeenCalled()
  fireEvent.click(screen.getAllByRole('button', { name: en['target.edit'] })[0]!)
  editor = within(screen.getByRole('dialog', { name: en['target.edit'] }))
  fireEvent.click(editor.getAllByRole('button', { name: en['target.cancel'] })[0]!)
  await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull() })
  expect(screen.getByText('Renamed database')).toBeTruthy()
  fireEvent.click(screen.getAllByRole('button', { name: en['target.remove'] })[0]!)
  await waitFor(() => { expect(screen.queryByText('Renamed database')).toBeNull() })
  expect(screen.getByText('Staging server')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: en['target.save'] }))
  await screen.findByText(en['target.saved'])
  expect(controller.state.getSnapshot().value?.snapshot.preferences.rules).toEqual([kept])
})

it('qualifies a database rule and drops a staged alias before applying it', async () => {
  const configure = vi.fn<TargetSettingsRemote['configure']>(async () => ({ ok: true, value: snapshot(5) }))
  mount({ get: async () => ({ ok: true, value: snapshot() }), configure })
  fireEvent.click(await screen.findByRole('button', { name: en['target.add'] }))
  const editor = within(screen.getByRole('dialog', { name: en['target.add'] }))
  fireEvent.change(editor.getByLabelText(en['target.name']), { target: { value: 'Reporting' } })
  fireEvent.click(editor.getByRole('button', { name: en['target.kind'] }))
  fireEvent.click(await screen.findByRole('menuitem', { name: en['target.kind.database'] }))
  fireEvent.change(editor.getAllByLabelText(en['target.address'])[0]!, { target: { value: 'db.example.test' } })
  fireEvent.change(editor.getByLabelText(en['target.database']), { target: { value: 'reports' } })
  fireEvent.click(editor.getByRole('button', { name: en['target.match'] }))
  fireEvent.click(await screen.findByRole('menuitem', { name: en['target.match.domain'] }))
  fireEvent.click(editor.getByRole('button', { name: en['target.addAlias'] }))
  fireEvent.click(editor.getByRole('button', { name: en['target.addAlias'] }))
  expect(await screen.findByText('Alias 2')).toBeTruthy()
  fireEvent.change(editor.getAllByLabelText(en['target.address'])[1]!, { target: { value: 'alias.example.test' } })
  fireEvent.change(editor.getAllByLabelText(en['target.address'])[2]!, { target: { value: 'alias2.example.test' } })
  for (const remaining of [1, 0]) {
    fireEvent.click(screen.getAllByRole('button', { name: en['target.remove'] })[0]!)
    await waitFor(() => { expect(screen.queryAllByRole('button', { name: en['target.remove'] })).toHaveLength(remaining) })
  }
  expect(editor.getAllByLabelText(en['target.address'])).toHaveLength(1)
  fireEvent.click(editor.getByRole('button', { name: en['target.apply'] }))
  fireEvent.click(screen.getByRole('button', { name: en['target.save'] }))
  await screen.findByText(en['target.saved'])
  expect(configure).toHaveBeenCalledWith({ expectedRevision: 4, preferences: { mainlandEnabled: false, rules: [{
    id: expect.any(String) as TargetRuleId, name: 'Reporting', kind: 'database', environment: 'production', protection: 'full', enabled: true,
    match: 'domain', address: 'db.example.test', database: 'reports',
  }] } })
})

it('lists the routes and resources a Host reports as missing or unready', async () => {
  const value: TargetProtectionSettingsState = { ...snapshot(),
    protection: { state: 'enabled', revision: 4, capabilities: [] },
    country: { state: 'ready', databaseType: 'fixture', builtAt: '2026-12-01T00:00:00.000Z', sha256: 'a'.repeat(64), bundled: false,
      attribution: 'Fixture data', attributionUrl: 'https://example.test/license' },
    routes: { webFetch: false, independentProxy: true },
    execution: { files: false, processes: 'missing', ssh: { connections: 0, pathProtectedConnections: 0 } } }
  mount({ get: async () => ({ ok: true, value }), configure: vi.fn() })
  fireEvent.click(await screen.findByText(en['target.execution.more']))
  expect(await screen.findByText(en['target.state.enabled'])).toBeTruthy()
  expect(screen.getAllByText(en['target.route.missing'])).toHaveLength(2)
  expect(screen.getByText(en['target.execution.sshMissing'])).toBeTruthy()
  expect(screen.getByText(en['target.country.ready'])).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Fixture data' }).getAttribute('href')).toBe('https://example.test/license')
  expect(screen.getByText(en['target.routesRequired'])).toBeTruthy()
  expect(screen.queryByRole('button', { name: en['target.save'] })).toBeNull()
})

it('lists a test-environment rule without a protection level', async () => {
  const rule: TargetRule = { id: 'staging' as TargetRuleId, name: 'Staging server', kind: 'server', environment: 'test',
    protection: 'audit', match: 'domain', address: 'staging.example.test', enabled: true }
  const value = snapshot()
  value.snapshot.preferences = { mainlandEnabled: false, rules: [rule] }
  mount({ get: async () => ({ ok: true, value }), configure: vi.fn() })
  await screen.findByText('Staging server')
  expect(screen.getByText(en['target.environment.test'])).toBeTruthy()
  expect(screen.queryByText(en['target.protection'])).toBeNull()
  expect(screen.queryByText(en['target.disabled'])).toBeNull()
})

it('keeps a rule out of the draft while it has no usable selector', async () => {
  mount({ get: async () => ({ ok: true, value: snapshot() }), configure: vi.fn() })
  fireEvent.click(await screen.findByRole('button', { name: en['target.add'] }))
  const editor = within(screen.getByRole('dialog', { name: en['target.add'] }))
  const apply = editor.getByRole<HTMLButtonElement>('button', { name: en['target.apply'] })
  expect(apply.disabled).toBe(true)
  fireEvent.change(editor.getByLabelText(en['target.name']), { target: { value: 'Protected path' } })
  fireEvent.click(editor.getByRole('button', { name: en['target.match'] }))
  fireEvent.click(await screen.findByRole('menuitem', { name: en['target.match.path'] }))
  expect(editor.queryByLabelText(en['target.port'])).toBeNull()
  fireEvent.change(editor.getByLabelText(en['target.address']), { target: { value: '/srv/protected' } })
  expect(apply.disabled).toBe(false)
  fireEvent.click(editor.getByRole('button', { name: en['target.kind'] }))
  fireEvent.click(await screen.findByRole('menuitem', { name: en['target.kind.domain'] }))
  expect(apply.disabled).toBe(true)
  fireEvent.click(editor.getByRole('button', { name: en['target.match'] }))
  fireEvent.click(await screen.findByRole('menuitem', { name: en['target.match.host'] }))
  fireEvent.change(editor.getByLabelText(en['target.address']), { target: { value: '' } })
  expect(apply.disabled).toBe(true)
  fireEvent.change(editor.getByLabelText(en['target.address']), { target: { value: 'example.test' } })
  expect(apply.disabled).toBe(false)
  fireEvent.change(editor.getByLabelText(en['target.port']), { target: { value: '70000' } })
  expect(apply.disabled).toBe(true)
  fireEvent.change(editor.getByLabelText(en['target.port']), { target: { value: '443' } })
  expect(apply.disabled).toBe(false)
  fireEvent.click(editor.getByRole('button', { name: en['target.environment'] }))
  fireEvent.click(await screen.findByRole('menuitem', { name: en['target.environment.test'] }))
  expect(editor.queryByText(en['target.protection'])).toBeNull()
  expect(apply.disabled).toBe(false)
  fireEvent.click(apply)
  expect(screen.getByText(`${en['target.match.host']} · example.test:443`)).toBeTruthy()
  expect(screen.getByText(en['target.environment.test'])).toBeTruthy()
})

it('shows the protection state as unavailable when an older Host reports none', async () => {
  const { protection: _protection, ...value } = snapshot()
  mount({ get: async () => ({ ok: true, value }), configure: vi.fn() })
  expect(await screen.findByText(en['target.state.unavailable'])).toBeTruthy()
})

it.each([
  ['gateway/definition-unavailable', () => new RemoteError('gateway/definition-unavailable', 'refused', { endpoint: 'fixture' }), 'notMounted'],
  ['remote-access/denied', () => new RemoteError('remote-access/denied', 'refused',
    { action: 'targetProtectionSettings/get', reason: 'no-allow' }), 'denied'],
  ['target-protection/invalid', () => new RemoteError('target-protection/invalid', 'refused', {}), 'invalid'],
  ['target-protection/unavailable', () => new RemoteError('target-protection/unavailable', 'refused', {}), 'unavailable'],
  ['gateway/cancelled', () => new RemoteError('gateway/cancelled', 'refused', {}), 'failed'],
] as const)('names a rule read the Host refuses with %s', async (_case, refused, failure) => {
  const controller = new TargetSettingsController({ get: async () => ({ ok: false, error: refused() }), configure: vi.fn(),
    updateCountry: vi.fn() })
  try {
    controller.load()
    await waitFor(() => { expect(controller.state.getSnapshot()).toMatchObject({ failure, loading: false, value: null }) })
  } finally { controller.dispose() }
})

it('refuses a read, a save and a country check while another request runs', async () => {
  const writing = Promise.withResolvers<RemoteResult<TargetProtectionSettingsState>>()
  const remote = { get: vi.fn<TargetSettingsRemote['get']>(async () => ({ ok: true, value: snapshot() })),
    configure: vi.fn<TargetSettingsRemote['configure']>(() => writing.promise),
    updateCountry: vi.fn<TargetSettingsRemote['updateCountry']>(async () => ({ ok: true, value: snapshot(4) })) }
  const controller = new TargetSettingsController(remote)
  try {
    const saving = controller.save({ expectedRevision: 4, preferences: { mainlandEnabled: true, rules: [] } })
    controller.load()
    controller.updateCountry()
    expect(remote.get).not.toHaveBeenCalled()
    expect(remote.updateCountry).not.toHaveBeenCalled()
    writing.resolve({ ok: true, value: snapshot(5) })
    expect(await saving).toBe(true)
    controller.updateCountry()
    expect(await controller.save({ expectedRevision: 5, preferences: { mainlandEnabled: false, rules: [] } })).toBe(false)
    expect(remote.configure).toHaveBeenCalledOnce()
  } finally { controller.dispose() }
})

it.each(['settles', 'is superseded'] as const)('reports a rule read that rejects after it %s', async (kind) => {
  const reading = Promise.withResolvers<RemoteResult<TargetProtectionSettingsState>>()
  const controller = new TargetSettingsController({ get: () => reading.promise, configure: vi.fn(), updateCountry: vi.fn() })
  try {
    controller.load()
    if (kind === 'is superseded') {
      controller.reset()
      await waitFor(() => { expect(controller.state.getSnapshot().generation).toBe(1) })
    }
    reading.reject(new Error('connection closed'))
    await waitFor(() => { expect(controller.state.getSnapshot()).toMatchObject({ failure: 'failed', loading: false, value: null }) })
  } finally { controller.dispose() }
})
