/** SDK audit projection paired with the Session Controller's real request and persistence tests. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { createProcessDeepSeekHarness } from '../src/api.ts'

const fakeRuntime = fileURLToPath(new URL('./fake-runtime.ts', import.meta.url))

function isAudit(value: unknown, types: Set<string>): value is { type: string } {
  return value !== null && typeof value === 'object' && 'type' in value && typeof value.type === 'string' && types.has(value.type)
}

it.each([
  'session-environment-projection.json', 'queue-resume-projection.json', 'input-prediction-projection.json',
  'memory-extraction-projection.json', 'target-admission-projection.json', 'compaction-effort-projection.json',
])(
  'preserves %s with one notification per event and an unchanged assistant response', async (fixture) => {
    const expectedPath = fileURLToPath(new URL(`./expected/${fixture}`, import.meta.url))
    const expected = JSON.parse(await readFile(expectedPath, 'utf8')) as { finalResponse: string; auditEvents: { type: string }[] }
    const types = new Set(expected.auditEvents.map(event => event.type))
    const beforeResponse = types.has('environment/change') || types.has('user/message')
    const eventKey = beforeResponse ? 'FAKE_BEFORE_RESPONSE_EVENTS' : 'FAKE_SESSION_EVENTS'
    const harness = createProcessDeepSeekHarness({ command: process.execPath, args: [fakeRuntime],
      environment: () => ({ ...process.env, FAKE_TEXT: expected.finalResponse, [eventKey]: JSON.stringify(expected.auditEvents) }),
      description: 'scripted SDK Session events', initializeTimeoutMs: 5000,
    })
    try {
      const result = await harness.run('Keep the original response.', { sessionId: 'sdk-audit' })
      if (types.has('user/message')) {
        const enqueued = result.events.flatMap(event => event.type === 'agent/inbox/spliced' ? event.data.inserted.map(item => item.id) : [])
        const delivered = result.events.flatMap(event => event.type === 'user/message' ? [event.data.id] : [])
        expect(enqueued).toHaveLength(1)
        expect(delivered).toEqual(enqueued)
      }
      expect({
        finalResponse: result.finalResponse,
        auditEvents: result.events.filter(event => isAudit(event, types)),
        auditNotifications: result.notifications.filter(notification => notification.method === 'session.event'
        && isAudit(notification.params.event, types)).map((notification) => {
          if (notification.method !== 'session.event') throw new Error('Expected a Session event notification')
          expect(notification.params.sessionId).toBe(result.sessionId)
          return { method: notification.method, event: notification.params.event }
        }),
        assistantTexts: result.events.filter(event => event.type === 'assistant/message')
          .flatMap(event => event.data.message.content.flatMap(block => block.type === 'text' ? [block.text] : [])),
      }).toEqual(expected)
    } finally { await harness.close() }
  })
