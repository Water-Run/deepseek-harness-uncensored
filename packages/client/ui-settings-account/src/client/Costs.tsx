/**
 * Costs are read on demand with deadline-throttled live refreshes.
 * The left column is the time bar over the widget grid; the right column keeps the ledger and analysis views.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, IconRefreshOutlineRegular, Modal, SegmentedControl, StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CostRangePreference, CostWidgetPlacement } from '@deepseek-ai/dsh-costs/types'
import type { SessionSpendUsage, SpendKind, SpendOrigin, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'
import type { SpendingState } from './spending-controller.ts'
import type { registerBalance } from './balance.ts'
import type { CostIndex, CostLedgerStore, CostScope, CostWindow } from './cost-ledger.ts'
import type { CostLayoutController } from './cost-layout.ts'
import type { CostPresetId } from './cost-widgets.ts'
import type { CostWidgetProps } from './cost-widget-props.ts'
import { balances, chargesOf, payerOf, reconcile, sum, type Charge } from './cost-report.ts'
import { resolveCostWindow, resolveTier } from './cost-window.ts'
import { CostSources, CostSummary, CostTrends } from './CostOverview.tsx'
import { allRequests, selectRequests, type RequestView } from './CostDetails.tsx'
import { CostLimits, CostMakeup, CostRequests } from './CostAnalysis.tsx'
import { CostLedger } from './CostLedger.tsx'
import { CostGrid } from './CostGrid.tsx'
import { CostTimeBar } from './CostTimeBar.tsx'
import { CostWidget, CostWidgetScope } from './CostWidgets.tsx'
import css from './Costs.module.css'

type Wallet = ReturnType<typeof registerBalance>
/** Cost views share one access grant and the existing balance and limit controllers. */
export interface CostInjected {
  hooks: { spending: SnapshotStore<SpendingState>; wallet: Wallet['history']; costsOpen: SnapshotStore<boolean>; ledger: CostLedgerStore; layout: CostLayoutController }
  /** Layout writes of the cost panel. */
  layoutWrites: {
    preset: (id: CostPresetId) => Promise<boolean>
    widgets: (widgets: readonly CostWidgetPlacement[]) => Promise<boolean>
    range: (range: CostRangePreference) => Promise<boolean>
    discard: () => void
  }
  /** The shared aggregation index for one window and scope. */
  ledgerIndex: (window: CostWindow, scope?: CostScope) => CostIndex
  /** Replace the shared ledger from a full history read; the fallback path uses it. */
  feedLedger: (series: readonly SpendSeries[], unavailable: readonly SessionId[]) => void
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
type ViewMode = 'ledger' | 'analysis'

const REFETCH_COALESCE_MS = 1_500
/** Address of the shared ledger stream; every reader of one panel shares one open stream. */
const COST_STREAM_ADDRESS = 'dsh-resource://cost-stream/ledger'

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

function useRetained<T>(value: T | undefined) {
  const last = useRef<T | undefined>(undefined)
  useEffect(() => { if (value !== undefined) last.current = value }, [value])
  return value ?? last.current
}

function LedgerSkeleton({ label }: { label: string }) {
  return (
    <div className={css.skeletonWrap} role="status" aria-label={label} aria-busy="true">
      <div className={css.skeletonKpis}>
        {[0, 1, 2, 3, 4].map(item => (
          <div key={item} className={css.skeletonCard}>
            <span className={css.skeletonBar} />
            <span className={css.skeletonBarLg} />
          </div>
        ))}
      </div>
      <div className={css.card}>
        <div className={css.skeletonToolbar}><span className={css.skeletonBar} /><span className={css.skeletonBarWide} /></div>
        {[0, 1, 2, 3, 4, 5].map(item => (
          <div key={item} className={css.skeletonRow}>
            <span className={css.skeletonBarWide} />
            <span className={css.skeletonBarShort} />
          </div>
        ))}
      </div>
    </div>
  )
}

function Report({ id, revision, running = false, usage, useSessions, useResource, t, useWallet, useSpending, useLayout,
  useLedger, ledgerIndex, feedLedger, inspectHistory, layoutWrites, refreshLimits, showSession, saveCsv }: ReportProps) {
  const root = useRef<HTMLDivElement>(null)
  const [mode, setMode] = useState<ViewMode>('ledger')
  const [view, setView] = useState(allRequests)
  const [exporting, setExporting] = useState<'busy' | 'failed'>()
  const [tick, update] = useState(0)
  const [now, setNow] = useState(Date.now)
  const layoutState = useLayout(state => state)
  const range = layoutState.layout.range
  const session = id !== undefined
  const period = resolveTier(range.tier, session)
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

  // Deadline throttle: bursts during active turns coalesce into one refetch per interval without starving continuous streams.
  const [fetched, setFetched] = useState(() => ({ id, scope: scopeVersion }))
  const throttleRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latestScopeRef = useRef({ id, scope: scopeVersion })
  latestScopeRef.current = { id, scope: scopeVersion }
  const immediate = id !== fetched.id || (id !== undefined && !running)
  useEffect(() => {
    if (scopeVersion === fetched.scope && id === fetched.id) {
      if (throttleRef.current !== undefined) { clearTimeout(throttleRef.current); throttleRef.current = undefined }
      return
    }
    if (immediate) {
      if (throttleRef.current !== undefined) { clearTimeout(throttleRef.current); throttleRef.current = undefined }
      setFetched({ id, scope: scopeVersion })
      return
    }
    if (throttleRef.current === undefined) {
      throttleRef.current = setTimeout(() => {
        throttleRef.current = undefined
        setFetched(latestScopeRef.current)
      }, REFETCH_COALESCE_MS)
    }
  }, [scopeVersion, fetched.scope, id, fetched.id, immediate])
  useEffect(() => () => {
    if (throttleRef.current !== undefined) { clearTimeout(throttleRef.current); throttleRef.current = undefined }
  }, [])

  const activeScope = immediate ? scopeVersion : fetched.scope
  const result = useResource<'cost-history'>(`dsh-resource://cost-history/all?t=${tick}&scope=${activeScope}`)
  const loading = result.status === 'loading'
  const data = useRetained(result.value)
  const wallet = useWallet(state => state)
  const bound = wallet !== undefined
  useEffect(() => bound ? inspectHistory() : undefined, [bound, inspectHistory])
  const limits = useSpending(state => state)
  const hasLive = !limits.failed && (limits.data?.live?.length ?? 0) > 0
  useEffect(() => {
    const timer = setInterval(() => { setNow(Date.now()) }, running || hasLive ? 1000 : 30_000)
    return () => { clearInterval(timer) }
  }, [running, hasLive])
  useEffect(() => { setNow(Date.now()) }, [data])
  const history = useMemo(() => data ? chargesOf(data.series) : [], [data])
  // One window drives every widget, the ledger and the export; the handles narrow it inside the tier.
  const sampling = resolveCostWindow(range, { now, session })
  const start = sampling.from
  const all = useMemo(() => history.filter(row => row.time >= sampling.from && row.time <= sampling.to),
    [history, sampling.from, sampling.to])
  const rows = useMemo(() => id ? all.filter(r => r.billingId === id) : all, [all, id])
  // Widgets and the reconciliation read the shared ledger: the stream feeds it, and a full history read stands in
  // while no stream is open.
  const stream = useResource<'cost-stream'>(layoutState.layout.widgets.length > 0 ? COST_STREAM_ADDRESS : '')
  const ledgerState = useLedger(state => state)
  useEffect(() => {
    if (stream.status === 'live' || stream.status === 'loading' || data === undefined) return
    feedLedger(data.series, data.unavailable)
  }, [stream.status, data, feedLedger])
  const scope = useMemo<CostScope | undefined>(() => id === undefined ? undefined
    : { key: 'bill:' + id, accept: row => row.billingId === id }, [id])
  const index = ledgerIndex(sampling, scope)
  const ledgerRows = useMemo(() => [...ledgerState.sessions.values()].flat(), [ledgerState])
  const windowRows = useMemo(() => ledgerRows.filter(row => row.time >= sampling.from && row.time < sampling.to),
    [ledgerRows, sampling.from, sampling.to])
  const samples = useMemo(() => balances(wallet?.data?.samples ?? [], start), [wallet?.data, start])
  const audit = useMemo(() => reconcile(windowRows, samples), [windowRows, samples])
  const latestWallet = wallet?.data?.samples.at(-1)?.time
  const billed = useMemo(() => new Map(data?.series.map(item => [item.sessionId, item.billingId])), [data])
  const live = useMemo(() => limits.failed ? [] : limits.data?.live?.filter(item =>
    id === undefined || item.sessionId === id || billed.get(item.sessionId) === id) ?? [], [limits.failed, limits.data, id, billed])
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
  const viewOptions = useMemo(() => [
    { value: 'ledger' as const, label: t('cost.viewLedger') },
    { value: 'analysis' as const, label: t('cost.viewAnalysis') },
  ], [t])
  const widgetProps: CostWidgetProps = {
    index,
    snapshot: ledgerState.snapshot ?? limits.data,
    live: ledgerState.snapshot === undefined ? (limits.failed ? [] : limits.data?.live ?? []) : ledgerState.live,
    unavailable: ledgerState.complete ? ledgerState.unavailable : data?.unavailable ?? [],
    wallet: wallet?.data?.samples ?? [],
    samples, audit, now, bill: id, label, showSession, useResource, t,
  }
  const renderWidget = useCallback((placement: CostWidgetPlacement) => <CostWidget id={placement.id} />, [])
  const refresh = () => {
    if (throttleRef.current !== undefined) { clearTimeout(throttleRef.current); throttleRef.current = undefined }
    setFetched({ id, scope: scopeVersion })
    update(n => n + 1)
    refreshLimits()
    setNow(Date.now())
  }
  const openLedger = () => {
    setMode('ledger')
    requestAnimationFrame(() => {
      const section = root.current?.querySelector<HTMLElement>("[data-cost-section='ledger']")
      section?.scrollIntoView({ block: 'nearest' })
      section?.focus({ preventScroll: true })
    })
  }
  const failures = [result.status === 'failed' && t('cost.failed'), limits.failed && t('spending.failed')].filter(text => text !== false)
  const filtered = requests.length !== rows.length
  const viewId = id ? `cost-view-${id}` : 'cost-view-account'
  return <div className={css.report} ref={root} data-conversation-composer-overlay={id ? '' : undefined} aria-busy={loading || undefined}>
    <div className={css.body}>
      <div className={css.columns}>
        <section className={css.left} aria-label={t('cost.panel')}>
          <CostTimeBar range={range} session={session} now={now} change={(next) => { void layoutWrites.range(next) }} t={t} />
          <CostWidgetScope value={widgetProps}>
            <CostGrid layout={layoutState.layout} render={renderWidget} failed={layoutState.failed}
              editable={layoutState.writable} change={(widgets) => { void layoutWrites.widgets(widgets) }}
              preset={(preset) => { void layoutWrites.preset(preset) }} discard={layoutWrites.discard} t={t} />
          </CostWidgetScope>
        </section>
        <div className={css.right}>
          <div className={css.toolbar}>
            <SegmentedControl id={viewId} size="sm" value={mode} options={viewOptions} label={t('cost.viewMode')} onChange={setMode} />
            <div className={css.actions}>
              <Button size="sm" className={css.refreshBtn} aria-busy={loading || undefined} onClick={refresh}>
                <span className={css.btnIcon} aria-hidden="true">
                  {loading ? <StateDot state="ongoing" size={13} /> : <IconRefreshOutlineRegular size={13} />}
                </span>
                <span>{t('balance.refresh')}</span>
              </Button>
              <Button size="sm" variant="outline" disabled={!requests.length || exporting === 'busy'} title={t('cost.exportHint', { count: requests.length })}
                onClick={() => {
                  setExporting('busy')
                  void saveCsv(requests).then(() => { setExporting(undefined) }, () => { setExporting('failed') })
                }}>{t('cost.export')}</Button>
            </div>
            {loading && <span className={css.progressTrack} aria-hidden="true"><span className={css.progressBar} /></span>}
          </div>
          {failures.length > 0 && <div role="alert" className={css.notice}>
            {failures.join(' ')}<Button size="sm" onClick={refresh}>{t('spending.retry')}</Button>
          </div>}
          {exporting === 'failed' && <div role="alert" className={css.notice}>{t('cost.exportFailed')}</div>}
          {unavailable > 0 && <div role="alert" className={css.notice}>{t('cost.partial', { count: unavailable })}</div>}
          {data === undefined && summary === undefined ? (
            result.status !== 'failed' && (mode === 'ledger'
              ? <LedgerSkeleton label={t('cost.loading')} />
              : <div className={css.spinnerPanel} role="status" aria-label={t('cost.loading')}>
                <StateDot state="ongoing" size={20} /><span>{t('cost.loading')}</span>
              </div>)
          ) : (
            <>
              <CostSummary id={id} rows={rows} all={all} loaded={data !== undefined} total={total}
                requests={summary?.requests ?? rows.length}
                unknown={unknown} partial={unknown > 0 || unavailable > 0} live={live} running={running} now={now} audit={audit} t={t} />
              {data && (
                <>
                  <div className={css.meta}>
                    <small>
                      <span>{id ? label(id) : t('cost.conversations', { count: conversations })}</span>
                      {' · '}{t('cost.note')}
                      {start > 0 && <span> · {t('cost.range')} {new Date(start).toLocaleString()} – {new Date(sampling.to).toLocaleString()}</span>}
                      {latestWallet !== undefined && <span> · {t('balance.current')} {new Date(latestWallet).toLocaleString()}</span>}
                      {loading && <span> · {t('cost.updating')}</span>}
                    </small>
                    {filtered && <div className={css.filtered} role="status">
                      <span>{t('cost.filtered', { count: requests.length, total: rows.length })}</span>
                      {mode === 'analysis' && <Button size="sm" onClick={openLedger}>{t('cost.viewDetails')}</Button>}
                      <Button size="sm" onClick={() => { change({ ...allRequests, sort }) }}>{t('cost.clearFilter')}</Button>
                    </div>}
                  </div>
                  {mode === 'ledger' ? (
                    <div id={`${viewId}-ledger-panel`} role="tabpanel" aria-labelledby={`${viewId}-ledger`} className={css.panel}>
                      {rows.length === 0 && live.length === 0
                        ? <p className={css.card}>{t('cost.empty')}</p>
                        : <CostLedger id={id} rows={requests} live={live} billed={billed} view={view} change={change}
                          label={label} showSession={showSession} t={t} />}
                    </div>
                  ) : (
                    <div id={`${viewId}-analysis-panel`} role="tabpanel" aria-labelledby={`${viewId}-analysis`} className={css.panel}>
                      {rows.length === 0 ? <p className={css.card}>{t('cost.empty')}</p> : <>
                        <CostSources rows={rows} selected={origin} select={selectOrigin} t={t} />
                        <CostTrends
                          id={id}
                          rows={rows}
                          all={all}
                          period={period}
                          label={label}
                          samples={samples}
                          showSession={showSession}
                          t={t}
                        />
                      </>}
                      <div className={css.pair} data-cost-section="makeup" tabIndex={-1} role="group" aria-label={t('cost.jumpMakeup')}>
                        <CostMakeup rows={rows} share={share} audit={audit} selected={kind} select={selectKind} t={t} />
                        {limits.data && <CostLimits data={limits.data} useResource={useResource} t={t} start={start} account={!id} />}
                      </div>
                      {rows.length > 0 && <CostRequests rows={rows} t={t} />}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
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
