// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { responsiveHooks, allowAllAccess, bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { en } from '../src/client/locales.ts'
import {
  ReverseMaterials, SecurityMaterials, WritingMaterials, type ModeMaterialsProps,
} from '../src/client/ModeMaterials.tsx'
import type { MandateSnapshot, MaterialsState } from '../src/client/contract.ts'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {
  CaseCollectionView, CaseSummary, DossierCaseView, DossierInventory, StoryListing,
} from '@deepseek-ai/dsh-api-mode-dossiers/types'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'clipboard')
})

const t = makeTranslate(en)

const EMPTY: CaseCollectionView = { cases: [], broken: [], truncated: false }
const NO_MATERIALS: StoryListing = { entries: [], unregistered: [], selected: [] }

function unusedHook(): never {
  throw new Error('this surface does not read that global source')
}

/** Inventory with the given collections, in the order the Host reports them. */
function inventory(overrides: Partial<DossierInventory> = {}): DossierInventory {
  return {
    workspace: { workspaceId: 'w1', title: 'Novel', path: '/work/novel' },
    security: EMPTY,
    reverse: EMPTY,
    writing: NO_MATERIALS,
    tools: [],
    ...overrides,
  }
}

/** One case document the Host would return. */
function caseView(overrides: Partial<DossierCaseView> = {}): DossierCaseView {
  return {
    slug: 'acme',
    kind: 'security',
    version: 'v1',
    extraKeys: [],
    document: {
      version: 1,
      kind: 'security',
      slug: 'acme',
      objective: 'Assess acme',
      createdAt: 'c',
      updatedAt: 'u',
      targets: [{ id: 'T-0001', value: '10.0.0.5', label: 'web01', note: '', addedAt: 'a' }],
      evidence: [],
      findings: [],
      notes: [],
    },
    ...overrides,
  }
}

/** The one case summary the case-workbench tests list. */
const LISTED_CASE: CaseSummary = {
  slug: 'acme',
  kind: 'security',
  objective: 'Assess acme',
  createdAt: 'c',
  updatedAt: 'u',
  targets: 1,
  evidence: 0,
  findings: 0,
  notes: 0,
  extraKeys: [],
}

/** Inventory whose Security collection lists {@link LISTED_CASE}, optionally truncated. */
function listedSecurity(truncated = false): DossierInventory {
  return inventory({ security: { cases: [LISTED_CASE], broken: [], truncated } })
}

/** One opened case that already holds a single evidence entry. */
function caseWithEvidence(): DossierCaseView {
  return caseView({
    document: {
      version: 1,
      kind: 'security',
      slug: 'acme',
      objective: 'Assess acme',
      createdAt: 'c',
      updatedAt: 'u',
      targets: [],
      evidence: [{ id: 'E-0001', kind: 'note', ref: 'notes/login.md', note: '', addedAt: 'a' }],
      findings: [],
      notes: [],
    },
  })
}

interface Surface {
  readonly props: ModeMaterialsProps
  readonly operations: Record<string, ReturnType<typeof vi.fn>>
}

/** Mandate namespace state of a deployment that never composed the owner. */
const UNSERVED_MANDATE: MandateSnapshot = { status: 'unavailable', value: undefined, writable: false }

/** Build one panel's props with the actions a test asserts on. */
function surface(
  modeId: string | undefined,
  loaded: DossierInventory | undefined,
  workspaceId: string | null = 'w1',
  mandate: MandateSnapshot = UNSERVED_MANDATE,
): Surface {
  const store = createSnapshotStore<MaterialsState>({
    workspaceId: workspaceId ?? undefined, phase: 'ready', inventory: loaded, error: undefined,
  })
  const mandateStore = createSnapshotStore<MandateSnapshot>(mandate)
  const operations = {
    load: vi.fn(async () => {}),
    readCase: vi.fn(async () => caseView()),
    mutateCase: vi.fn(async () => caseView()),
    createCase: vi.fn(async () => caseView()),
    deleteCase: vi.fn(async () => ({ slug: 'acme' })),
    renderReport: vi.fn(async () => ({ markdown: '# report' })),
    readStory: vi.fn(async () => ({
      path: 'story/style/voice.md', title: 'Voice', section: 'style' as const, version: 'v1', markdown: 'line one',
    })),
    writeStory: vi.fn(async () => ({
      path: 'story/style/voice.md', title: 'Voice', section: 'style' as const, version: 'v2', markdown: 'line one',
    })),
    createStory: vi.fn(async () => ({
      path: 'story/style/new.md', title: 'New', section: 'style' as const, version: 'v1', markdown: '',
    })),
    adoptStory: vi.fn(async () => inventory()),
    removeStory: vi.fn(async () => ({ selected: [] })),
    selectStory: vi.fn(async () => ({ selected: [] })),
    inspectSample: vi.fn(async () => ({
      path: 'samples/toy.bin', bytes: 4, sha256: 'abc123', magic: '7f 45', formats: ['elf'],
      entropy: 1.5, strings: ['ELF'], stringsTruncated: false,
    })),
    createWorkspace: vi.fn(async () => 'w2'),
    pickDirectory: vi.fn(async () => '/work/other'),
    openMemory: vi.fn(),
    draftCaseNote: vi.fn(),
    setMandate: vi.fn(async () => true),
  }
  const workspaceSnapshot: WorkspaceSnapshot = {
    items: [{
      workspaceId: 'w1' as WorkspaceSnapshot['items'][number]['workspaceId'],
      defaultEnvironmentId: 'env' as WorkspaceSnapshot['items'][number]['defaultEnvironmentId'],
      path: '/work/novel', title: 'Novel', sessionIds: [], createdAt: 'c', updatedAt: 'u',
    }],
    archivedSessionIds: [],
    pinnedSessionIds: [],
    state: 'idle',
    phase: 'ready',
    error: null,
  }
  const props: ModeMaterialsProps = {
    modeId,
    ...operations,
    useMaterials: bindSnapshotSelector(store),
    useMandate: bindSnapshotSelector(mandateStore),
    useWorkspaces: selector => selector(workspaceSnapshot),
    usePanelInfo: unusedHook,
    useSessions: unusedHook,
    useSessionStatus: unusedHook,
    useSessionRetainInfo: unusedHook,
    useResource: unusedHook,
    useContextMenu: unusedHook,
    ...responsiveHooks(),
    ...allowAllAccess,
    useDocumentPortal: unusedHook, useDocumentViewport: unusedHook, useTheme: unusedHook, useMediaQuery: unusedHook, useMobile: unusedHook,
    t,
  }
  return { props, operations }
}

it('opens memory with the configured mode and selected workspace', () => {
  const { props, operations } = surface('reverse', inventory(), 'w1')
  render(<ReverseMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en['memory.manage'] }))
  expect(operations.openMemory).toHaveBeenCalledWith('reverse', 'w1')
})

it('renders only the panel of the selected mode', () => {
  const loaded = inventory({ security: { cases: [{ slug: 'acme', kind: 'security', objective: 'Assess', createdAt: 'c', updatedAt: 'u', targets: 1, evidence: 0, findings: 0, notes: 0, extraKeys: [] }], broken: [], truncated: false } })
  const { props } = surface('reverse', loaded)
  const { container } = render(<SecurityMaterials {...props} />)
  expect(container.textContent).toBe('')
})

it('lists workspaces and cases, then opens one ledger', async () => {
  const loaded = inventory({
    security: {
      cases: [{ slug: 'acme', kind: 'security', objective: 'Assess acme', createdAt: 'c', updatedAt: 'u', targets: 1, evidence: 0, findings: 0, notes: 0, extraKeys: [] }],
      broken: [],
      truncated: false,
    },
  })
  const { props, operations } = surface('security', loaded)
  render(<SecurityMaterials {...props} />)
  expect(screen.getByText('Novel')).toBeTruthy()
  expect(screen.getByText('/work/novel')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Assess acme/ }))
  await waitFor(() => { expect(operations.readCase).toHaveBeenCalledWith({ workspaceId: 'w1', kind: 'security', slug: 'acme' }) })
  expect(await screen.findByText('10.0.0.5')).toBeTruthy()
  // Opening a case seeds the objective field from the document it just read.
  expect(await screen.findByDisplayValue('Assess acme')).toBeTruthy()
})

it('reports a corrupt ledger beside the usable ones', () => {
  const loaded = inventory({
    security: { cases: [], broken: [{ slug: 'bad', problem: { code: 'corrupt', detail: 'not valid JSON' } }], truncated: false },
  })
  const { props } = surface('security', loaded)
  render(<SecurityMaterials {...props} />)
  expect(screen.getByRole('alert').textContent).toContain('bad')
  expect(screen.getByRole('alert').textContent).toContain(en['problem.corrupt'])
})

it('says what deletion of a writing record keeps', async () => {
  const listing: StoryListing = {
    entries: [{
      path: 'story/style/voice.md', title: 'Voice', section: 'style', selected: true, registered: true, missing: false, bytes: 12,
    }],
    unregistered: [],
    selected: ['story/style/voice.md'],
  }
  const { props, operations } = surface('writing', inventory({ writing: listing }))
  render(<WritingMaterials {...props} />)
  const row = document.querySelector<HTMLElement>('[data-material-path="story/style/voice.md"]')
  if (row === null) throw new Error('material row missing')
  fireEvent.click(within(row).getByRole('button', { name: en.delete }))
  expect(await screen.findByText(en['writing.deleteTitle'])).toBeTruthy()
  expect(screen.getByText(en['writing.deleteBody'].replace('{path}', 'story/style/voice.md'))).toBeTruthy()
  const dialog = screen.getByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: en.delete }))
  await waitFor(() => { expect(operations.removeStory).toHaveBeenCalledWith({ workspaceId: 'w1' as WorkspaceSnapshot['items'][number]['workspaceId'], path: 'story/style/voice.md' }) })
})

it('keeps typed text when the save conflicts', async () => {
  const listing: StoryListing = {
    entries: [{
      path: 'story/style/voice.md', title: 'Voice', section: 'style', selected: false, registered: true, missing: false, bytes: 12,
    }],
    unregistered: [],
    selected: [],
  }
  const { props, operations } = surface('writing', inventory({ writing: listing }))
  operations.writeStory?.mockRejectedValue(Object.assign(new Error('changed'), { code: 'mode-dossier/conflict' }))
  render(<WritingMaterials {...props} />)
  const row = document.querySelector<HTMLElement>('[data-material-path="story/style/voice.md"]')
  if (row === null) throw new Error('material row missing')
  fireEvent.click(within(row).getByRole('button', { name: en.edit }))
  const editor = await screen.findByDisplayValue('line one')
  fireEvent.change(editor, { target: { value: 'my new line' } })
  fireEvent.click(screen.getByRole('button', { name: en.save }))
  // The panel and the dialog both report the conflict; the typed text stays.
  expect((await screen.findAllByText(en.conflict)).length).toBeGreaterThan(0)
  expect(screen.getByDisplayValue('my new line')).toBeTruthy()
})

it('toggles the writing selection through the Host', async () => {
  const listing: StoryListing = {
    entries: [{
      path: 'story/style/voice.md', title: 'Voice', section: 'style', selected: true, registered: true, missing: false, bytes: 12,
    }],
    unregistered: [],
    selected: ['story/style/voice.md'],
  }
  const { props, operations } = surface('writing', inventory({ writing: listing }))
  render(<WritingMaterials {...props} />)
  fireEvent.click(screen.getByRole('checkbox', { name: en['writing.select'] }))
  await waitFor(() => {
    expect(operations.selectStory).toHaveBeenCalledWith({ workspaceId: 'w1', selected: [] })
  })
})

it('reports unconnected reverse tools and inventories a sample', async () => {
  const loaded = inventory({
    tools: [
      { id: 'ghidra-mcp', name: 'Ghidra (GhidraMCP)', kind: 'external', available: false, detail: 'No Ghidra connector is configured for this Host.' },
    ],
  })
  const { props, operations } = surface('reverse', loaded)
  render(<ReverseMaterials {...props} />)
  expect(screen.getByText(en['reverse.toolUnavailable'])).toBeTruthy()
  fireEvent.change(screen.getByLabelText(en['reverse.samplePath']), { target: { value: 'samples/toy.bin' } })
  fireEvent.click(screen.getByRole('button', { name: en['reverse.inspect'] }))
  await waitFor(() => { expect(operations.inspectSample).toHaveBeenCalledWith({ workspaceId: 'w1' as WorkspaceSnapshot['items'][number]['workspaceId'], path: 'samples/toy.bin' }) })
  expect(await screen.findByText('abc123')).toBeTruthy()
  expect(screen.getByText('elf')).toBeTruthy()
})

it('reads a material and switches the reader between rendered and source', async () => {
  const listing: StoryListing = {
    entries: [{
      path: 'story/style/voice.md', title: 'Voice', section: 'style', selected: false, registered: true, missing: false, bytes: 12,
    }],
    unregistered: [],
    selected: [],
  }
  const { props, operations } = surface('writing', inventory({ writing: listing }))
  render(<WritingMaterials {...props} />)
  const row = document.querySelector<HTMLElement>('[data-material-path="story/style/voice.md"]')
  if (row === null) throw new Error('material row missing')
  fireEvent.click(within(row).getByRole('button', { name: /Voice/ }))
  await waitFor(() => {
    expect(operations.readStory).toHaveBeenCalledWith({ workspaceId: 'w1', path: 'story/style/voice.md' })
  })
  const reader = await screen.findByRole('dialog')
  expect((await within(reader).findByText('line one')).tagName).toBe('P')
  fireEvent.click(within(reader).getByRole('tab', { name: en['writing.source'] }))
  expect(within(reader).getByText('line one').tagName).toBe('PRE')
  fireEvent.click(within(reader).getByRole('tab', { name: en['writing.rendered'] }))
  expect(within(reader).getByText('line one').tagName).toBe('P')
})

it('edits the document the reader already loaded', async () => {
  const listing: StoryListing = {
    entries: [{
      path: 'story/style/voice.md', title: 'Voice', section: 'style', selected: false, registered: true, missing: false, bytes: 12,
    }],
    unregistered: [],
    selected: [],
  }
  const { props, operations } = surface('writing', inventory({ writing: listing }))
  render(<WritingMaterials {...props} />)
  const row = document.querySelector<HTMLElement>('[data-material-path="story/style/voice.md"]')
  if (row === null) throw new Error('material row missing')
  fireEvent.click(within(row).getByRole('button', { name: /Voice/ }))
  const reader = await screen.findByRole('dialog')
  fireEvent.click(within(reader).getByRole('button', { name: en.edit }))
  expect(await screen.findByDisplayValue('line one')).toBeTruthy()
  expect(operations.readStory).toHaveBeenCalledOnce()
})

it('previews and splits the body it edits, and marks unsaved text', async () => {
  const listing: StoryListing = {
    entries: [{
      path: 'story/style/voice.md', title: 'Voice', section: 'style', selected: false, registered: true, missing: false, bytes: 12,
    }],
    unregistered: [],
    selected: [],
  }
  const { props } = surface('writing', inventory({ writing: listing }))
  render(<WritingMaterials {...props} />)
  const row = document.querySelector<HTMLElement>('[data-material-path="story/style/voice.md"]')
  if (row === null) throw new Error('material row missing')
  fireEvent.click(within(row).getByRole('button', { name: en.edit }))
  const textarea = await screen.findByDisplayValue('line one')
  fireEvent.change(textarea, { target: { value: '# Title' } })
  expect(screen.getByText(en.unsaved)).toBeTruthy()
  const dialog = screen.getByRole('dialog')
  fireEvent.click(within(dialog).getByRole('tab', { name: en['writing.preview'] }))
  expect(within(dialog).getByRole('heading', { name: 'Title' })).toBeTruthy()
  expect(within(dialog).queryByDisplayValue('# Title')).toBeNull()
  fireEvent.click(within(dialog).getByRole('tab', { name: en['writing.split'] }))
  expect(within(dialog).getByDisplayValue('# Title')).toBeTruthy()
  expect(within(dialog).getByRole('heading', { name: 'Title' })).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('tab', { name: en.edit }))
  expect(within(dialog).queryByRole('heading', { name: 'Title' })).toBeNull()
})

it('selects every usable material of a section at once', async () => {
  const listing: StoryListing = {
    entries: [
      { path: 'story/style/voice.md', title: 'Voice', section: 'style', selected: true, registered: true, missing: false, bytes: 12 },
      { path: 'story/style/tone.md', title: 'Tone', section: 'style', selected: false, registered: true, missing: false, bytes: 8 },
    ],
    unregistered: [],
    selected: ['story/style/voice.md'],
  }
  const { props, operations } = surface('writing', inventory({ writing: listing }))
  render(<WritingMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en['writing.useAll'] }))
  await waitFor(() => {
    expect(operations.selectStory).toHaveBeenCalledWith({
      workspaceId: 'w1', selected: ['story/style/voice.md', 'story/style/tone.md'],
    })
  })
})

it('clears a section whose materials are all in use', async () => {
  const listing: StoryListing = {
    entries: [
      { path: 'story/style/voice.md', title: 'Voice', section: 'style', selected: true, registered: true, missing: false, bytes: 12 },
      { path: 'story/style/tone.md', title: 'Tone', section: 'style', selected: true, registered: true, missing: false, bytes: 8 },
    ],
    unregistered: [],
    selected: ['story/style/voice.md', 'story/style/tone.md'],
  }
  const { props, operations } = surface('writing', inventory({ writing: listing }))
  render(<WritingMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en['writing.stopAll'] }))
  await waitFor(() => { expect(operations.selectStory).toHaveBeenCalledWith({ workspaceId: 'w1', selected: [] }) })
})

it('creates a material from an empty section with that section preselected', async () => {
  const { props, operations } = surface('writing', inventory())
  render(<WritingMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en['writing.newBible'] }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText('story/bible/')).toBeTruthy()
  fireEvent.change(within(dialog).getByLabelText(en['writing.name']), { target: { value: 'cast' } })
  expect(within(dialog).getByText('story/bible/cast.md')).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('tab', { name: en['writing.preview'] }))
  expect(within(dialog).getByText(en['writing.emptyBody'])).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('tab', { name: en.edit }))
  fireEvent.change(within(dialog).getByLabelText(en['writing.content']), { target: { value: '# Cast' } })
  fireEvent.click(within(dialog).getByRole('button', { name: en.save }))
  await waitFor(() => {
    expect(operations.createStory).toHaveBeenCalledWith({
      workspaceId: 'w1', section: 'bible', name: 'cast', title: '', markdown: '# Cast',
    })
  })
})

it('keeps a missing material out of the selection and says why', () => {
  const listing: StoryListing = {
    entries: [{
      path: 'story/bible/cast.md', title: 'Cast', section: 'bible', selected: false, registered: true, missing: true,
    }],
    unregistered: [],
    selected: [],
  }
  const { props } = surface('writing', inventory({ writing: listing }))
  render(<WritingMaterials {...props} />)
  const row = document.querySelector<HTMLElement>('[data-material-path="story/bible/cast.md"]')
  if (row === null) throw new Error('material row missing')
  const box = within(row).getByRole('checkbox', { name: en['writing.select'] })
  expect(box.hasAttribute('disabled')).toBe(true)
  expect(box.closest('label')?.getAttribute('title')).toBe(en['writing.missingHint'])
  expect(within(row).getByRole('button', { name: /Cast/ }).hasAttribute('disabled')).toBe(true)
  expect(screen.getByText(en['writing.missing'])).toBeTruthy()
  // A section with nothing usable offers no group control.
  expect(screen.queryByRole('button', { name: en['writing.useAll'] })).toBeNull()
})

it('adopts a document the registry does not record yet', async () => {
  const listing: StoryListing = {
    entries: [],
    unregistered: [{
      path: 'story/bible/cast.md', title: 'Cast', section: 'bible', selected: false, registered: false, missing: false,
    }],
    selected: [],
  }
  const { props, operations } = surface('writing', inventory({ writing: listing }))
  render(<WritingMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en['writing.adopt'] }))
  await waitFor(() => {
    expect(operations.adoptStory).toHaveBeenCalledWith({ workspaceId: 'w1', path: 'story/bible/cast.md' })
  })
})

it('offers no material actions before a workspace is selected', () => {
  const { props } = surface('writing', inventory(), null)
  render(<WritingMaterials {...props} />)
  expect(screen.getByRole('button', { name: en['writing.new'] }).hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('button', { name: en['writing.newStyle'] }).hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('button', { name: en['writing.newBible'] }).hasAttribute('disabled')).toBe(true)
})

it('says when a directory lists only its first cases', () => {
  const { props } = surface('security', listedSecurity(true))
  render(<SecurityMaterials {...props} />)
  expect(screen.getByText(en['security.truncated'].replace('{count}', '1'))).toBeTruthy()
})

it('refuses a case name the Host would not accept', async () => {
  const { props, operations } = surface('security', inventory())
  render(<SecurityMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: en['security.new'] }))
  const dialog = screen.getByRole('dialog')
  const create = within(dialog).getByRole('button', { name: en['security.create'] })
  expect(create.hasAttribute('disabled')).toBe(true)
  const slug = within(dialog).getByLabelText(en['security.slug'])
  fireEvent.change(slug, { target: { value: 'bad name' } })
  expect(within(dialog).getByRole('alert').textContent).toBe(en['security.slugInvalid'])
  fireEvent.change(slug, { target: { value: '..' } })
  expect(within(dialog).getByRole('alert').textContent).toBe(en['security.slugInvalid'])
  fireEvent.change(slug, { target: { value: ' acme-2 ' } })
  expect(within(dialog).queryByRole('alert')).toBeNull()
  expect(create.hasAttribute('disabled')).toBe(false)
  fireEvent.click(create)
  await waitFor(() => {
    expect(operations.createCase).toHaveBeenCalledWith({
      workspaceId: 'w1', kind: 'security', slug: 'acme-2', objective: '',
    })
  })
})

it('removes an open case and says what stays in its directory', async () => {
  const { props, operations } = surface('security', listedSecurity())
  render(<SecurityMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Assess acme/ }))
  await screen.findByDisplayValue('Assess acme')
  fireEvent.click(screen.getByRole('button', { name: en['security.deleteCase'] }))
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText(en['security.deleteCaseBody'].replace('{slug}', 'acme'))).toBeTruthy()
  fireEvent.click(within(dialog).getByRole('button', { name: en.delete }))
  await waitFor(() => {
    expect(operations.deleteCase).toHaveBeenCalledWith({
      workspaceId: 'w1', kind: 'security', slug: 'acme', expectedVersion: 'v1',
    })
  })
  await waitFor(() => { expect(operations.load).toHaveBeenCalledWith('w1') })
  expect(await screen.findByRole('button', { name: /Assess acme/ })).toBeTruthy()
})

it('keeps the case open when its removal is refused', async () => {
  const { props, operations } = surface('security', listedSecurity())
  operations.deleteCase?.mockRejectedValue(Object.assign(new Error('changed'), { code: 'mode-dossier/conflict' }))
  render(<SecurityMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Assess acme/ }))
  await screen.findByDisplayValue('Assess acme')
  fireEvent.click(screen.getByRole('button', { name: en['security.deleteCase'] }))
  const dialog = screen.getByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: en.delete }))
  expect((await screen.findAllByText(en.conflict)).length).toBeGreaterThan(0)
  expect(screen.getByDisplayValue('Assess acme')).toBeTruthy()
})

it('reloads the stored case after a conflict and keeps the typed objective', async () => {
  const { props, operations } = surface('security', listedSecurity())
  operations.mutateCase?.mockRejectedValueOnce(Object.assign(new Error('changed'), { code: 'mode-dossier/conflict' }))
  render(<SecurityMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Assess acme/ }))
  const objective = await screen.findByDisplayValue('Assess acme')
  fireEvent.change(objective, { target: { value: 'Assess acme again' } })
  fireEvent.click(screen.getByRole('button', { name: en.save }))
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain(en.conflict)
  fireEvent.click(within(alert).getByRole('button', { name: en.reload }))
  await waitFor(() => { expect(operations.readCase).toHaveBeenCalledTimes(2) })
  expect(screen.getByDisplayValue('Assess acme again')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
})

it('clears a failed open without reading the case again', async () => {
  const { props, operations } = surface('security', listedSecurity())
  operations.readCase?.mockRejectedValueOnce(new Error('gone'))
  render(<SecurityMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Assess acme/ }))
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('gone')
  fireEvent.click(within(alert).getByRole('button', { name: en.reload }))
  await waitFor(() => { expect(screen.queryByRole('alert')).toBeNull() })
  expect(operations.readCase).toHaveBeenCalledOnce()
})

it('picks the evidence a finding cites instead of typing ids', async () => {
  const { props, operations } = surface('security', listedSecurity())
  operations.readCase?.mockResolvedValue(caseWithEvidence())
  render(<SecurityMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Assess acme/ }))
  const adds = await screen.findAllByRole('button', { name: en.add })
  const findingsAdd = adds[2]
  if (findingsAdd === undefined) throw new Error('findings group missing')
  fireEvent.click(findingsAdd)
  const dialog = await screen.findByRole('dialog')
  const pick = (): HTMLElement => within(dialog).getByRole('button', { name: 'E-0001 · notes/login.md' })
  expect(pick().getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(pick())
  expect(pick().getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(pick())
  expect(pick().getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(pick())
  fireEvent.click(within(dialog).getByRole('button', { name: en.save }))
  await waitFor(() => {
    expect(operations.mutateCase).toHaveBeenCalledWith({
      workspaceId: 'w1',
      kind: 'security',
      slug: 'acme',
      expectedVersion: 'v1',
      mutation: {
        op: 'append',
        collection: 'findings',
        record: { title: '', severity: 'info', target: '', cvss: '', evidence: ['E-0001'], note: '', status: 'open' },
      },
    })
  })
})

it('tells the finding editor to add evidence before citing it', async () => {
  const { props } = surface('security', listedSecurity())
  render(<SecurityMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Assess acme/ }))
  const adds = await screen.findAllByRole('button', { name: en.add })
  const findingsAdd = adds[2]
  if (findingsAdd === undefined) throw new Error('findings group missing')
  fireEvent.click(findingsAdd)
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText(en['record.evidenceNone'])).toBeTruthy()
  expect(within(dialog).getByText(en['record.evidenceHint'])).toBeTruthy()
})

it('copies the rendered report, then offers to copy it again', async () => {
  const writeText = vi.fn(async () => {})
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  const { props } = surface('security', listedSecurity())
  render(<SecurityMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Assess acme/ }))
  await screen.findByDisplayValue('Assess acme')
  fireEvent.click(screen.getByRole('button', { name: en['security.report'] }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: en['security.copyReport'] }))
  await waitFor(() => { expect(writeText).toHaveBeenCalledWith('# report') })
  expect(await within(dialog).findByRole('button', { name: en['security.copied'] })).toBeTruthy()
  // The dialog frame and its footer both offer a Close control.
  const closes = within(dialog).getAllByRole('button', { name: en.close })
  fireEvent.click(closes[closes.length - 1] as HTMLElement)
  fireEvent.click(screen.getByRole('button', { name: en['security.report'] }))
  const again = await screen.findByRole('dialog')
  expect(within(again).getByRole('button', { name: en['security.copyReport'] })).toBeTruthy()
})

it('reports a clipboard that refuses the report', async () => {
  const writeText = vi.fn(async () => { throw new Error('denied') })
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  const { props } = surface('security', listedSecurity())
  render(<SecurityMaterials {...props} />)
  fireEvent.click(screen.getByRole('button', { name: /Assess acme/ }))
  await screen.findByDisplayValue('Assess acme')
  fireEvent.click(screen.getByRole('button', { name: en['security.report'] }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.click(within(dialog).getByRole('button', { name: en['security.copyReport'] }))
  const alert = await screen.findByRole('alert')
  expect(alert.textContent).toContain('denied')
})

it('renders the mandate switches only inside the modes that own them', () => {
  const served: MandateSnapshot = {
    status: 'ready',
    value: { reaTools: false, seepKnowledge: true, payloadsKnowledge: false },
    writable: true,
  }
  const reverse = surface('reverse', inventory(), 'w1', served)
  const reverseView = render(<ReverseMaterials {...reverse.props} />)
  const reverseSwitches = within(reverseView.container).getAllByRole('switch')
  expect(reverseSwitches.map(node => node.getAttribute('aria-label'))).toEqual([
    en['mandate.reaTools'], en['mandate.seepKnowledge'],
  ])
  expect(within(reverseView.container).getByRole('switch', { name: en['mandate.seepKnowledge'] })
    .getAttribute('aria-checked')).toBe('true')
  reverseView.unmount()

  const security = surface('security', inventory(), 'w1', served)
  const securityView = render(<SecurityMaterials {...security.props} />)
  expect(within(securityView.container).getAllByRole('switch')
    .map(node => node.getAttribute('aria-label'))).toEqual([en['mandate.payloadsKnowledge']])
  securityView.unmount()

  const writing = surface('writing', inventory(), 'w1', served)
  const writingView = render(<WritingMaterials {...writing.props} />)
  expect(within(writingView.container).queryByRole('switch')).toBeNull()
})

it('writes one mandate switch through the Host settings namespace', async () => {
  const served: MandateSnapshot = {
    status: 'ready',
    value: { reaTools: false, seepKnowledge: false, payloadsKnowledge: false },
    writable: true,
  }
  const { props, operations } = surface('reverse', inventory(), 'w1', served)
  render(<ReverseMaterials {...props} />)
  fireEvent.click(screen.getByRole('switch', { name: en['mandate.reaTools'] }))
  await waitFor(() => { expect(operations.setMandate).toHaveBeenCalledWith('reaTools', true) })
})

it('shows no mandate switches while the namespace is unserved', () => {
  const { props } = surface('reverse', inventory())
  const view = render(<ReverseMaterials {...props} />)
  expect(within(view.container).queryByRole('switch')).toBeNull()
  expect(within(view.container).queryByText(en['mandate.title'])).toBeNull()
})
