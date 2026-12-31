# Plugin Configuration Forms

English | [中文](settings.zh.md)

The [settings service](../../packages/settings/settings/README.md) projects volatile Config fields from active profile entries. The [configuration editor](../../packages/boot/config-editor/README.md) persists edits through Cordis patches. Business consumers read `.get()` on their own Config references.

## Identity and values

A form namespace is the local id of a uniquely addressed entry in the active profile. Multiple plugin instances have separate forms when their entry ids differ. Ordinary fields are excluded. Descriptors carry resolved values, inherited values, explicit profile overrides, and an optimistic revision.

## Edits

`update` merges submitted fields. `replace` resets live fields to inherited configuration before applying submitted fields. `mutate` addresses individual paths, preserving secrets absent from a client response. Every write validates the complete Config and refuses stale revisions before persistence.

`settings/document-updated` invalidates form descriptors after Loader configuration changes. It is a UI notification; consumers use `loader/volatile-update` only when they need to refresh registration facts.

## Model catalog

`ModelCatalog` is the Host-generation model directory returned by `models/catalog`: it carries the deployment default, routable provider ids, successful provider groups, and isolated provider failures. It is not derived from one Session and remains separate from Session projections.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxmemorycontroller--memorycontroller"></a>

### `ctx.memoryController` — `MemoryController`

Host service behind `ctx.remote.memory` (namespace `memory`). Management reads and writes are owner-only because records can span private workspaces.

```ts cordis-catalog
/**
 * Report the exact bounds and the scope values the page may offer.
 * @returns retrieval limits, registered workspaces, and known mode ids.
 */
@Remote('describe') describe(): MemoryDescribeValue

/**
 * Persist the automatic extraction preference under a configuration revision check.
 * @param request - Desired preference and revision the management page read.
 * @returns Updated preference and current extraction outcomes.
 */
@Remote async configureExtraction(request: { enabled: boolean; expectedRevision: number }): Promise<MemoryDescribeValue>

/**
 * Update conversation access or automatic extraction under the revision seen by the owner.
 * @param request - Preference, new value and expected settings revision.
 * @returns The current memory settings and extraction outcomes.
 */
@Remote async configure(request: { preference: 'enabled' | 'autoExtract'; enabled: boolean; expectedRevision: number }): Promise<MemoryDescribeValue>

/**
 * Retry extraction while its source conversation is open and idle.
 * @param sessionId - Source conversation to retry.
 * @returns Updated extraction outcomes.
 */
@Remote async retryExtraction(sessionId: SessionId): Promise<MemoryDescribeValue>

/**
 * List stored records for the management page.
 * @param request - scope, classification, status, and text filters.
 * @returns matching records, most recently updated first.
 */
@Remote('list') async list(request: MemoryListRequest): Promise<MemoryListValue>

/**
 * Save one record from the management page.
 * @param request - classification, text, and scope.
 * @returns the stored record.
 */
@Remote('create') async create(request: MemoryCreateRequest): Promise<MemoryValue>

/**
 * Edit one record under a version check.
 * @param request - identity, expected revision, and replacement fields.
 * @returns the stored record at its new revision.
 * @throws RemoteError `memory/conflict` when another window saved first.
 */
@Remote('update') async update(request: MemoryUpdateRequest): Promise<MemoryValue>

/**
 * Enable or disable retrieval of one record under a version check.
 * @param request - identity, expected revision, and target status.
 * @returns the stored record at its new revision.
 */
@Remote('setStatus') async setStatus(request: MemoryStatusRequest): Promise<MemoryValue>

/**
 * Delete one record permanently.
 * @param request - record identity.
 * @returns whether a record was deleted.
 */
@Remote('deleteRecord') async remove(request: MemoryRemoveRequest): Promise<MemoryRemoveValue>
```

Types: [MemoryCreateRequest](../../packages/api/memory-controller/README.md) · [MemoryDescribeValue](../../packages/api/memory-controller/README.md) · [MemoryListRequest](../../packages/api/memory-controller/README.md) · [MemoryListValue](../../packages/api/memory-controller/README.md) · [MemoryRemoveRequest](../../packages/api/memory-controller/README.md) · [MemoryRemoveValue](../../packages/api/memory-controller/README.md) · [MemoryStatusRequest](../../packages/api/memory-controller/README.md) · [MemoryUpdateRequest](../../packages/api/memory-controller/README.md) · [MemoryValue](../../packages/api/memory-controller/README.md) · [SessionId](core.md)

Source: [`packages/api/memory-controller/src/index.ts`](../../packages/api/memory-controller/src/index.ts)

<a id="ctxmodedossiers--modedossiers"></a>

### `ctx.modeDossiers` — `ModeDossiers`

Host service behind the generated `ctx.remote.modeDossiers` namespace.

```ts cordis-catalog
/**
 * Read REA preferences without starting an external process.
 * @returns Current configuration and revision, or null when this profile has no REA service.
 */
@Remote reaSettings(): { options: ReaOptions; revision: number | null } | null

/**
 * Save executable paths and preferences with optimistic configuration concurrency.
 * @param request - Complete preferences and the revision the editor read.
 */
@Remote async configureRea(request: { options: ReaOptions; expectedRevision: number }): Promise<void>

/**
 * Check a real MCP handshake in a disposable directory, then close the process.
 * @param signal - Owner request cancellation.
 * @returns Server version, discovered tools and configured engine paths.
 */
@Remote async probeRea(signal: AbortSignal): Promise<ReaProbe>

/**
 * Read the workspace's dossier inventory for the settings surface.
 * @param request - selected workspace.
 * @param signal - caller cancellation.
 * @returns case lists, writing materials, tool status, and any reported problem.
 */
@Remote('inventory') async inventory(request: DossierScopeRequest, signal: AbortSignal): Promise<DossierInventory>

/**
 * Open one case ledger.
 * @param request - workspace and case identity.
 * @param signal - caller cancellation.
 * @returns the validated document with its freshness token.
 */
@Remote('readCase') async readCase(request: DossierCaseRequest, signal: AbortSignal): Promise<DossierCaseView>

/**
 * Create one empty case ledger.
 * @param request - workspace, kind, slug, and objective.
 * @param signal - caller cancellation.
 * @returns the created document.
 */
@Remote('createCase') async createCase(request: DossierCaseCreateRequest, signal: AbortSignal): Promise<DossierCaseView>

/**
 * Apply one edit to a case ledger under its version guard.
 * @param request - case identity, expected version, and the edit.
 * @param signal - caller cancellation.
 * @returns the document after the edit.
 */
@Remote('mutateCase') async mutateCase(request: DossierCaseMutationRequest, signal: AbortSignal): Promise<DossierCaseView>

/**
 * Remove one case ledger under its version guard.
 *
 * Only `case.json` is removed: the directory keeps the samples, evidence
 * files, and notes the engagement collected beside it.
 * @param request - case identity and the version the removal was decided against.
 * @param signal - caller cancellation.
 * @returns the removed case's directory name.
 */
@Remote('deleteCase') async deleteCase(request: DossierCaseDeleteRequest, signal: AbortSignal): Promise<{ readonly slug: string }>

/**
 * Render one case ledger's report.
 * @param request - workspace and case identity.
 * @param signal - caller cancellation.
 * @returns the Markdown report the casefile script prints.
 */
@Remote('report') async report(request: DossierCaseRequest, signal: AbortSignal): Promise<DossierReport>

/**
 * Read one writing material.
 * @param request - workspace and material path.
 * @param signal - caller cancellation.
 * @returns the document with its version.
 */
@Remote('readStory') async readStory(request: DossierStoryRequest, signal: AbortSignal): Promise<StoryEntryDocument>

/**
 * Replace one writing material's content.
 * @param request - workspace, path, expected version, and content.
 * @param signal - caller cancellation.
 * @returns the stored document with its new version.
 */
@Remote('writeStory') async writeStory(request: DossierStoryWriteRequest, signal: AbortSignal): Promise<StoryEntryDocument>

/**
 * Create one writing material and register it as selected.
 * @param request - workspace, section, name, title, and initial content.
 * @param signal - caller cancellation.
 * @returns the stored document.
 */
@Remote('createStory') async createStory(request: DossierStoryCreateRequest, signal: AbortSignal): Promise<StoryEntryDocument>

/**
 * Adopt an existing workspace document into the writing registry.
 * @param request - workspace and material path.
 * @param signal - caller cancellation.
 * @returns the listing after adoption.
 */
@Remote('adoptStory') async adoptStory(request: DossierStoryRequest, signal: AbortSignal): Promise<DossierInventory>

/**
 * Remove one material's registry record, keeping its document.
 * @param request - workspace and material path.
 * @param signal - caller cancellation.
 * @returns the selection after removal.
 */
@Remote('removeStory') async removeStory(request: DossierStoryRequest, signal: AbortSignal): Promise<{ readonly selected: readonly string[] }>

/**
 * Replace the selected writing material set.
 * @param request - workspace and the paths writing requests should receive.
 * @param signal - caller cancellation.
 * @returns the stored selection.
 */
@Remote('selectStory') async selectStory(request: DossierSelectionRequest, signal: AbortSignal): Promise<{ readonly selected: readonly string[] }>

/**
 * Inspect one sample without executing it.
 * @param request - workspace and sample path.
 * @param signal - caller cancellation.
 * @returns the recognized format, hashes, entropy, and bounded strings.
 */
@Remote('inspectSample') async inspectSample(request: DossierSampleRequest, signal: AbortSignal): Promise<SampleInspection>
```

Types: [DossierCaseCreateRequest](../../packages/api/mode-dossiers/README.md) · [DossierCaseDeleteRequest](../../packages/api/mode-dossiers/README.md) · [DossierCaseMutationRequest](../../packages/api/mode-dossiers/README.md) · [DossierCaseRequest](../../packages/api/mode-dossiers/README.md) · [DossierCaseView](../../packages/api/mode-dossiers/README.md) · [DossierInventory](../../packages/api/mode-dossiers/README.md) · [DossierReport](../../packages/api/mode-dossiers/README.md) · [DossierSampleRequest](../../packages/api/mode-dossiers/README.md) · [DossierScopeRequest](../../packages/api/mode-dossiers/README.md) · [DossierSelectionRequest](../../packages/api/mode-dossiers/README.md) · [DossierStoryCreateRequest](../../packages/api/mode-dossiers/README.md) · [DossierStoryRequest](../../packages/api/mode-dossiers/README.md) · [DossierStoryWriteRequest](../../packages/api/mode-dossiers/README.md) · [ReaOptions](../../packages/api/mode-dossiers/README.md) · [ReaProbe](../../packages/api/mode-dossiers/README.md) · [SampleInspection](../../packages/api/mode-dossiers/README.md) · [StoryEntryDocument](../../packages/api/mode-dossiers/README.md)

Source: [`packages/api/mode-dossiers/src/index.ts`](../../packages/api/mode-dossiers/src/index.ts)

<a id="ctxmodelcontroller--modelcontroller"></a>

### `ctx.modelController` — `ModelController`

Global model selection API over the LLM registry and the configured Agent default.

```ts cordis-catalog
/**
 * Make the default an account model after login when no provider API key is configured.
 * A saved default naming a listed account model is retained with its reasoning effort.
 * @returns after saving the first available model or retaining the existing default.
 */
@Remote async initializeDefaultModel(): Promise<void>

/**
 * Describe every currently routable model for Host-generation selectors.
 * @returns the deployment default, routable provider IDs, models and failures by provider,
 * and active auxiliary tasks when the auxiliary model service is available.
 */
@Remote catalog(): Promise<ModelCatalog>
```

Source: [`packages/api/settings-controller/src/models.ts`](../../packages/api/settings-controller/src/models.ts)

<a id="ctxsettings--settingsforms"></a>

### `ctx.settings` — `SettingsForms`

Project Config schemas into forms and own optional instance-level UI policy.

```ts cordis-catalog
/** Register the calling plugin instance's page policy without changing its Config.
 * @param presentation Automatic-page policy for this instance; `auto` defaults to true.
 * @param owner Plugin instance the policy belongs to; defaults to the calling fiber.
 * @returns Disposer; register it with the calling plugin's effects.
 * @throws If this instance already has a registered policy.
 */
configure(presentation: { auto?: boolean }, owner: Fiber = this.ctx.fiber): () => void

/** Locate the profile patch for native editing.
 * @returns The existing profile patch path.
 */
prepareDocument(): Promise<string>

/** Read the profile patch YAML text for in-app editing.
 * @returns Current YAML text of the active profile patch.
 */
readDocument(): Promise<string>

/** Inspect the profile patch text, corruption state, and available checkpoints.
 * @returns Stored YAML text, corruption diagnostics, and checkpoints newest first.
 */
inspectDocument(): Promise<DocumentInspection>

/** Validate, save, and reconcile raw profile patch YAML text, recording an automatic checkpoint first.
 * @param content - Complete YAML document to persist.
 * @returns Updated checkpoint list after atomic persistence and Loader reconciliation.
 */
writeDocument(content: string): Promise<DocumentCheckpoint[]>

/** Record a durable manual checkpoint of the current profile patch (or supplied text).
 * @param label - Optional short label for this checkpoint.
 * @param snapshotContent - Optional YAML content to snapshot instead of reading disk.
 * @returns The created checkpoint and updated checkpoint list.
 */
createDocumentCheckpoint( label?: string, snapshotContent?: string, ): Promise<{ checkpoint: DocumentCheckpoint; checkpoints: DocumentCheckpoint[] }>

/** Restore a previously recorded checkpoint and apply it live.
 * @param id - Checkpoint identifier to restore.
 * @returns Fresh document inspection after restore completes.
 */
restoreDocumentCheckpoint(id: string): Promise<DocumentInspection>

/** Delete a previously recorded configuration checkpoint.
 * @param id - Checkpoint identifier to remove.
 * @returns Updated checkpoint list newest first.
 */
deleteDocumentCheckpoint(id: string): Promise<DocumentCheckpoint[]>

/** Read active plugin schemas and their live values.
 * @param options Whether a read strips schema-declared secret fields.
 * @returns Forms keyed by unique profile entry ids.
 */
describe(options?: SettingsDescribeOptions): SettingsDescriptor[]

/** Merge editable fields into an entry's config.
 * @param ns Profile entry id.
 * @param patch Fields to merge.
 * @param expectedRevision Revision returned by describe.
 */
async update(ns: string, patch: object, expectedRevision?: number): Promise<void>

/** Reset all live fields, then set the supplied fields; ordinary config is preserved.
 * @param ns Profile entry id.
 * @param section Complete form values.
 * @param expectedRevision Revision returned by describe.
 */
async replace(ns: string, section: object, expectedRevision?: number): Promise<void>

/** Apply field edits without restating the section; unsetting an array index removes its element.
 * @param ns Profile entry id.
 * @param ops Ordered form edits.
 * @param expectedRevision Revision returned by describe.
 */
async mutate(ns: string, ops: readonly SettingsPathOp[], expectedRevision?: number): Promise<void>
```

Types: [DocumentCheckpoint](boot.md) · [DocumentInspection](boot.md)

Source: [`packages/settings/settings/src/index.ts`](../../packages/settings/settings/src/index.ts)

<a id="ctxsettingscontroller--settingscontroller"></a>

### `ctx.settingsController` — `SettingsController`

Host service backing the generated `ctx.remote.settings` namespace. Every remote read exposes only redacted settings values. Writes expose the settings service's merge, replacement, and path-addressed operations, and classify every provider refusal as `settings/conflict` or `settings/rejected` with the service's message.

```ts cordis-catalog
/**
 * Describe every registered namespace for a configuration page: resolved
 * layered values plus the serialized schema the page renders its form from.
 * @returns provider writability, local-document presence, and one view per namespace.
 * @throws RemoteError when no settings provider is mounted.
 */
@Remote describe(): SettingsDescribeValue

/**
 * Merge a patch into one namespace's stored user section.
 * @param ns - namespace key to write.
 * @param patch - fields to merge into the user section.
 * @param expectedRevision - revision the caller read; `undefined` writes unconditionally.
 * @returns the namespace's view after the write.
 * @throws RemoteError when the request is invalid, no provider is mounted, or the provider refuses the write.
 */
@Remote update( ns: string, patch: Record<string, JsonValue>, expectedRevision: number | undefined, ): Promise<SettingsNamespaceView>

/**
 * Replace one namespace's stored user section wholesale.
 * @param ns - namespace key to write.
 * @param section - complete replacement user section.
 * @param expectedRevision - revision the caller read; `undefined` writes unconditionally.
 * @returns the namespace's view after the write.
 * @throws RemoteError when the request is invalid, no provider is mounted, or the provider refuses the write.
 */
@Remote replace( ns: string, section: Record<string, JsonValue>, expectedRevision: number | undefined, ): Promise<SettingsNamespaceView>

/**
 * Apply path-addressed edits to one namespace's user section, resolved against
 * the section as stored rather than against whatever the caller last read,
 * then answer with that namespace's new view.
 * @param ns - namespace key to write.
 * @param ops - the edits to apply, in order.
 * @param expectedRevision - revision the caller read; `undefined` writes unconditionally.
 * @returns the namespace's view after the write.
 * @throws RemoteError when the request is invalid, no provider is mounted, or the provider refuses the write.
 */
@Remote async mutate( ns: string, ops: SettingsPathOpView[], expectedRevision: number | undefined, ): Promise<SettingsNamespaceView>

/**
 * Materialize the provider-owned settings document and open it in a native text editor.
 * @param signal - caller lifetime; abort terminates preparation or the native command.
 * @returns confirmation after the native opener accepts the document.
 * @throws RemoteError when no document exists, preparation fails, or opening fails.
 */
@Remote async openSettingsDocument(signal: AbortSignal): Promise<SettingsDocumentOpenValue>

/**
 * Read the provider-owned configuration document, corruption diagnostics, and checkpoints for in-app editing.
 * @param signal - caller lifetime; abort cancels the read before returning.
 * @returns file basename, YAML content, validation state, and checkpoints without exposing Host directories.
 * @throws RemoteError when no provider is mounted, preparation fails, or reading fails.
 */
@Remote async readSettingsDocument(signal: AbortSignal): Promise<SettingsDocumentContentValue>

/**
 * Validate, atomically persist, and reconcile edited configuration document text.
 * Automatically records a pre-save checkpoint before replacing the file.
 * @param content - full YAML text to write into the active profile patch.
 * @param signal - caller lifetime; checked before beginning the write.
 * @returns confirmation and updated checkpoint list after Loader reconciliation succeeds.
 * @throws RemoteError when the payload is invalid, cancelled, or rejected by YAML/Loader validation.
 */
@Remote async writeSettingsDocument(content: string, signal: AbortSignal): Promise<SettingsDocumentSaveValue>

/**
 * Create a manual configuration checkpoint on the Host before editing or experimenting.
 * @param label - optional short label describing the checkpoint.
 * @param signal - caller lifetime; checked before recording.
 * @returns the newly recorded checkpoint and updated checkpoint list.
 * @throws RemoteError when the payload is invalid, cancelled, or checkpoint storage fails.
 */
@Remote async createSettingsCheckpoint( label: string | undefined, signal: AbortSignal, ): Promise<SettingsDocumentCheckpointValue>

/**
 * Restore a recorded configuration checkpoint, validating and applying it live through Loader.
 * @param id - checkpoint identifier returned by `readSettingsDocument` or `createSettingsCheckpoint`.
 * @param signal - caller lifetime; checked before starting the restore.
 * @returns refreshed file basename, restored YAML content, and updated checkpoint list.
 * @throws RemoteError when the id is invalid, missing, cancelled, or rejected by validation.
 */
@Remote async restoreSettingsCheckpoint(id: string, signal: AbortSignal): Promise<SettingsDocumentContentValue>

/**
 * Delete one recorded configuration checkpoint on the Host.
 * @param id - checkpoint identifier returned by `readSettingsDocument` or `createSettingsCheckpoint`.
 * @param signal - caller lifetime; checked before removing the checkpoint.
 * @returns confirmation and the remaining checkpoint list.
 * @throws RemoteError when the id is invalid, missing, cancelled, or removal fails.
 */
@Remote async deleteSettingsCheckpoint(id: string, signal: AbortSignal): Promise<SettingsDocumentCheckpointDeleteValue>
```

Source: [`packages/api/settings-controller/src/index.ts`](../../packages/api/settings-controller/src/index.ts)

<a id="ctxspendlimit--spendlimitremote"></a>

### `ctx.spendLimit` — `SpendLimitRemote`

Authenticated settings and observations; no request content or credentials are stored.

```ts cordis-catalog
/**
 * Record that durable totals or one conversation's priced rows changed.
 * Open `watch` streams coalesce the mark into their next frame.
 * @param sessionId - Conversation whose rows changed; omit for a totals-only change.
 */
markChanged(sessionId?: SessionId): void

/**
 * Register the lifecycle owner that captures and restores ordinary conversations.
 * @param handler - Normal conversation restoration path.
 * @param capture - Tests ownership of a live Session before creating a durable pause.
 * @returns Cancelling, draining registration disposer.
 */
registerContinuation(handler: SpendContinuationHandler, capture: (id: SessionId) => boolean): () => Promise<void>

/**
 * Discard a conversation's saved continuation, including one awaiting restoration.
 * @param sessionId - Conversation whose pending continuation has been withdrawn.
 * @param retainUsage - Keep receipts for a cleared side generation still in the parent bill.
 */
async forgetSession(sessionId: SessionId, retainUsage: boolean = false): Promise<void>

/**
 * Read the durable ledger; initialization failures remain visible to every caller.
 * @returns Shared limits, rolling totals and local waiters.
 */
@Remote async get(): Promise<SpendSnapshot>

/**
 * Read rolling occupancy independently of the current price schedule or retained sessions.
 * @param period - Ledger window.
 * @param start - Earliest desired timestamp, in milliseconds since the epoch.
 * @returns Recorded occupancy changes, bounded to the last 30 days.
 */
@Remote async windowHistory(period: SpendPeriod, start: number): Promise<SpendWindowPoint[]>

/**
 * Read recorded estimates for a conversation, all its side generations and its quick questions, even when limits are off.
 * @param sessionId - Conversation to inspect; only the application owner may read it.
 * @returns CNY estimate and bounded cumulative history, with missing usage or rates counted explicitly.
 */
@Remote async sessionUsage(sessionId: SessionId): Promise<SessionSpendUsage>

/**
 * Read request-level costs for the application owner. Each page contains at most 500 rows.
 * @param cursor - Resume a previous read at the named session and local offset.
 * @param billingId - Read only the conversations charged to this bill; every stored conversation when omitted.
 * @returns Price estimates grouped by billing conversation, the next cursor, and unreadable session ids.
 */
@Remote async costPage(cursor?: SpendCursor, billingId?: SessionId): Promise<SpendReport>

/**
 * Read one conversation's priced rows for an incremental refresh.
 * @param sessionId - Conversation to read; only the application owner may read it.
 * @returns The conversation's rows with its bill owner, or null when it no longer exists.
 */
@Remote async sessionCost(sessionId: SessionId): Promise<SpendSeries | null>

/**
 * Follow durable totals and conversation changes without polling.
 * @param signal - Client stream cancellation, including disconnect.
 * @returns The current state, then one frame per coalesced change; in-flight readings refresh once a second while a request streams.
 */
@Remote({ mode: 'stream' }) async *watch(signal: AbortSignal): AsyncIterable<SpendChange>

/**
 * Save user preferences across local processes.
 * @param preferences - Complete user limits.
 * @returns Committed settings and totals.
 */
@Remote async configure(preferences: SpendPreferences): Promise<SpendSnapshot>

/**
 * Save one window without overwriting concurrent changes to another window.
 * @param update - Window and the settings to change.
 * @returns Committed preferences and totals.
 */
@Remote async configureWindow(update: SpendWindowUpdate): Promise<SpendSnapshot>

/**
 * Save the automatic continuation preference independently of window settings.
 * @param enabled - Whether paused conversations should continue when capacity returns.
 * @returns Committed preferences and totals.
 */
@Remote async setAutoResume(enabled: boolean): Promise<SpendSnapshot>

/**
 * Disable all windows while preserving their amounts and accounting records.
 * @returns Committed preferences and totals after eligible conversations resume.
 */
@Remote async disableAll(): Promise<SpendSnapshot>

/**
 * Clear manual pause.
 * @returns Updated state; remaining limits still apply.
 */
@Remote async resume(): Promise<SpendSnapshot>

/**
 * Clear completed statistics.
 * @param period - One rolling window; omission resets all completed statistics.
 * @returns Remaining active reservations and settings.
 */
@Remote async reset(period?: SpendPeriod): Promise<SpendSnapshot>
```

Types: [SessionId](core.md) · [SessionSpendUsage](../../packages/guard/spend-limit/README.md) · [SpendChange](../../packages/guard/spend-limit/README.md) · [SpendContinuationHandler](../../packages/guard/spend-limit/README.md) · [SpendCursor](../../packages/guard/spend-limit/README.md) · [SpendPeriod](../../packages/guard/spend-limit/README.md) · [SpendPreferences](../../packages/guard/spend-limit/README.md) · [SpendReport](../../packages/guard/spend-limit/README.md) · [SpendSeries](../../packages/guard/spend-limit/README.md) · [SpendSnapshot](../../packages/guard/spend-limit/README.md) · [SpendWindowPoint](../../packages/guard/spend-limit/README.md) · [SpendWindowUpdate](../../packages/guard/spend-limit/README.md)

Source: [`packages/guard/spend-limit/src/index.ts`](../../packages/guard/spend-limit/src/index.ts)

<a id="settings-events"></a>

### `settings/*` events

<a id="settingsdocument-updated--emit"></a>

#### `settings/document-updated` — emit

One profile entry's form values, availability, or page policy changed. Form clients re-read its schema, resolved values, and revision.

```ts cordis-catalog
/**
 * One profile entry's form values, availability, or page policy changed.
 * Form clients re-read its schema, resolved values, and revision.
 * @param ns Profile entry id.
 * @param revision The entry's new revision.
 * @mode emit
 */
'settings/document-updated'(ns: SettingsNamespace, revision: number): void
```

Source: [`packages/settings/settings/src/types.ts`](../../packages/settings/settings/src/types.ts)
<!-- END GENERATED cordis-surface -->
