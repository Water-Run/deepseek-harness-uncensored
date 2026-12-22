/** Assemble the built-in balance views over one observable controller. */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { BalanceViewState } from './balance-controller.ts'
import type { Context } from '@deepseek-ai/cordis'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { BalancePreferences } from '@deepseek-ai/dsh-balance/types'
import type { AccountSnapshot } from './AccountSection.tsx'
import { accountClientMetadata } from './client-metadata.ts'
import { BalanceController } from './balance-controller.ts'
import { BalanceSettings, BalanceSidebar, type BalanceInjected } from './BalanceView.tsx'

/**
 * Bind balance settings and views to the account lifecycle.
 * @param ctx - Account plugin context.
 * @param account - Identity changes that invalidate the displayed balance.
 * @returns A read-only bridge to the active owner's balance history.
 */
export function registerBalance(ctx: Context, account: HostObservable<AccountSnapshot>): {
  history: SnapshotStore<BalanceViewState | undefined>
  inspectHistory: () => (() => void) | undefined
} {
  const history = createSnapshotStore<BalanceViewState | undefined>(undefined)
  let current: BalanceController | undefined
  ctx.inject(['remote.balance'], (scope) => {
    scope.remoteAccess.whenAccess('balance/get', function* () {
      const form = scope.configForms.get<BalancePreferences>('balance')
      const controller = new BalanceController(form, async (view) => {
        const client = accountClientMetadata(scope.locale.getSnapshot().active, process.env.DSH_CLIENT_VERSION)
        const result = await scope.remote.balance.get(client, view)
        if (!result.ok) throw result.error
        return result.value
      }, async (request, view, expectedHistory) => {
        const client = accountClientMetadata(scope.locale.getSnapshot().active, process.env.DSH_CLIENT_VERSION)
        const result = await scope.remote.balance.clear(client, request, view, expectedHistory)
        if (!result.ok) throw result.error
        return result.value
      })
      yield scope.effect(() => () => controller.dispose(), 'account: balance polling')
      yield scope.effect(() => {
        current = controller
        const sync = () => { history.set(controller.state.getSnapshot()) }
        sync()
        const stop = controller.state.subscribe(sync)
        return () => { stop(); current = undefined; history.set(undefined) }
      }, 'account: balance history for costs')
      yield scope.effect(() => {
        let identity = ''
        return account.subscribe(() => {
          const current = account.getSnapshot()
          const profile = current.details?.profile
          const next = `${current.view?.status ?? ''}:${profile?.status === 'ready' ? profile.value.id : ''}`
          if (identity !== next) { identity = next; controller.invalidate() }
        })
      }, 'account: balance identity')
      yield scope.effect(() => scope.remote.$on('credentials/reference-updated', controller.invalidate), 'account: balance credential changes')
      yield scope.on('account-ui/refresh', () => {
        controller.refresh()
        return Promise.resolve()
      })
      const injected = (): BalanceInjected => ({ hooks: { balance: controller.state, balancePreferences: form },
        inspectHistory: controller.inspectHistory, refresh: controller.refresh, save: controller.save,
        clear: controller.clear, dismissToast: controller.dismissToast })
      yield scope.slots.inject('sidebar.footer.budget', () => scope.slots.register({ name: 'sidebar.footer.budget', id: 'balance', order: 10,
        locale: 'settings.account', inject: injected }, BalanceSidebar))
      yield scope.slots.inject('settings.budget.item', () => {
        let unregister: (() => void) | undefined
        const sync = (): void => {
          if (form.getSnapshot().status === 'ready') unregister ??= scope.slots.register({ name: 'settings.budget.item', id: 'balance', order: 0,
            label: () => scope.locale.bind('settings.account')('balance.title'), locale: 'settings.account', inject: injected }, BalanceSettings)
          else { unregister?.(); unregister = undefined }
        }
        const stop = form.subscribe(sync)
        sync()
        return () => { stop(); unregister?.() }
      })
    })
  })
  return { history, inspectHistory: () => current?.inspectHistory() }
}
