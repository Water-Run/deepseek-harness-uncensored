/** Profile-owned configuration edits, serialized with Loader hot reload. */
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { Context, FiberState, Service } from '@deepseek-ai/cordis'
import { parseEntryYaml, type PatchOptions } from '@deepseek-ai/cordis-plugin-include'
import type { Entry, EntryOptions } from '@deepseek-ai/cordis-plugin-loader'
import type {} from '@deepseek-ai/dsh-hmr'
import { composeEntries, loadOptionalPatches, loadProfileDirectory, readProfilePatches, reconcileProfilePatches } from '@deepseek-ai/dsh-app-boot'
import { withFileLock, writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { isMap, isNode, isSeq, parseDocument, Scalar, visit, type Document, type YAMLSeq } from 'yaml'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Persistent edits to the active profile's plugin configuration. */
    configEditor: ConfigEditor
  }
}

/** Providers exchanged together by {@link ConfigEditor.switchRows}. */
export interface RowSwitch {
  /** Ordinary rows, including their module names to prevent replacing unrelated providers. */
  readonly off: readonly { id: string; name: string }[]
  /** Replacements in start order. */
  readonly insert: readonly RowInsert[]
}

/** A row the profile patch adds. */
export interface RowInsert {
  readonly id: string
  readonly name: string
  /** The row's complete raw config. */
  readonly config: Record<string, unknown>
  /** Add the row switched off. */
  readonly off?: true
}

/** Why a profile-patch checkpoint was recorded. */
export type DocumentCheckpointReason =
  | 'manual'
  | 'auto-before-save'
  | 'auto-before-restore'
  | 'corrupted-backup'

/** Metadata describing one saved profile-patch checkpoint on disk. */
export interface DocumentCheckpoint {
  /** Opaque checkpoint identifier (`<timestamp>-<hex>`). */
  readonly id: string
  /** Epoch milliseconds when this checkpoint was recorded. */
  readonly createdAt: number
  /** Reason this checkpoint was created. */
  readonly reason: DocumentCheckpointReason
  /** Optional user label for manual checkpoints. */
  readonly label?: string
  /** UTF-8 byte length of the saved YAML text. */
  readonly bytes: number
}

/** Result of inspecting the active profile patch on disk for editing and recovery. */
export interface DocumentInspection {
  /** Stored YAML text (`[]\n` when absent). */
  readonly content: string
  /** Whether the stored text currently fails YAML or patch-sequence validation. */
  readonly corrupted: boolean
  /** Validation error text when `corrupted` is true. */
  readonly diagnostic?: string
  /** Available checkpoints, newest first. */
  readonly checkpoints: readonly DocumentCheckpoint[]
}

const MAX_DOCUMENT_CHECKPOINTS = 20
const CHECKPOINT_ID_PATTERN = /^[a-zA-Z0-9_-]{4,64}$/u

function parseValidatedPatch(content: string): PatchOptions[] {
  const document = parseDocument(content, {
    customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: (value: string) => value }],
  })
  if (document.errors[0] !== undefined) throw document.errors[0]
  if (document.contents === null) return []
  if (!isSeq(document.contents)) throw new Error('Profile patch must be a YAML sequence')
  return parseEntryYaml(content) as PatchOptions[]
}

/** A row as the profile patch's insert list holds it. */
type InsertedRow = { id: string; name: string; config: Record<string, unknown>; disabled?: true }

function flatten(rows: EntryOptions[]): EntryOptions[] {
  return rows.flatMap(row => [row, ...row.group && Array.isArray(row.config) ? flatten(row.config as EntryOptions[]) : []])
}

/** Delete one top-level patch item. The comment above it, which can be the file header, moves above the item that
 * takes its place, stays above an emptied list, or follows the items that remain. */
function deleteItem(document: Document, items: YAMLSeq, index: number): void {
  const [item] = items.items.splice(index, 1)
  const comment = isNode(item) && item.commentBefore
  if (!comment) return
  const next = items.items[index]
  if (isNode(next)) next.commentBefore = next.commentBefore ? `${comment}\n${next.commentBefore}` : comment
  else if (items.items.length === 0) items.commentBefore = comment
  else document.comment = document.comment ? `${comment}\n${document.comment}` : comment
}

/** Append one row to the trailing insert item, or add a new insert item for it. */
function appendRow(document: Document, items: YAMLSeq, row: InsertedRow): void {
  const last = items.items.at(-1)
  const list = isMap(last) && !last.has('id') && last.get('insert')
  if (isSeq(list)) list.add(document.createNode(row))
  else document.add(document.createNode({ insert: [row] }))
}

/** Remove one row the profile patch lists directly, together with the profile patch's override items for that row. */
function removeRow(document: Document, items: YAMLSeq, id: string): void {
  let inserted = false
  for (let index = items.items.length - 1; index >= 0; index--) {
    const item = items.items[index]
    const list = isMap(item) && item.get('insert')
    if (isSeq(list)) {
      const position = list.items.findIndex(row => isMap(row) && row.get('id') === id)
      if (position < 0) continue
      inserted = true
      list.items.splice(position, 1)
      if (list.items.length === 0) deleteItem(document, items, index)
    } else if (isMap(item) && item.get('id') === id) deleteItem(document, items, index)
  }
  if (!inserted) throw new Error(`Configuration entry "${id}" is not a row this profile adds`)
}

function insertedRow({ id, name, config, off }: RowInsert): InsertedRow {
  return { id, name, config, ...off ? { disabled: true } : {} }
}

/** Only undo our own standalone disables and unedited inserts. Keep earlier overrides intact. */
function switchIndices(patches: PatchOptions[], change: RowSwitch): number[] | undefined {
  const indices: number[] = []
  for (const row of change.off) {
    const index = patches.findLastIndex(patch => patch.id === row.id && patch.disabled !== undefined)
    if (!isDeepStrictEqual(patches[index], { id: row.id, name: row.name, disabled: true })) return
    indices.push(index)
  }
  const inserted = patches.flatMap(patch => patch.insert ?? [])
  for (const row of change.insert) {
    if (patches.some(patch => patch.id === row.id)) return
    if (!isDeepStrictEqual(inserted.filter(item => item.id === row.id), [insertedRow(row)])) return
  }
  return indices
}

/** Persist complete raw configs and profile rows, and apply them through the normal Loader path. */
export class ConfigEditor extends Service {
  static inject = ['loader', 'profileContext']

  constructor(private readonly ownerContext: Context) {
    super(ownerContext, 'configEditor')
  }

  /** The profile patch edited by this service. */
  get documentPath(): string { return this.ownerContext.profileContext.patchPath }

  private get checkpointDir(): string { return join(dirname(this.documentPath), '.config-checkpoints') }

  private get checkpointIndexPath(): string { return join(this.checkpointDir, 'index.json') }

  private async readCheckpointIndex(): Promise<DocumentCheckpoint[]> {
    try {
      const raw = await readFile(this.checkpointIndexPath, 'utf8')
      const parsed = JSON.parse(raw) as { items?: unknown }
      if (!Array.isArray(parsed.items)) return []
      return parsed.items.filter((item): item is DocumentCheckpoint => (
        typeof item === 'object' && item !== null
        && typeof (item as DocumentCheckpoint).id === 'string'
        && CHECKPOINT_ID_PATTERN.test((item as DocumentCheckpoint).id)
        && typeof (item as DocumentCheckpoint).createdAt === 'number'
        && typeof (item as DocumentCheckpoint).reason === 'string'
        && typeof (item as DocumentCheckpoint).bytes === 'number'
      ))
    } catch (error) {
      // Missing or damaged checkpoint index degrades cleanly to an empty history without blocking recovery.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.ownerContext.logger.warn('Failed to read configuration checkpoint index', error)
      }
      return []
    }
  }

  private async recordCheckpoint(
    content: string,
    reason: DocumentCheckpointReason,
    label?: string,
  ): Promise<{ checkpoint: DocumentCheckpoint; checkpoints: DocumentCheckpoint[] }> {
    const existing = await this.readCheckpointIndex()
    const latest = existing[0]
    if (reason !== 'manual' && latest !== undefined && latest.reason === reason) {
      try {
        const previousText = await readFile(join(this.checkpointDir, `${latest.id}.yml`), 'utf8')
        if (previousText === content) return { checkpoint: latest, checkpoints: existing }
      } catch (error) {
        // Missing latest snapshot file means we must write a fresh checkpoint below.
        void error
      }
    }
    await mkdir(this.checkpointDir, { recursive: true, mode: 0o700 })
    const now = Date.now()
    const id = `${now}-${randomBytes(4).toString('hex')}`
    const trimmedLabel = label?.trim()
    const checkpoint: DocumentCheckpoint = {
      id,
      createdAt: now,
      reason,
      ...(trimmedLabel !== undefined && trimmedLabel !== '' ? { label: trimmedLabel.slice(0, 80) } : {}),
      bytes: Buffer.byteLength(content, 'utf8'),
    }
    await writeFileAtomic(join(this.checkpointDir, `${id}.yml`), content, { mode: 0o600 })
    const next = [checkpoint, ...existing]
    const pruned = next.slice(MAX_DOCUMENT_CHECKPOINTS)
    const kept = next.slice(0, MAX_DOCUMENT_CHECKPOINTS)
    await writeFileAtomic(this.checkpointIndexPath, `${JSON.stringify({ version: 1, items: kept }, null, 2)}\n`, { mode: 0o600 })
    for (const stale of pruned) {
      try { await unlink(join(this.checkpointDir, `${stale.id}.yml`)) }
      catch (error) {
        // Pruned file may already be gone; index no longer references it.
        void error
      }
    }
    return { checkpoint, checkpoints: kept }
  }

  /** Read the current profile patch YAML text; an absent file reads as an empty sequence.
   * @returns The stored YAML content.
   */
  async readDocument(): Promise<string> {
    try { return await readFile(this.documentPath, 'utf8') }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return '[]\n'
      throw error
    }
  }

  /** Inspect the current profile patch YAML text, corruption diagnostics, and checkpoint list.
   * Never throws on corrupted YAML so the editor can offer recovery and checkpoint restore.
   * @returns Stored content, validation state, and checkpoints newest first.
   */
  async inspectDocument(): Promise<DocumentInspection> {
    const content = await this.readDocument()
    const checkpoints = await this.readCheckpointIndex()
    try {
      parseValidatedPatch(content)
      return { content, corrupted: false, checkpoints }
    } catch (error) {
      const diagnostic = error instanceof Error ? error.message : String(error)
      return { content, corrupted: true, diagnostic, checkpoints }
    }
  }

  /** Record a durable checkpoint of the current profile patch on disk (or supplied content).
   * @param label - Optional short user label for this checkpoint.
   * @param snapshotContent - Optional YAML content to snapshot; defaults to the file currently on disk.
   * @returns The created checkpoint and updated checkpoint list.
   */
  async createDocumentCheckpoint(
    label?: string,
    snapshotContent?: string,
  ): Promise<{ checkpoint: DocumentCheckpoint; checkpoints: DocumentCheckpoint[] }> {
    return this.exclusive(async () => {
      const content = snapshotContent ?? await this.readDocument()
      let corrupted = false
      try { parseValidatedPatch(content) }
      catch (error) {
        // Snapshotting damaged YAML marks it as a corrupted backup rather than failing.
        void error
        corrupted = true
      }
      return this.recordCheckpoint(content, corrupted ? 'corrupted-backup' : 'manual', label)
    })
  }

  /** List recorded profile-patch checkpoints newest first.
   * @returns Available checkpoints stored beside the profile patch.
   */
  async listDocumentCheckpoints(): Promise<DocumentCheckpoint[]> {
    return this.readCheckpointIndex()
  }

  /** Validate, atomically persist, and reconcile raw profile patch YAML text under the profile lock.
   * Automatically records a pre-save checkpoint (or corrupted-file backup when the file on disk is
   * damaged), validates active plugin schemas before touching disk, and restores the prior file and
   * Loader state if reconciliation fails.
   * @param content - Complete YAML document to save as the profile patch.
   * @param backupReason - Checkpoint reason recorded for the replaced document.
   * @returns Updated checkpoint list after Loader reconciliation completes.
   */
  async writeDocument(
    content: string,
    backupReason: 'auto-before-save' | 'auto-before-restore' = 'auto-before-save',
  ): Promise<DocumentCheckpoint[]> {
    return this.exclusive(async () => this.applyValidatedDocument(content, backupReason))
  }

  /** Restore a previously recorded checkpoint, validating and applying it live through Loader.
   * Preserves the replaced file in a pre-restore or corrupted backup checkpoint first.
   * @param id - Checkpoint identifier from {@link inspectDocument} or {@link listDocumentCheckpoints}.
   * @returns Fresh document inspection after the restore completes.
   */
  async restoreDocumentCheckpoint(id: string): Promise<DocumentInspection> {
    if (!CHECKPOINT_ID_PATTERN.test(id)) throw new Error(`Invalid checkpoint id "${id}"`)
    await this.exclusive(async () => {
      const index = await this.readCheckpointIndex()
      if (!index.some(item => item.id === id)) throw new Error(`Checkpoint "${id}" was not found`)
      const targetContent = await readFile(join(this.checkpointDir, `${id}.yml`), 'utf8')
      await this.applyValidatedDocument(targetContent, 'auto-before-restore')
    })
    return this.inspectDocument()
  }

  /** Delete one recorded checkpoint from the index and remove its snapshot file.
   * @param id - Checkpoint identifier from {@link inspectDocument} or {@link listDocumentCheckpoints}.
   * @returns Updated checkpoint list newest first.
   */
  async deleteDocumentCheckpoint(id: string): Promise<DocumentCheckpoint[]> {
    if (!CHECKPOINT_ID_PATTERN.test(id)) throw new Error(`Invalid checkpoint id "${id}"`)
    return this.exclusive(async () => {
      const existing = await this.readCheckpointIndex()
      const next = existing.filter(item => item.id !== id)
      if (next.length === existing.length) throw new Error(`Checkpoint "${id}" was not found`)
      await mkdir(this.checkpointDir, { recursive: true, mode: 0o700 })
      await writeFileAtomic(this.checkpointIndexPath, `${JSON.stringify({ version: 1, items: next }, null, 2)}\n`, { mode: 0o600 })
      try { await unlink(join(this.checkpointDir, `${id}.yml`)) }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      return next
    })
  }

  private async applyValidatedDocument(
    content: string,
    backupReason: 'auto-before-save' | 'auto-before-restore',
  ): Promise<DocumentCheckpoint[]> {
    const parsed = parseValidatedPatch(content)
    const path = this.documentPath
    let before: string
    try { before = await readFile(path, 'utf8') }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      before = '[]\n'
    }
    let beforeCorrupted = false
    try { parseValidatedPatch(before) }
    catch (error) {
      // A corrupted file on disk must never prevent saving a valid replacement or restoring a checkpoint.
      void error
      beforeCorrupted = true
    }
    let checkpoints = await this.readCheckpointIndex()
    if (before !== content) {
      const recorded = await this.recordCheckpoint(before, beforeCorrupted ? 'corrupted-backup' : backupReason)
      checkpoints = recorded.checkpoints
    }
    const profile = this.ownerContext.profileContext
    let beforePatches: PatchOptions[] | undefined
    if (beforeCorrupted) {
      // `loadProfileDirectory` parses the on-disk patch file; write the validated
      // candidate first after backing up the damaged file, restoring on failure.
      await writeFileAtomic(path, content, { mode: 0o600 })
    }
    try {
      const loaded = loadProfileDirectory('dsh', profile.dir, profile.installAnchor)
      beforePatches = beforeCorrupted
        ? undefined
        : readProfilePatches('dsh', profile)
      const patches = readProfilePatches('dsh', profile, { ...loaded, patches: parsed })
      const disabledIds = new Set(parsed.filter(patch => patch.disabled === true && typeof patch.id === 'string').map(patch => patch.id as string))
      const effective = flatten(composeEntries([patches]))
      const requiredIds: string[] = []
      for (const entry of this.entries()) {
        if (entry.fiber?.state !== FiberState.ACTIVE || disabledIds.has(entry.options.id)) continue
        const row = effective.find(candidate => candidate.id === entry.options.id)
        if (row !== undefined) entry.fiber.resolveConfig(row.config ?? {})
        requiredIds.push(entry.options.id)
      }
      if (!beforeCorrupted) await writeFileAtomic(path, content, { mode: 0o600 })
      await this.reconcile(patches, requiredIds)
    } catch (error) {
      await writeFileAtomic(path, before, { mode: 0o600 })
      if (beforePatches !== undefined) {
        await this.reconcile(beforePatches).catch((restoreError: unknown) => {
          this.ownerContext.logger.warn('Prior profile patches did not reconcile after a rejected document write', restoreError)
        })
      }
      throw error
    }
    return checkpoints
  }

  /** Addressable profile rows; nested Includes have independent configuration ownership.
   * @returns Active entries with unique profile patch ids.
   */
  entries(): Entry[] {
    const candidates = [...this.ownerContext.loader.entries()].filter(entry => entry.parent.tree.ctx.fiber.entry?.id === 'include')
    const counts = new Map<string, number>()
    for (const entry of candidates) counts.set(entry.options.id, (counts.get(entry.options.id) ?? 0) + 1)
    return candidates.filter(entry => counts.get(entry.options.id) === 1)
  }

  /** Read inherited and explicit profile values for the active entries.
   * @returns Detached layer values alongside their Loader entries. `inserted` marks a row that an `insert` item of
   * the profile patch lists directly; `remove()` accepts only such a row.
   */
  configuration(): Array<{ entry: Entry; inherited: Record<string, unknown>; override: Record<string, unknown>; inserted: boolean }> {
    const profile = this.ownerContext.profileContext
    const loaded = loadProfileDirectory('dsh', profile.dir, profile.installAnchor)
    const entries = this.entries()
    // An own config key can replace inherited config even when its value is undefined.
    const overridden = new Set(loaded.patches.filter(patch => patch.insert === undefined && Object.hasOwn(patch, 'config')).map(patch => patch.id))
    const inserted = new Set(loaded.patches.flatMap(patch => patch.insert ?? []).map(row => row.id))
    const composed = new Map<string, EntryOptions>()
    if (entries.some(entry => !overridden.has(entry.options.id))) {
      for (const row of flatten(composeEntries([...loaded.layers.map(layer => layer.patches), loaded.patches]))) {
        if (!composed.has(row.id)) composed.set(row.id, row)
      }
    }
    return entries.map(entry => ({
      entry,
      inherited: overridden.has(entry.options.id)
        ? this.inherited(entry, loaded)
        : structuredClone((composed.get(entry.options.id)?.config ?? {}) as Record<string, unknown>),
      override: structuredClone((loaded.patches.findLast(
        row => row.id === entry.options.id && row.config !== undefined,
      )?.config ?? {}) as Record<string, unknown>),
      inserted: inserted.has(entry.options.id),
    }))
  }

  private inherited(entry: Entry, loaded: ReturnType<typeof loadProfileDirectory>): Record<string, unknown> {
    const patches = loaded.patches.map((patch) => {
      if (patch.id !== entry.options.id || patch.insert !== undefined) return patch
      const rest = { ...patch }; Reflect.deleteProperty(rest, 'config')
      return rest
    })
    const row = flatten(composeEntries([...loaded.layers.map(layer => layer.patches), patches])).find(row => row.id === entry.options.id)
    return structuredClone((row?.config ?? {}) as Record<string, unknown>)
  }

  /** Validate, persist, and reconcile a plugin's next config; ordinary fields keep normal lifecycle rules.
   * @param entry Current Loader entry, also used to detect replacement during the write.
   * @param change Derive a raw config from the current entry and its inherited layer.
   * @returns Fulfillment after Loader reconciliation completes.
   */
  async edit(
    entry: Entry,
    change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<void> {
    await this.replaceConfig(entry, change, true)
  }

  /** Persist and reconcile a row's next config whether or not its plugin runs. An active plugin validates the config
   * as {@link edit} requires. A row that is switched off or failed stores the config as given, and its plugin
   * validates it when the row next starts. A row that is switched on must be active after the reconciliation, so a
   * row that fails again, or that waits for a service, rejects the write.
   * @param entry Current Loader entry, also used to detect replacement during the write.
   * @param change Derive a raw config from the current entry and its inherited layer.
   * @returns Fulfillment after Loader reconciliation completes.
   * @throws When the entry is gone, an active plugin rejects the config, a higher layer overrides the stored config, or
   * a row that is switched on does not start. In the last case the file gets its prior content back, and the Loader is
   * reconciled with the prior patches.
   */
  async editRow(
    entry: Entry,
    change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<void> {
    await this.replaceConfig(entry, change, false)
  }

  /** Add a row at the end of the profile patch, where no existing profile patch item applies to it, and start it.
   * @param row Row id, module name of the row's plugin, and the row's complete raw config.
   * @returns Fulfillment after Loader reconciliation completes with the row active, or switched off by a higher layer.
   * @throws When a row of the composed profile uses the id, a higher layer overrides the stored config, or the row does
   * not start. In the last case the file gets its prior content back, and the Loader is reconciled with the prior
   * patches.
   */
  async insert(row: { id: string; name: string; config: Record<string, unknown> }): Promise<void> {
    await this.exclusive(async () => {
      const beforePatches = readProfilePatches('dsh', this.ownerContext.profileContext)
      await this.reconcile(beforePatches)
      if (flatten(composeEntries([beforePatches])).some(existing => existing.id === row.id)) {
        throw new Error(`Configuration entry "${row.id}" already exists`)
      }
      await this.commit(beforePatches, new Map([[row.id, row.config]]), (document, items) => {
        appendRow(document, items, { id: row.id, name: row.name, config: row.config })
      })
    })
  }

  /** Remove a row that an `insert` item of the profile patch lists directly, together with the profile patch's
   * override items for that row.
   * @param entry Current Loader entry of the row.
   * @returns Fulfillment after Loader reconciliation completes.
   * @throws When the entry is gone, or no `insert` item of the profile patch lists the row: a bundle or a higher
   * layer adds it. After a rejected reconciliation the file gets its prior content back, and the Loader is reconciled
   * with the prior patches.
   */
  async remove(entry: Entry): Promise<void> {
    await this.exclusive(async () => {
      const beforePatches = await this.synchronize(entry)
      await this.commit(beforePatches, new Map(), (document, items) => { removeRow(document, items, entry.options.id) })
    })
  }

  /** Check whether the profile still owns an unmodified set of replacements.
   * @param change - Ordinary rows and their replacements.
   * @returns Whether restoring these providers can remove exactly the items the switch added.
   */
  ownsSwitch(change: RowSwitch): boolean {
    return switchIndices(loadOptionalPatches('dsh', this.documentPath) ?? [], change) !== undefined
  }

  /** Exchange providers under one profile lock. Stop conflicting providers in memory and persist only the verified result.
   * @param change - Ordinary rows and their replacements.
   * @param action - Apply the replacements or restore the original providers.
   * @returns Fulfillment after activation and one atomic profile write.
   * @throws When the rows changed, an overlay conflicts, activation fails or the profile cannot be saved.
   */
  async switchRows(change: RowSwitch, action: 'apply' | 'restore'): Promise<void> {
    await this.exclusive(async () => {
      const before = readProfilePatches('dsh', this.ownerContext.profileContext)
      await this.reconcile(before)
      const restore = action === 'restore'
      const { off, insert } = change
      const rows = new Map(this.entries().map(entry => [entry.options.id, entry]))
      const indices = restore ? switchIndices(loadOptionalPatches('dsh', this.documentPath) ?? [], change) : []
      if (!indices) throw new Error('The profile does not own these replacements or their configuration changed')
      for (const { id, name } of off) {
        const entry = rows.get(id)
        if (entry?.options.name !== name || entry.disabled !== restore) throw new Error(`Configuration entry "${id}" changed`)
      }
      const composed = flatten(composeEntries([before]))
      for (const row of insert) {
        if (restore ? rows.get(row.id)?.options.name !== row.name : composed.some(item => item.id === row.id)) {
          throw new Error(`Configuration entry "${row.id}" changed`)
        }
      }
      const expected = new Map(restore ? [] : insert.map(row => [row.id, row.config] as const))
      await this.commit(before, expected, (document, items) => {
        if (restore) {
          for (const index of indices.sort((a, b) => b - a)) deleteItem(document, items, index)
          for (const { id } of insert) removeRow(document, items, id)
        } else {
          for (const row of off) document.add(document.createNode({ id: row.id, name: row.name, disabled: true }))
          for (const row of insert) appendRow(document, items, insertedRow(row))
        }
      }, { change, restore })
    })
  }

  /** The Loader starts earlier rows before dropping later ones that own the same services. Stop replacements
   * in memory first, in either the forward direction or the rollback. Never save the stopped generation. */
  private async exchange(
    before: PatchOptions[], after: PatchOptions[], text: string, change: RowSwitch, restore: boolean,
  ): Promise<void> {
    const ordinary = change.off.map(row => row.id)
    const guarded = change.insert.filter(row => !row.off).map(row => row.id)
    const required = restore ? ordinary : guarded
    const quiet = restore ? [] : [...ordinary, ...change.insert.filter(row => row.off).map(row => row.id)]
    const previous = (restore ? guarded : ordinary).filter(id => this.rows(id).some(entry => entry.fiber?.state === FiberState.ACTIVE))
    const stop = (patches: PatchOptions[]) => this.reconcile([...patches, ...guarded.map(id => ({ id, disabled: true }))])
    try {
      if (restore) await stop(before)
      await this.reconcile(after, required)
      for (const id of required) {
        if (!this.rows(id).some(entry => entry.fiber?.state === FiberState.ACTIVE)) {
          throw new Error(`Configuration entry "${id}" is inactive after switching providers`)
        }
      }
      for (const id of quiet) {
        const rows = this.rows(id)
        if (rows.length !== 1 || !rows[0]?.disabled) {
          throw new Error(`Configuration entry "${id}" is switched on by a home patch or command-line overlay`)
        }
      }
      await writeFileAtomic(this.documentPath, text, { mode: 0o600 })
    } catch (error) {
      if (!restore) {
        try { await stop(after) }
        catch (stopError) { this.ownerContext.logger.warn('Failed to stop rejected providers before restoring the profile', stopError) }
      }
      try { await this.reconcile(before, previous) }
      catch (restart) {
        this.ownerContext.logger.warn('Previous providers failed to restart', restart)
        throw new AggregateError([error, restart], 'Could not restart the previous providers. Restart the application.')
      }
      throw error
    }
  }

  private async replaceConfig(entry: Entry, change: Parameters<ConfigEditor['edit']>[1], requireActive: boolean): Promise<void> {
    await this.exclusive(async () => {
      if (requireActive && entry.fiber === undefined) throw new Error('Configuration entry is no longer available')
      const beforePatches = await this.synchronize(entry)
      const id = entry.options.id
      const current = structuredClone((entry.options.config ?? {}) as Record<string, unknown>)
      const profile = this.ownerContext.profileContext
      const inherited = this.inherited(entry, loadProfileDirectory('dsh', profile.dir, profile.installAnchor))
      const next = change(current, inherited)
      const fiber = entry.fiber
      if (fiber?.state === FiberState.ACTIVE) fiber.resolveConfig(next)
      else if (requireActive) throw new Error('Configuration plugin is no longer active')
      await this.commit(beforePatches, new Map([[id, next]]), (document, items) => {
        const index = items.items.findLastIndex((item, index) => isMap(item)
          && document.getIn([index, 'id']) === id && !item.has('insert')
          && (!item.has('name') || document.getIn([index, 'name']) === entry.options.name))
        if (isDeepStrictEqual(next, inherited)) {
          for (let index = items.items.length - 1; index >= 0; index--) {
            const row = items.items[index]
            if (!isMap(row) || document.getIn([index, 'id']) !== id || row.has('insert')) continue
            row.delete('config')
            if (row.items.length === Number(row.has('id')) + Number(row.has('name'))) deleteItem(document, items, index)
          }
        } else if (index < 0) document.add(document.createNode({ id, name: entry.options.name, config: next }))
        else document.setIn([index, 'config'], document.createNode(next))
      })
    })
  }

  /** Run one profile write under the profile lock, alone with respect to hot reloads. */
  private async exclusive<T>(run: () => Promise<T>): Promise<T> {
    let result!: T
    const locked = async (): Promise<void> => {
      await withFileLock(join(this.ownerContext.profileContext.dir, 'package.json'), async () => {
        result = await run()
      })
    }
    const hmr = this.ownerContext.get('hmr')
    await (hmr === undefined ? locked() : hmr.runExclusive(locked))
    return result
  }

  /** Reconcile the Loader with the patch files as they are; `entry` must exist before and after.
   * @returns The composed patches a rejected write restores.
   */
  private async synchronize(entry: Entry): Promise<PatchOptions[]> {
    if (!this.entries().includes(entry)) throw new Error('Configuration entry is no longer available')
    const patches = readProfilePatches('dsh', this.ownerContext.profileContext)
    await this.reconcile(patches)
    if (!this.entries().includes(entry)) throw new Error('Configuration entry changed during reload')
    return patches
  }

  /** Apply a complete patch list to the running Loader tree; a row in `requiredIds` that is switched on must be active afterwards. */
  private async reconcile(patches: PatchOptions[], requiredIds: readonly string[] = []): Promise<void> {
    await reconcileProfilePatches(this.ownerContext[Context.root], patches, 'dsh', requiredIds)
  }

  /** Loader entries of the profile tree that carry one row id. */
  private rows(id: string): Entry[] {
    return [...this.ownerContext.loader.entries()]
      .filter(entry => entry.parent.tree.ctx.fiber.entry?.id === 'include' && entry.options.id === id)
  }

  /** Rewrite the profile patch, refuse a config that a higher layer overrides, and reconcile the Loader. After a
   * rejected reconciliation the file has its prior content, the Loader is reconciled with the prior patches, and the
   * caller receives the rejection of its own write. When the prior patches do not reconcile either, that second
   * rejection is logged as a warning and the rows it names stay inactive. When the prior content cannot be written
   * back, the caller receives that failure and the file keeps the rejected content.
   * @param beforePatches Composed patches to restore after a rejected reconciliation.
   * @param expected Config each written row must have in the composed profile; these rows are required to start.
   * @param rewrite Edit the parsed profile patch in place.
   * @param exchange - Provider replacements verified in memory before the atomic write.
   */
  private async commit(
    beforePatches: PatchOptions[],
    expected: ReadonlyMap<string, Record<string, unknown>>,
    rewrite: (document: Document, items: YAMLSeq) => void,
    exchange?: { change: RowSwitch; restore: boolean },
  ): Promise<void> {
    const path = this.documentPath
    let before: string
    try { before = await readFile(path, 'utf8') }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      before = '[]\n'
    }
    const document = parseDocument(before, {
      customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: (value: string) => value }],
    })
    if (document.errors[0] !== undefined) throw document.errors[0]
    if (!isSeq(document.contents)) throw new Error('Profile patch must be a YAML sequence')
    document.contents.flow = false
    rewrite(document, document.contents)
    visit(document, { Map(_key, node) {
      if (node.items.length !== 1 || typeof node.get('__jsExpr') !== 'string') return
      const expression = new Scalar(node.get('__jsExpr'))
      expression.tag = 'tag:yaml.org,2002:js'
      return expression
    } })
    const profile = this.ownerContext.profileContext
    const loaded = loadProfileDirectory('dsh', profile.dir, profile.installAnchor)
    const patches = readProfilePatches('dsh', profile, { ...loaded, patches: parseEntryYaml(String(document)) as PatchOptions[] })
    const effective = flatten(composeEntries([patches]))
    for (const [id, config] of expected) {
      if (!isDeepStrictEqual(effective.find(row => row.id === id)?.config ?? {}, config)) {
        throw new Error(`Configuration for "${id}" is overridden by a home patch or command-line overlay`)
      }
    }
    if (exchange) return this.exchange(beforePatches, patches, String(document), exchange.change, exchange.restore)
    await writeFileAtomic(path, String(document), { mode: 0o600 })
    try {
      await this.reconcile(patches, [...expected.keys()])
    } catch (error) {
      await writeFileAtomic(path, before, { mode: 0o600 })
      // A row that already failed before the write fails again under the prior patches; the caller needs the rejection of its own write.
      await this.reconcile(beforePatches).catch((restoreError: unknown) => {
        this.ownerContext.logger.warn('Prior profile patches did not reconcile after a rejected write', restoreError)
      })
      throw error
    }
  }
}

export default ConfigEditor
