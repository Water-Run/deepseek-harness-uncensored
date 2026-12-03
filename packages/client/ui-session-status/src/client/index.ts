/** Projects authoritative Host reading records into the browser Session list. */
import type { Context } from '@deepseek-ai/cordis'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionReadModel, SessionReadSnapshot } from './model.ts'
import { installReading } from './read.ts'
import { UiSessionStatus } from './status.ts'
export type { SessionStatus, SessionStatusSnapshot, UiSessionStatus, UseSessionStatus } from './status.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Access-gated reading state and actions for Client Session surfaces. */
    sessionReading: Pick<SessionReadModel, 'mark'> & { readonly state: ObservableSnapshot<SessionReadSnapshot> }
  }
}

/** Services for following reading records and publishing them to Session UI. */
export const inject = ['remote', 'remote.sessionStatus', 'remoteAccess', 'sessions', 'slots', 'uiSession']

/**
 * Publish the shared reading source and follow its Host records.
 * @param ctx - dependency-checked Client context.
 */
export function apply(ctx: Context): void {
  const status = new UiSessionStatus(ctx, ctx.sessions, ctx.uiSession.pendingInteractions)
  ctx.slots.provideRoot({ hooks: { sessionStatus: status } })
  ctx.provide('sessionReading', status.reading)
  installReading(ctx, status.reading)
}
