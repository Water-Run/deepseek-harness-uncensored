/** Which conversation a new conversation may inherit its initial mode from. */
import type { SessionHeader, SessionId } from '@deepseek-ai/dsh-session'

/** Folded list facts one candidate carries; absent when no source served them. */
export interface InheritanceFacts {
  /** Whether the folded prefix contains no turn. */
  readonly blank: boolean
  /** Latest human-authored prompt time in the folded prefix. */
  readonly lastPromptAt: number | null
}

/** One conversation read as a possible source of an inherited mode. */
export interface InheritanceSource {
  /** Identity of the source conversation. */
  readonly id: SessionId
  /** Directory the conversation owns. */
  readonly cwd: string
  /** Recency: the later of creation and the last human prompt. */
  readonly at: number
  /** Mode the conversation currently runs. */
  readonly preset: string
}

/**
 * Read one corpus record as an inheritance source.
 *
 * Only an ordinary conversation a person actually used qualifies: a blank one
 * carries no choice yet, and a subagent child, a side conversation or a fork is
 * derived from another conversation rather than being the last one.
 * @param header - header of the record the corpus listed.
 * @param preset - mode the conversation currently runs, or null when none was recorded.
 * @param facts - folded list facts, or undefined when no source served them.
 * @returns the source, or undefined when this record cannot supply a mode.
 */
export function inheritanceSourceOf(
  header: SessionHeader,
  preset: string | null | undefined,
  facts: InheritanceFacts | undefined,
): InheritanceSource | undefined {
  // A record without a directory is listed nowhere, so inheriting from it would
  // be invisible to the person reading the conversation list.
  if (header.cwd === undefined) return undefined
  if (header.parentSession !== undefined || header.origin !== undefined || header.isSeeded) return undefined
  if (facts === undefined || facts.blank || facts.lastPromptAt === null) return undefined
  if (typeof preset !== 'string' || preset === '') return undefined
  return { id: header.id, cwd: header.cwd, at: Math.max(header.createdAt, facts.lastPromptAt), preset }
}

/**
 * Pick the newest source a scope admits.
 * @param sources - every record that qualifies as a source.
 * @param admits - scope rule; the workspace tier admits one project.
 * @returns the newest admitted source, or undefined when the scope has none.
 */
export function newestInheritanceSource(
  sources: readonly InheritanceSource[],
  admits: (source: InheritanceSource) => boolean,
): InheritanceSource | undefined {
  let newest: InheritanceSource | undefined
  for (const source of sources) {
    if (admits(source) && (newest === undefined || source.at > newest.at)) newest = source
  }
  return newest
}
