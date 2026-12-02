/** Projects authoritative Host reading records into the browser Session list. */
import type { Context } from '@deepseek-ai/cordis'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import { SessionReadModel, type SessionReadSnapshot } from './model.ts'
import { installReading } from './read.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Access-gated reading state and actions for Client Session surfaces. */
    sessionReading: Pick<SessionReadModel, 'mark'> & { readonly state: ObservableSnapshot<SessionReadSnapshot> }
  }
}

/** Services for following reading records and publishing them to Session UI. */
export const inject = ['remote', 'remote.sessionStatus', 'remoteAccess', 'sessions', 'uiSession']

/**
 * Publish the shared reading source and follow its Host records.
 * @param ctx - dependency-checked Client context.
 */
export function apply(ctx: Context): void {
  const reading = new SessionReadModel(ctx.remote.sessionStatus)
  ctx.uiSession.provideReading(reading.state)
  ctx.provide('sessionReading', reading)
  installReading(ctx, reading)
}
