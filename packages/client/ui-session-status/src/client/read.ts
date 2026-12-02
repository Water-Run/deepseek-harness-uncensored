/** Host reading records installed under the Session status table: the access-gated stream and acknowledgements. */
import type { Context } from '@deepseek-ai/cordis'
import { RemoteSnapshotStream, type RemoteStreamCarrierFailure } from '@deepseek-ai/dsh-api-gateway/client'
// Type-only: declares the `remoteAccess` Client service.
import type {} from '@deepseek-ai/dsh-api-remote-access/client'
// Type-only: declares the `sessions` Controller service.
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionReadFrame } from '@deepseek-ai/dsh-client-ui-session-status/types'
import { installReadingAcknowledgements } from './acknowledge.ts'
import type { SessionReadModel } from './model.ts'

type SessionReadBaseline = Extract<SessionReadFrame, { type: 'baseline' }>
type SessionReadChange = Extract<SessionReadFrame, { type: 'changed' }>

const CARRIER_LOST: RemoteStreamCarrierFailure['code'] = 'gateway/carrier-lost'

/**
 * Follow Host reading records into the status table's reading model and acknowledge reading in the visible main view.
 * The stream runs only while the current Peer may follow it, so a LiveShare viewer opens no stream and keeps
 * `readingReady` false; carrier reconnection replaces the complete reading baseline.
 * @param ctx - Client root context with `remote`, `remoteAccess`, and `sessions`.
 * @param reading - browser copy of the authoritative records.
 */
export function installReading(ctx: Context, reading: SessionReadModel): void {
  installReadingAcknowledgements(ctx, ctx.sessions, reading)
  // Each access grant runs one stream. Disposal stops failure reports and carrier retries at once, but a frame
  // already handed to the consumer can still arrive, so a revoked or superseded stream's frames are discarded.
  let active: object | undefined
  ctx.remoteAccess.whenAccess('sessionStatus/follow', function* () {
    const token = {}
    active = token
    const current = (): boolean => active === token
    const stream = ctx.remote.$stream<SessionReadFrame>({
      name: 'Session reading state',
      open: signal => ctx.remote.sessionStatus.follow(signal),
      carrierFailed: () => { if (current()) reading.disconnected() },
      ended: (): RemoteStreamCarrierFailure => Object.assign(
        new Error('Session reading state stream ended'), { code: CARRIER_LOST },
      ),
    })
    const control = new RemoteSnapshotStream<SessionReadBaseline, SessionReadChange>(stream, {
      name: 'Session reading state',
      isSnapshot: (frame): frame is SessionReadBaseline => frame.type === 'baseline',
      replace: (frame) => { if (current()) reading.replace(frame.items) },
      update: (frame) => { if (current()) reading.accept(frame.state) },
      failed: (error) => {
        if (!current()) return
        reading.disconnected()
        console.error('[session-status] Reminders could not be synchronized. Reload the page to reconnect:', error)
      },
    })
    control.start()
    yield async () => {
      if (current()) {
        active = undefined
        reading.reset()
      }
      await control.dispose()
    }
  })
}
