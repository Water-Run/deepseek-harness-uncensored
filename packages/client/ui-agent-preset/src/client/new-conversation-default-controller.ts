/** Preference controller for the mode a new conversation starts under. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {
  NewConversationDefaultMode, NewConversationDefaultPolicy,
} from '@deepseek-ai/dsh-agent-preset-registry/types'

/** Authenticated Host operations; rejected responses are thrown by the registration owner. */
export interface NewConversationDefaultRemote {
  read(): Promise<NewConversationDefaultPolicy>
  write(mode: NewConversationDefaultMode): Promise<NewConversationDefaultPolicy>
}

/** Shared tier and write state. */
export interface NewConversationDefaultState {
  readonly status: 'loading' | 'ready' | 'error'
  readonly mode: NewConversationDefaultMode
  readonly writable: boolean
  readonly saving: boolean
  /** Whether the last write was refused; the row keeps showing the committed tier. */
  readonly failed: boolean
}

const INITIAL: NewConversationDefaultState = {
  status: 'loading', mode: 'always-default', writable: false, saving: false, failed: false,
}

/**
 * Owns the tier a new conversation follows and its writes.
 *
 * The Host persists the tier and announces every change, so a write made here
 * or from another window converges on one answer and a late read cannot
 * overwrite newer state.
 */
export class NewConversationDefaultController {
  /** Snapshot the settings row reads. */
  readonly state = createSnapshotStore<NewConversationDefaultState>(INITIAL)
  private saveTask: Promise<void> | undefined
  private readGeneration = 0
  private closed = false

  /**
   * @param remote - Host preference API.
   */
  constructor(private readonly remote: NewConversationDefaultRemote) {}

  /**
   * Read the persisted tier.
   * @returns Completion with a non-writable state on failure.
   */
  load(): Promise<void> {
    if (this.closed) return Promise.resolve()
    const generation = ++this.readGeneration
    this.patch({ status: 'loading', writable: false })
    return this.remote.read().then((policy) => {
      if (this.closed || generation !== this.readGeneration) return
      this.accept(policy)
    }, () => {
      if (!this.closed && generation === this.readGeneration) this.patch({ status: 'error', writable: false })
    })
  }

  /**
   * Accept the Host tier, dropping a read that no longer describes it.
   * @param policy - Current preference.
   */
  accept(policy: NewConversationDefaultPolicy): void {
    this.readGeneration++
    this.patch({ status: 'ready', mode: policy.mode, writable: true, failed: false })
  }

  /**
   * Request a tier change; the answer publishes the committed tier.
   * @param mode - Requested tier.
   * @returns Completion once the request settles.
   */
  save(mode: NewConversationDefaultMode): Promise<void> {
    if (this.closed) return Promise.resolve()
    if (this.saveTask !== undefined) return this.saveTask
    if (mode === this.state.getSnapshot().mode) return Promise.resolve()
    const task = this.commit(mode)
    this.saveTask = task
    const finish = (): void => {
      // Saves are serialized, so the settled task is still the recorded one.
      this.saveTask = undefined
      if (!this.closed) this.patch({ saving: false })
    }
    void task.then(finish, finish)
    return task
  }

  /** Stop answering after the owning plugin is disposed. */
  dispose(): void { this.closed = true }

  private async commit(mode: NewConversationDefaultMode): Promise<void> {
    this.patch({ saving: true, failed: false })
    try {
      const policy = await this.remote.write(mode)
      if (this.closed) return
      this.accept(policy)
    } catch (_failure) {
      if (!this.closed) this.patch({ failed: true })
    }
  }

  private patch(patch: Partial<NewConversationDefaultState>): void {
    this.state.set({ ...this.state.getSnapshot(), ...patch })
  }
}
