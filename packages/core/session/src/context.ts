/** Host Context registration of the Session store; client programs declare their own Session service. */
import type { SessionStore } from './store.ts'

export type { SessionStore } from './store.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    sessions: SessionStore
  }
}
