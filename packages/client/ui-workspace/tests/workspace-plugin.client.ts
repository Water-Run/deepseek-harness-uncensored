/** Workspace plugin with a live-configuration fixture for slot and service tests. */
import type { Context } from '@deepseek-ai/cordis'
import { syncedConfig } from '@deepseek-ai/dsh-client-test-runtime'
import { apply, inject } from '@deepseek-ai/dsh-client-ui-workspace/client'

/** Mount the same search retry settings as a fresh Host. */
export const workspacePlugin = {
  inject: [...inject],
  apply(ctx: Context) {
    apply(ctx, syncedConfig({ searchRetryMs: 2000, searchRetryMaxMs: 30000 }))
  },
}
