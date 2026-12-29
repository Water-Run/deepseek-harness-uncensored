/** Client range access and type narrowing for aligned Session history records. */

import type {
  SessionHistoryRecord,
  SessionWireEvent,
} from '../../types.ts'
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'
import type { SessionEventLikeEntry } from '../contract/events.ts'

type AlignedHistoryEntry = { readonly type: 'event'; readonly event: SessionWireEvent | SessionEvent }

/**
 * Narrow aligned wire records to their Client event types without allocation.
 * @param records - validated history transport records.
 * @returns the same record array with typed inner events.
 */
export function historyEntries(
  records: readonly SessionHistoryRecord[],
): readonly SessionEventLikeEntry[] {
  const aligned: readonly AlignedHistoryEntry[] = records
  return aligned as readonly SessionEventLikeEntry[]
}

/**
 * Read the first logical sequence represented by one wire record.
 * @param record - validated Session event.
 * @returns inclusive first Session sequence.
 */
export function historyRecordFirstSeq(record: SessionHistoryRecord): number {
  return record.event.seq
}

/**
 * Read the final logical sequence represented by one wire record.
 * @param record - validated Session event.
 * @returns inclusive final Session sequence.
 */
export function historyRecordLastSeq(record: SessionHistoryRecord): number {
  return record.event.seq
}
