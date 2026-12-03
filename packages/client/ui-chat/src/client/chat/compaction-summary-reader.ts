/** Passive reads of compaction summaries for one Chat session. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionAddress } from '@deepseek-ai/dsh-api-session-controller/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Read Markdown from an exact compaction summary record. */
export type LoadCompactionSummary = (seq: number, signal: AbortSignal) => Promise<string | null>

/**
 * Bind a history read to the row's session and its authorized address.
 * @param ctx - Chat plugin context.
 * @param sessionId - Session owning the row.
 * @returns A passive read that leaves the visible history window in place.
 */
export function compactionSummaryReader(ctx: Context, sessionId: SessionId): LoadCompactionSummary {
  return async (seq, signal) => {
    const child = ctx.sessions.subagentAddress(sessionId)
    const address: SessionAddress = child === undefined ? { kind: 'session', sessionId } : { kind: 'subagent', ...child }
    const response = await ctx.remote.session.events({ address, throughSeq: seq, maxMessages: 1 }, signal)
    if (!response.ok) return null
    const event = response.value.records.find(record => record.event.seq === seq)?.event
    if (event?.type !== 'compaction/summary') return null
    const data = event.data
    if (typeof data !== 'object' || data === null || !('summary' in data) || !Array.isArray(data.summary)) return null
    const blocks: readonly unknown[] = data.summary
    const parts: string[] = []
    for (const block of blocks) {
      if (typeof block !== 'object' || block === null || !('type' in block)) return null
      if (block.type !== 'text') continue
      if (!('text' in block) || typeof block.text !== 'string') return null
      parts.push(block.text)
    }
    const markdown = parts.join('')
    return markdown.trim() === '' ? null : markdown
  }
}
