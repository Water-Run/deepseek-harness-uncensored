/** Pure title and lineage display over already authorized query results. @module */
import type { SessionId as SessionIdValue } from '@deepseek-ai/dsh-session/types'
import type { SessionRecord } from '@deepseek-ai/dsh-session-query/types'

/** Visible title with an optional read failure. */
export interface TitleView {
  readonly text: string
  readonly unavailableCode?: string
}

/** Every authorized record has a title or a failure placeholder. */
export interface CompleteTitleMap extends ReadonlyMap<SessionIdValue, TitleView> {
  get(id: SessionIdValue): TitleView
}

/** One visible node with null entries for restricted descendants. */
export interface AuthorizedDescendant {
  readonly record: SessionRecord
  readonly descendants: Array<AuthorizedDescendant | null>
}

interface DescendantVisit {
  readonly node: AuthorizedDescendant | null
  readonly depth: number
  readonly next: DescendantVisit | undefined
}

/** Walk the projected lineage in display order.
 * @param nodes - Authorized roots and visibility placeholders.
 * @returns Preorder visits with their depth.
 */
export function * visitDescendants(
  nodes: readonly (AuthorizedDescendant | null)[],
): Generator<DescendantVisit> {
  let pending: DescendantVisit | undefined
  for (const node of [...nodes].reverse()) {
    pending = { node, depth: 0, next: pending }
  }
  while (pending !== undefined) {
    const current = pending
    pending = current.next
    yield current
    if (current.node === null) continue
    for (const child of [...current.node.descendants].reverse()) {
      pending = {
        node: child,
        depth: current.depth + 1,
        next: pending,
      }
    }
  }
}

/** Render a title with any failure code.
 * @param view - Projected title.
 * @returns Display text.
 */
export function titleText(view: TitleView): string {
  return view.unavailableCode === undefined
    ? view.text
    : `${view.text} (title unavailable: ${view.unavailableCode})`
}
