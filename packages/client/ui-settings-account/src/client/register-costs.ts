/** Owner-only history reads, visible only during an active access grant. */
import type { Context } from '@deepseek-ai/cordis'
import type { ResourceProvider } from '@deepseek-ai/dsh-client-resources/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { CostLayout } from '@deepseek-ai/dsh-costs/types'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-file-actions/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SpendChange, SpendCursor, SpendPeriod, SpendReport, SpendWindowPoint } from '@deepseek-ai/dsh-spend-limit/types'
import { RemoteError, remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'
import type { SpendingController } from './spending-controller.ts'
import type { registerBalance } from './balance.ts'
import { AccountCosts, SessionCosts, type CostInjected } from './Costs.tsx'
import { costCsv } from './cost-report.ts'
import { CostLedgerStore } from './cost-ledger.ts'
import { CostLayoutController } from './cost-layout.ts'
import { costStreamProvider } from './cost-stream.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface ResourceProtocolMap {
    'cost-history': Omit<SpendReport, 'next'>
    'window-history': SpendWindowPoint[]
  }
}

/**
 * Register history resources and both views for the active spending owner.
 * @param ctx - Spending resource scope.
 * @param controller - Rolling window controller.
 * @param open - Account menu request.
 * @param balance - Shared balance polling and identity lifetime.
 * @param showCostsPanel - Exposes the session tab and the account panel; hidden by default for this release.
 */
export function registerCosts(ctx: Context, controller: SpendingController, open: SnapshotStore<boolean>,
  balance: ReturnType<typeof registerBalance>, showCostsPanel = false): void {
  if (!showCostsPanel) return
  ctx.remoteAccess.whenAccess('spending/costPage', function* () {
    const provider: ResourceProvider<'cost-history'> = {
      protocol: 'cost-history',
      async *open(_address, { signal }) {
        const data: Omit<SpendReport, 'next'> = { series: [], unavailable: [] }
        let cursor: SpendCursor | undefined
        try {
          do {
            const result = await ctx.remote.spending.costPage(cursor)
            if (signal.aborted) return
            if (!result.ok) { yield result; return }
            data.series.push(...result.value.series)
            for (const id of result.value.unavailable) data.unavailable.push(id)
            cursor = result.value.next ?? undefined
          } while (cursor)
          yield { ok: true, value: data }
        } catch (error) {
          if (!signal.aborted) yield { ok: false, error: remoteErrorOf(error) ?? new RemoteError('gateway/internal', 'Cost history unavailable.', {}) }
        }
      },
    }
    const ledger = new CostLedgerStore()
    const layout = new CostLayoutController(ctx.configForms.get<CostLayout>('costs'))
    const stream = costStreamProvider(ledger, {
      page: cursor => ctx.remote.spending.costPage(cursor),
      session: id => ctx.remote.spending.sessionCost(id),
      stream: () => ctx.remote.$stream<SpendChange>({
        name: 'cost ledger changes',
        open: signal => ctx.remote.spending.watch(signal),
        ended: () => new Error('cost ledger stream ended'),
        carrierFailed: (error) => { ctx.logger.warn('account: cost ledger carrier lost', error) },
      }),
      warn: (message, error) => { ctx.logger.warn(message, error) },
    })
    const inject = (): CostInjected => ({
      hooks: { spending: controller.state, wallet: balance.history, costsOpen: open, ledger, layout },
      layoutWrites: {
        preset: id => layout.applyPreset(id),
        widgets: widgets => layout.setWidgets(widgets),
        range: range => layout.setRange(range),
        discard: () => { layout.discardDraft() },
      },
      ledgerIndex: (window, scope) => ledger.index(window, scope),
      ledgerRows: () => ledger.rows(),
      feedLedger: (series, unavailable) => { ledger.replaceAll(series, unavailable) },
      inspectHistory: balance.inspectHistory,
      closeCosts: () => { open.set(false) },
      showSession: (id) => {
        const workspace = ctx.get('uiWorkspace')
        if (workspace) { open.set(false); workspace.openSession(id) }
      },
      refreshLimits: controller.refresh,
      saveCsv: async (rows) => {
        const actions = ctx.get('fileActions')
        if (!actions) throw new Error('File download unavailable')
        const mediaType = 'text/csv;charset=utf-8'
        const blob = new Blob([costCsv(rows)], { type: mediaType })
        await actions.save({ url: 'dshu-costs:request-history', mediaType, name: 'dshu-costs.csv',
          read: (signal) => { signal.throwIfAborted(); return Promise.resolve(blob) },
        }, 'download')
      },
    })
    yield () => { layout.dispose(); open.set(false) }
    yield ctx.resources.register(provider)
    yield ctx.resources.register(stream)
    const history: ResourceProvider<'window-history'> = {
      protocol: 'window-history',
      async *open(address, { signal }) {
        const url = new URL(address)
        const period = url.pathname.slice(1) as SpendPeriod
        try {
          const result = await ctx.remote.spending.windowHistory(period, Number(url.searchParams.get('from')))
          if (!signal.aborted) yield result
        } catch (error) {
          if (!signal.aborted) yield { ok: false, error: remoteErrorOf(error) ?? new RemoteError('gateway/internal', 'History unavailable.', {}) }
        }
      },
    }
    yield ctx.resources.register(history)
    yield ctx.slots.inject('conversation.view', () => ctx.slots.register({
      name: 'conversation.view', id: 'costs', order: 20, locale: 'settings.account', inject,
      label: () => ctx.locale.bind('settings.account')('cost.title'),
    }, SessionCosts))
    yield ctx.slots.inject('shell.overlay', () => ctx.slots.register({
      name: 'shell.overlay', id: 'costs', locale: 'settings.account', inject,
    }, AccountCosts))
  })
}
