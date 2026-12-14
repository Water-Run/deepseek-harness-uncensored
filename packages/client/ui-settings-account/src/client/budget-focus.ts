/** Navigation from outside Settings to the budget block on the Models page. @module */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'

/**
 * Pending requests to bring the budget block into view. A caller records a
 * request and then opens the Models section; the block consumes each request
 * once, whether it was already mounted or mounts because of the navigation.
 */
export class BudgetFocus {
  /** Monotonic request count observed by the budget block. */
  readonly requests = createSnapshotStore(0)
  private handled = 0

  /** Record one request; the next budget render that calls {@link take} scrolls. */
  readonly request = (): void => { this.requests.set(this.requests.getSnapshot() + 1) }

  /**
   * Consume all pending requests in a single render.
   * @returns Whether the budget block should scroll into view.
   */
  readonly take = (): boolean => {
    const pending = this.requests.getSnapshot()
    if (pending === this.handled) return false
    this.handled = pending
    return true
  }
}

/** Settings section that hosts the budget block. */
export const BUDGET_SECTION_ID = 'models'
