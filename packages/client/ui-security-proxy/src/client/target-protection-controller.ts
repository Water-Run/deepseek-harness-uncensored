/** Versioned rule settings requests for the mode panel. @module */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { TargetProtectionAssembly, TargetProtectionSettingsState, TargetProtectionSettingsUpdate } from '@deepseek-ai/dsh-target-protection/settings'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'

/** Error and readiness states displayed beside the owner's unsaved edits. */
export type TargetSettingsFailure = 'notMounted' | 'denied' | 'conflict' | 'invalid' | 'unavailable' | 'countryUpdate' | 'switchFailed' | 'failed'

/** Earlier Hosts report rules without the protection status. */
type HostSettings = Omit<TargetProtectionSettingsState, 'protection'> & Partial<Pick<TargetProtectionSettingsState, 'protection'>>

/** The latest accepted state and the current Remote operation. */
export interface TargetSettingsView {
  value: HostSettings | null
  /** Which guarded rows the Host mounts; null when the Host does not report them. */
  assembly: TargetProtectionAssembly | null
  loading: boolean
  saving: boolean
  switching: boolean
  failure: TargetSettingsFailure | null
  /** The Host's reason for a refused row switch. */
  switchDetail: string | null
  saved: boolean
  updatingCountry: boolean
  countryChecked: boolean
  generation: number
}

/** Typed methods supplied by the optional Host settings service; the row switch is absent on an older Host. */
export interface TargetSettingsRemote {
  get(): Promise<RemoteResult<HostSettings>>
  getWithBindings?(): Promise<RemoteResult<HostSettings>>
  configure(update: TargetProtectionSettingsUpdate): Promise<RemoteResult<HostSettings>>
  updateCountry(): Promise<RemoteResult<HostSettings>>
  assembly?(): Promise<RemoteResult<TargetProtectionAssembly>>
  enable?(): Promise<RemoteResult<TargetProtectionAssembly>>
  disable?(): Promise<RemoteResult<TargetProtectionAssembly>>
}

const initial: TargetSettingsView = {
  value: null, assembly: null, loading: true, saving: false, switching: false, failure: null, switchDetail: null,
  saved: false, generation: 0, updatingCountry: false, countryChecked: false,
}

function classify(code: string): TargetSettingsFailure {
  switch (code) {
    case 'gateway/definition-unavailable':
    case 'gateway/invocation-unavailable':
    case 'gateway/method-unavailable':
    case 'gateway/service-unavailable':
    case 'target-protection/not-mounted': return 'notMounted'
    case 'remote-access/denied':
    case 'target-protection/owner-required': return 'denied'
    case 'target-protection/conflict': return 'conflict'
    case 'target-protection/invalid': return 'invalid'
    case 'target-protection/unavailable': return 'unavailable'
    case 'target-protection/country-update-failed': return 'countryUpdate'
    case 'target-protection/assembly-failed': return 'switchFailed'
    default: return 'failed'
  }
}

/** Keep stale replies from replacing the current connection's settings. */
export class TargetSettingsController {
  /** Current settings response and connection-local operation status. */
  readonly state = createSnapshotStore<TargetSettingsView>(initial)
  private epoch = 0
  private disposed = false
  private requested = false
  private refreshPending = false

  /** @param remote - Narrow settings operations for this connection. */
  constructor(private readonly remote: TargetSettingsRemote) {}

  /** Refresh the authoritative revision without altering the editor's draft. */
  readonly load = (): void => {
    if (this.busy()) return
    this.requested = true
    this.patch({ loading: true, failure: null, switchDetail: null, saved: false, countryChecked: false })
    void this.run(() => this.remote.get(), 'read')
    void this.readAssembly()
  }

  /** Read existing binding selectors only at the owner's request. */
  readonly loadBindings = (): void => {
    const read = this.remote.getWithBindings?.bind(this.remote)
    if (!read || this.busy() || this.state.getSnapshot().loading) return
    this.patch({ loading: true, failure: null, switchDetail: null })
    void this.run(read, 'read')
  }

  /** Refresh an opened settings snapshot after a Host notification, preserving feedback and drafts. */
  readonly refresh = (): void => {
    if (!this.requested || this.disposed) return
    if (this.busy() || this.state.getSnapshot().loading) { this.refreshPending = true; return }
    void this.run(() => this.remote.get(), 'refresh')
    void this.readAssembly()
  }

  /**
   * Switch the guarded rows of this Host's profile on or off.
   * @param action - Direction of the switch.
   * @returns Whether the current connection carried it out.
   */
  readonly switchAssembly = async (action: 'enable' | 'disable'): Promise<boolean> => {
    const request = action === 'enable' ? this.remote.enable?.bind(this.remote) : this.remote.disable?.bind(this.remote)
    if (request === undefined || this.busy()) return false
    this.requested = true
    const epoch = ++this.epoch
    this.patch({ switching: true, loading: false, failure: null, switchDetail: null, saved: false, countryChecked: false })
    try {
      const result = await request()
      if (epoch !== this.epoch) return false
      if (result.ok) {
        this.patch({ switching: false, assembly: result.value })
        this.load()
        return true
      }
      const failure = classify(result.error.code)
      this.patch({ switching: false, failure, switchDetail: failure === 'switchFailed' ? result.error.message : null })
    } catch (error) {
      if (epoch !== this.epoch) return false
      this.patch({ switching: false, failure: 'switchFailed', switchDetail: error instanceof Error ? error.message : null })
    }
    this.refreshPending = false
    void this.readAssembly()
    return false
  }

  /**
   * Save the draft using the revision on which it was based.
   * @param update - Draft preferences and base revision.
   * @returns Whether the current connection accepted the change.
   */
  readonly save = (update: TargetProtectionSettingsUpdate): Promise<boolean> => {
    if (this.busy()) return Promise.resolve(false)
    this.requested = true
    this.patch({ loading: false, saving: true, failure: null, saved: false, countryChecked: false })
    return this.run(() => this.remote.configure(update), 'rules')
  }

  /** Check for a newer database independently of the local rule draft. */
  readonly updateCountry = (): void => {
    if (this.busy()) return
    this.requested = true
    this.patch({ loading: false, updatingCountry: true, failure: null, saved: false, countryChecked: false })
    void this.run(() => this.remote.updateCountry(), 'country')
  }

  /** Drop the departed connection's data and refresh settings that were previously used. */
  reset(): void {
    if (this.disposed) return
    this.epoch++
    this.refreshPending = false
    this.state.set({ ...initial, generation: this.state.getSnapshot().generation + 1 })
    if (this.requested) this.load()
  }

  /** Ignore all replies from operations belonging to this controller. */
  dispose(): void { this.disposed = true; this.epoch++ }

  private patch(value: Partial<TargetSettingsView>): void { this.state.set({ ...this.state.getSnapshot(), ...value }) }

  private busy(): boolean {
    const { saving, updatingCountry, switching } = this.state.getSnapshot()
    return this.disposed || saving || updatingCountry || switching
  }

  /** Read which guarded rows the Host mounts; a Host without the switch leaves the assembly unknown. */
  private async readAssembly(): Promise<void> {
    const request = this.remote.assembly?.bind(this.remote)
    if (request === undefined) return
    const epoch = this.epoch
    try {
      const result = await request()
      if (epoch === this.epoch) this.patch({ assembly: result.ok ? result.value : null })
    } catch (_error) {
      // The switch is optional; its failed read leaves the rule settings as they are.
      if (epoch === this.epoch) this.patch({ assembly: null })
    }
  }

  private async run(
    call: () => Promise<RemoteResult<HostSettings>>, action: 'read' | 'rules' | 'country' | 'refresh',
  ): Promise<boolean> {
    const epoch = ++this.epoch
    try {
      const result = await call()
      if (epoch !== this.epoch) return false
      if (result.ok) {
        this.patch({ loading: false, saving: false, updatingCountry: false, failure: null, value: result.value,
          ...(action === 'refresh' ? {} : { saved: action === 'rules', countryChecked: action === 'country' }) })
        return true
      }
      const failure = classify(result.error.code)
      this.patch({ failure, loading: false, saving: false, updatingCountry: false,
        ...(failure === 'notMounted' || failure === 'denied' ? { value: null, saved: false, countryChecked: false } : {}) })
    } catch (_error) {
      if (epoch === this.epoch) this.patch({ failure: 'failed', loading: false, saving: false, updatingCountry: false })
    } finally {
      if (epoch === this.epoch && this.refreshPending) {
        this.refreshPending = false
        this.refresh()
      }
    }
    return false
  }
}
