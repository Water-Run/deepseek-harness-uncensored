/** Costs are read on demand. Retain the last complete page set while its replacement is in flight. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionSpendUsage, SpendKind, SpendOrigin } from '@deepseek-ai/dsh-spend-limit/types'
import type { SpendingState } from './spending-controller.ts'
import type { registerBalance } from './balance.ts'
import { balances, chargesOf, day, reconcile, sum, type Charge } from './cost-report.ts'
import { CostSources, CostSummary, CostTrends } from './CostOverview.tsx'
import { allRequests, CostDetails, selectRequests, type RequestView } from './CostDetails.tsx'
import { CostLimits, CostMakeup, CostRequests, CostTurns } from './CostAnalysis.tsx'
import css from './Costs.module.css'

type Wallet = ReturnType<typeof registerBalance>
/** Cost views share one access grant and the existing balance and limit controllers. */
export interface CostInjected {
  hooks: { spending: SnapshotStore<SpendingState>; wallet: Wallet['history']; costsOpen: SnapshotStore<boolean> }
  inspectHistory: Wallet['inspectHistory']
  refreshLimits: () => void
  closeCosts: () => void
  showSession: (id: SessionId) => void
  saveCsv: (rows: Charge[]) => Promise<void>
}

type Shared = PropsLocale<'settings.account'> & InjectFace<CostInjected>
type ReportProps = Shared & Pick<PropsRuntime<'shell.overlay'>, 'useSessions' | 'useResource'> & {
  id?: SessionId
  revision?: number | undefined
  running?: boolean
  usage?: SessionSpendUsage | undefined
}
/** Jump targets, matched to the sections' `data-cost-section`. */
const sections = { trends: 'cost.jumpTrends', sources: 'cost.jumpSources', makeup: 'cost.jumpMakeup', tokens: 'cost.jumpTokens', details: 'cost.details' } as const
const ranges = ['0.5', '1', '7', '15', '30'] as const
const REFETCH_COALESCE_MS = 2_000

function digestRevisions(entries: readonly string[]): string {
  let hash = 2166136261
  for (const entry of entries) {
    for (let index = 0; index < entry.length; index++) {
      hash ^= entry.charCodeAt(index)
      hash = Math.imul(hash, 16777619)
    }
    hash ^= 0xff
    hash = Math.imul(hash, 16777619)
  }
  return `${entries.length}-${(hash >>> 0).toString(36)}`
}

type SessionList = Parameters<Parameters<ReportProps['useSessions']>[0]>[0]

/** The conversation that pays for an aside, matching the Host's billing. Quick questions carry only their reserved identity. */
function payerOf(entry: SessionList['byId'][SessionId] | undefined): SessionId | undefined {
  return entry?.origin === 'side' || entry?.projectionValues?.sessionListMetadata?.side !== undefined || entry?.id.startsWith('session-btw-')
    ? entry.parentId : undefined
}

function useRetained<T>(value: T | undefined) {
  const last = useRef<T | undefined>(undefined)
  useEffect(() => { if (value !== undefined) last.current = value }, [value])
  return value ?? last.current
}

function Report({ id, revision, running = false, usage, useSessions, useResource, t, useWallet, useSpending, inspectHistory,
  refreshLimits, showSession, saveCsv }: ReportProps) {
  const root = useRef<HTMLDivElement>(null)
  const [period, setPeriod] = useState(id ? 'all' : '7')
  const [view, setView] = useState(allRequests)
  const [exporting, setExporting] = useState<'busy' | 'failed'>()
  const [tick, update] = useState(0)
  const [now, setNow] = useState(Date.now)
  // Session rows change on every streamed event. The report depends only on their titles and billing.
  const titles = useSessions(list => JSON.stringify(Object.values(list.byId).map(entry => [entry.id, entry.displayTitle])))
  const label = useMemo(() => {
    const known = new Map(JSON.parse(titles) as [SessionId, string | null][])
    return (key: SessionId) => known.get(key) || key
  }, [titles])
  const scopeVersion = useSessions((list) => {
    if (id !== undefined) {
      const entries = [`${id}/${String(revision ?? list.byId[id]?.projectionValues?.sessionSpendRevision ?? -1)}`]
      for (const key of list.ids) {
        const entry = list.byId[key]
        if (payerOf(entry) === id) entries.push(`${key}/${String(entry?.projectionValues?.sessionSpendRevision ?? -1)}`)
      }
      return digestRevisions(entries)
    }
    return digestRevisions(list.ids.map(key =>
      `${key}/${String(list.byId[key]?.projectionValues?.sessionSpendRevision ?? -1)}`))
  })
  const [fetched, setFetched] = useState(() => ({ id, scope: scopeVersion }))
  const immediate = id !== fetched.id || (id !== undefined && !running)
  useEffect(() => {
    if (scopeVersion === fetched.scope && id === fetched.id) return
    if (immediate) {
      setFetched({ id, scope: scopeVersion })
      return
    }
    const timer = setTimeout(() => { setFetched({ id, scope: scopeVersion }) }, REFETCH_COALESCE_MS)
    return () => { clearTimeout(timer) }
  }, [scopeVersion, fetched.scope, id, fetched.id, immediate])
  const activeScope = immediate ? scopeVersion : fetched.scope
  const result = useResource<'cost-history'>(`dsh-resource://cost-history/all?t=${tick}&scope=${activeScope}`)
  const data = useRetained(result.value)
  const wallet = useWallet(state => state)
  const bound = wallet !== undefined
  useEffect(() => bound ? inspectHistory() : undefined, [bound, inspectHistory])
  const limits = useSpending(state => state)
  useEffect(() => {
    const timer = setInterval(() => { setNow(Date.now()) }, running ? 1000 : 30_000)
    return () => { clearInterval(timer) }
  }, [running])
  useEffect(() => { setNow(Date.now()) }, [data])
  const history = useMemo(() => data ? chargesOf(data.series) : [], [data])
  // Rolling periods advance once a minute, so the per-second clock does not rebuild every chart.
  const start = period === 'all' ? 0 : period === 'today' ? new Date(now).setHours(0, 0, 0, 0)
    : Math.floor(now / 60_000) * 60_000 - Number(period) * day
  const all = useMemo(() => history.filter(row => row.time >= start), [history, start])
  const rows = useMemo(() => id ? all.filter(r => r.billingId === id) : all, [all, id])
  const samples = useMemo(() => balances(wallet?.data?.samples ?? [], start), [wallet?.data, start])
  const audit = useMemo(() => reconcile(all, samples), [all, samples])
  const latestWallet = wallet?.data?.samples.at(-1)?.time
  const billed = useMemo(() => new Map(data?.series.map(item => [item.sessionId, item.billingId])), [data])
  const live = limits.failed ? [] : limits.data?.live?.filter(item =>
    id === undefined || item.sessionId === id || billed.get(item.sessionId) === id) ?? []
  const summary = period === 'all' && data === undefined ? usage : undefined
  const unknown = summary?.unpricedRequests ?? rows.filter(row => row.cost === null).length
  const total = summary ? Math.round(summary.total * 1_000_000) : sum(rows)
  const share = useMemo(() => {
    if (id === undefined) return undefined
    const account = sum(all)
    return account ? sum(rows) / account : null
  }, [all, rows, id])
  const unavailable = data?.unavailable.length ?? 0
  const conversations = useMemo(() => new Set(rows.map(row => row.billingId)).size, [rows])
  const { query, kind, origin, unpriced, sort } = view
  const requests = useMemo(() => selectRequests(rows, { ...allRequests, query, kind, origin, unpriced, sort }),
    [rows, query, kind, origin, unpriced, sort])
  const change = useCallback((patch: Partial<RequestView>) => { setView(previous => ({ ...previous, page: 0, ...patch })) }, [])
  const selectOrigin = useCallback((next: SpendOrigin | '') => { change({ origin: next }) }, [change])
  const selectKind = useCallback((next: SpendKind | '') => { change({ kind: next }) }, [change])
  const options = [{ value: 'all', label: t('cost.all') }, ...(id ? [{ value: 'today', label: t('cost.today') }] : []),
    ...ranges.filter(n => !id || n === '7' || n === '30').map(value => ({ value, label: t(`balance.${value}`) }))]
  const refresh = () => { setFetched({ id, scope: scopeVersion }); update(n => n + 1); refreshLimits(); setNow(Date.now()) }
  const jump = (name: string) => {
    const section = root.current?.querySelector<HTMLElement>(`[data-cost-section='${name}']`)
    section?.scrollIntoView()
    section?.focus({ preventScroll: true })
  }
  const failures = [result.status === 'failed' && t('cost.failed'), limits.failed && t('spending.failed')].filter(text => text !== false)
  const filtered = requests.length !== rows.length
  return <div className={css.report} ref={root} data-conversation-composer-overlay={id ? '' : undefined}>
    <div className={css.body}>
      <div className={css.toolbar}>
        <div className={css.segment} role="group" aria-label={t('cost.range')}>{options.map(option => <button type="button" key={option.value}
          aria-pressed={option.value === period} onClick={() => { setPeriod(option.value); change({}) }}>{option.label}</button>)}</div>
        <span className={css.scope} title={id && label(id)}>{id ? label(id) : t('cost.conversations', { count: conversations })}</span>
        {rows.length > 0 && <nav className={css.jump} aria-label={t('cost.jump')}>{Object.entries(sections).map(([name, key]) =>
          <button type="button" key={name} onClick={() => { jump(name) }}>{t(key)}</button>)}</nav>}
        <div className={css.actions}>
          <Button size="sm" onClick={refresh}>{t('balance.refresh')}</Button>
          <Button size="sm" variant="outline" disabled={!requests.length || exporting === 'busy'} title={t('cost.exportHint', { count: requests.length })}
            onClick={() => {
              setExporting('busy')
              void saveCsv(requests).then(() => { setExporting(undefined) }, () => { setExporting('failed') })
            }}>{t('cost.export')}</Button>
        </div>
      </div>
      {failures.length > 0 && <div role="alert" className={css.notice}>{failures.join(' ')}<Button size="sm" onClick={refresh}>{t('spending.retry')}</Button></div>}
      {exporting === 'failed' && <div role="alert" className={css.notice}>{t('cost.exportFailed')}</div>}
      {unavailable > 0 && <div role="alert" className={css.notice}>{t('cost.partial', { count: unavailable })}</div>}
      {data === undefined && summary === undefined ? result.status !== 'failed' && <p role="status">{t('cost.loading')}</p> :
        <CostSummary id={id} rows={rows} all={all} loaded={data !== undefined} total={total} requests={summary?.requests ?? rows.length}
          unknown={unknown} partial={unknown > 0 || unavailable > 0} live={live} running={running} now={now} audit={audit} t={t} />}
      {data && <>
        <div className={css.meta}>
          <small>{t('cost.note')}
            {start > 0 && <span> · {t('cost.range')} {new Date(start).toLocaleString()} – {new Date(now).toLocaleString()}</span>}
            {latestWallet !== undefined && <span> · {t('balance.current')} {new Date(latestWallet).toLocaleString()}</span>}</small>
          {filtered && <div className={css.filtered} role="status">
            <span>{t('cost.filtered', { count: requests.length, total: rows.length })}</span>
            <Button size="sm" onClick={() => { jump('details') }}>{t('cost.viewDetails')}</Button>
            <Button size="sm" onClick={() => { change({ ...allRequests, sort }) }}>{t('cost.clearFilter')}</Button></div>}
        </div>
        {rows.length === 0 ? <p className={css.card}>{t('cost.empty')}</p> : <>
          <CostSources rows={rows} selected={origin} select={selectOrigin} t={t} />
          <CostTrends id={id} rows={rows} all={all} period={period} label={label} samples={samples} showSession={showSession} t={t} />
        </>}
        <div className={css.pair} data-cost-section="makeup" tabIndex={-1} role="group" aria-label={t('cost.jumpMakeup')}>
          <CostMakeup rows={rows} share={share} audit={audit} selected={kind} select={selectKind} t={t} />
          {limits.data && <CostLimits data={limits.data} useResource={useResource} t={t} start={start} account={!id} />}
        </div>
        {rows.length > 0 && <>
          <CostRequests rows={rows} t={t} />
          {id && <CostTurns rows={rows} t={t} />}
          <CostDetails rows={requests} view={view} change={change} t={t} />
        </>}
      </>}
    </div>
  </div>
}

/** @param props - Selection and session revision. @returns The active conversation's cost tab. */
export function SessionCosts(props: PropsRuntime<'conversation.view'> & Shared) {
  const { sessionId, useProjection, useResource, useSession } = props
  const billingId = props.useSessions((list) => {
    return payerOf(list.byId[sessionId]) ?? sessionId
  })
  const revision = useProjection('sessionSpendRevision')
  const running = useSession(value => value.running)
  const usage = useResource<'session-cost'>(`dsh-resource://session-cost/${encodeURIComponent(billingId)}?v=${revision ?? 0}`)
  return <Report {...props} key={billingId} id={billingId} revision={revision} running={running} usage={usage.value} />
}

/** @param props - Account menu visibility and owner callbacks. @returns Account report with a fixed, accessible close action. */
export function AccountCosts(props: PropsRuntime<'shell.overlay'> & Shared) {
  const open = props.useCostsOpen(value => value)
  return <Modal open={open} title={props.t('cost.title')} closeLabel={props.t('close')} onClose={props.closeCosts} enter="fade"
    className={css.dialog ?? ''} contentClassName={css.content ?? ''}>{open && <Report {...props} />}</Modal>
}
