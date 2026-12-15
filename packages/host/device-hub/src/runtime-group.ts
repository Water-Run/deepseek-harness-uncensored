/** Load the browser collector and directory only during an owner's opt-in. @module */
import type { Context } from '@deepseek-ai/cordis'
import { Group, type EntryOptions } from '@deepseek-ai/cordis-plugin-loader'
import type {} from './activation.ts'

/** Keep browser sign-in alive while the device directory starts or stops. */
export default class DeviceRuntimeGroup extends Group {
  private active = false

  constructor(ctx: Context, rows: EntryOptions[]) {
    super(ctx, rows)
    ctx.inject(['deviceManagementEnabled'], async (scope) => {
      scope.effect(() => async () => {
        this.active = false
        await this.update(this.config)
      })
      this.active = true
      await this.update(this.config)
    })
  }

  /**
   * Retain configuration across activation changes.
   * @param rows - Device information and directory entries in the profile.
   * @returns Completion of the active entries' reconciliation.
   */
  override update(rows: EntryOptions[]): Promise<void> {
    this.config = rows
    return super.update(this.active ? rows : [])
  }

  override stop(): void {
    this.config = []
    super.stop()
  }
}
