/** Session-list metadata projection definition registered by `SessionQueryEngine`. */

import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import { z } from 'zod'
import { sideGeneration } from './side-identity.ts'
import type { SessionListMetadata } from './types.ts'

const sessionListMetadataSchema: z.ZodType<SessionListMetadata> = z.object({
  blank: z.boolean(),
  lastPromptAt: z.number().nullable(),
  lastTurnFailed: z.boolean().optional(),
  side: z.object({
    generation: z.number().int().nonnegative(), fromSeq: z.number().int().nonnegative(), asked: z.boolean(),
    result: z.object({ seq: z.number().int().nonnegative(), interrupted: z.boolean() }).optional(),
  }).optional(),
})

/**
 * Advance the Session-list metadata projection by one committed event.
 * @param state - metadata before the event.
 * @param event - next committed Session event.
 * @returns the original or advanced metadata value.
 */
function applySessionListMetadata(
  state: SessionListMetadata,
  event: SessionEvent,
): SessionListMetadata {
  const blank = state.blank && event.type !== 'turn/start'
  const lastPromptAt = event.type === 'user/message' && event.data.source.kind === 'user'
    ? event.time
    : state.lastPromptAt
  const lastTurnFailed = event.type === 'turn/end' ? event.data.reason.kind === 'error'
    : event.type === 'turn/start' ? false : state.lastTurnFailed
  let side = state.side
  if (side && event.seq >= side.fromSeq) {
    if (!side.asked && event.type === 'user/message' && event.data.source.kind === 'user') side = { ...side, asked: true }
    if (event.type === 'turn/end') side = { ...side, result: { seq: event.seq, interrupted: event.data.reason.kind !== 'completed' } }
  }
  return blank === state.blank && lastPromptAt === state.lastPromptAt && lastTurnFailed === state.lastTurnFailed && side === state.side
    ? state
    : { blank, lastPromptAt, ...(lastTurnFailed === undefined ? {} : { lastTurnFailed }), ...(side && { side }) }
}

/** Version 3 includes turn failure and the native side generation used by the DSHU session list. */
export const sessionListMetadataDefinition = {
  key: 'sessionListMetadata',
  stateSchema: sessionListMetadataSchema,
  init: (header, fromSeq) => {
    const generation = header.parentSession === undefined ? undefined : sideGeneration(header.id, header.parentSession)
    return { blank: true, lastPromptAt: null, ...(generation === undefined ? {} : { side: { generation, fromSeq, asked: false } }) }
  },
  apply: applySessionListMetadata,
  wire: { viewSchema: sessionListMetadataSchema, view: state => state },
  stateVersion: 3,
} satisfies ProjectionDefinition<'sessionListMetadata', SessionListMetadata>
