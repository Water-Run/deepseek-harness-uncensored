/** Mandatory execution admission for Session-owned native and MCP browsers. @module */
import { Context } from '@deepseek-ai/cordis'
import BrowserUseRegistry, { type BrowserExecutionLease } from '@deepseek-ai/dsh-browser-use'
import type { BrowserUseProviderName } from '@deepseek-ai/dsh-browser-use/types'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-tools'
import { TARGET_REFUSAL_REASONS } from './network-decision.ts'
import type TargetProtection from './index.ts'

/** Replaces the browser registry; provider admission and browser tools require a confined execution. */
export default class TargetBrowserUse extends BrowserUseRegistry {
  static inject = ['targetProtection', 'tools']
  private readonly protection: TargetProtection

  /** @param ctx - Owner providing the mandatory target-rule service and the tool registry. */
  constructor(ctx: Context) {
    super(ctx)
    this.protection = ctx.targetProtection
  }

  /**
   * Admit a browser provider only while its browsers can be constrained, and refuse its tools once a policy change
   * withdraws that permission. The provider's own processes close with the composition that mounted it.
   * @param name - provider identity that also prefixes the tools it registers.
   * @returns the registration disposer, released after the tools it guarded are withdrawn.
   */
  override register(name: BrowserUseProviderName): () => Promise<void> {
    this.admit()
    const prefix = name === 'stagehand-native' ? 'stagehand_' : `mcp__${name}__`
    const unguard = this.ctx.effect(() => this.ctx.tools.guard((execution) => {
      if (!execution.name.startsWith(prefix)) return undefined
      const decision = this.protection.checkUnconfined()
      return decision.allowed ? undefined : {
        reason: TARGET_REFUSAL_REASONS[decision.code], info: { name: 'TargetProtectionError', code: decision.code },
      }
    }), 'browserUse.guard()')
    const registration = super.register(name)
    return async () => {
      try { await registration() } finally { await unguard() }
    }
  }

  override acquireExecution(): BrowserExecutionLease {
    const signal = this.protection.executionSignal()
    const check = (): void => {
      signal.throwIfAborted()
      this.admit()
    }
    check()
    return { signal, check, release: this.protection.retainExecution() }
  }

  private admit(): void {
    this.protection.executionSignal().throwIfAborted()
    const decision = this.protection.checkUnconfined()
    if (!decision.allowed) throw new HarnessError(
      'This browser cannot constrain its file and network effects to the permitted targets. Use a guarded structured operation.', decision.code)
  }
}
