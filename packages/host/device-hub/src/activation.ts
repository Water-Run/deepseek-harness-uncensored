/** Owner-controlled activation of the shipped browser device directory. @module */
import type { Context, Volatile } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import z from '@deepseek-ai/schemastery'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Present only while the owner has enabled browser device management. */
    deviceManagementEnabled: true
  }
}

/** Profile settings for the device directory. */
export const Config = z.object({ enabled: z.boolean().default(false).volatile() })

/**
 * Start and stop device services without interrupting existing browser sign-ins.
 * @param ctx - Profile entry holding the owner's preference.
 * @param config - Live activation setting.
 */
export function apply(ctx: Context, config: { enabled: Volatile<boolean> }): void {
  ctx.reflect.provide('deviceManagementEnabled', true, () => config.enabled.get())
  ctx.on('loader/volatile-update', () => { ctx.reflect.notify(['deviceManagementEnabled']) })
}
