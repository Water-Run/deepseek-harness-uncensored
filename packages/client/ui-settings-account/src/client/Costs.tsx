/**
 * The cost panel: the time bar and the widget grid on the left, the live billing stream on the right.
 *
 * Every reader samples one window of one shared ledger, which holds the open bill. The Host change stream feeds that
 * ledger; a history read stands in while that stream is unavailable. The clock advances the window every second, so
 * everything below receives rows and readings that keep their identity until they change.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { StateDot, useNarrowViewport } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CostRangePreference, CostWidgetPlacement } from '@deepseek-ai/dsh-costs/types'
import type { SpendLive, SpendPeriod, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'
import type { SpendingState } from './spending-controller.ts'
import type { registerBalance } from './balance.ts'
import { atIndex } from './chart-data.ts'
import { firstAt, type CostIndex, type CostLedgerStore, type CostScope, type CostWindow } from './cost-ledger.ts'
import type { CostLayoutController } from './cost-layout.ts'
import { FIXED_COST_WIDGETS, normalizeWidgetSize, type CostPresetId } from './cost-widgets.ts'
import type { CostWidgetProps } from './cost-widget-props.ts'
import { balances, payerOf, type Charge } from './cost-report.ts'
import { resolveCostWindow, resolveTier, tierWindow } from './cost-window.ts'
import { CostGrid } from './CostGrid.tsx'
import { CostWidgetSkeleton } from './CostSkeleton.tsx'
import { CostStream } from './CostStream.tsx'
import { CostTimeBar } from './CostTimeBar.tsx'
import { CostTimeline } from './CostTimeline.tsx'
import { CostWidget, CostWidgetScope } from './CostWidgets.tsx'
import css from './Costs.module.css'

type Wallet = ReturnType<typeof registerBalance>
/** Cost views share one access grant and the existing balance and limit controllers. */
export interface CostInjected {
  hooks: { spending: SnapshotStore<SpendingState>; wallet: Wallet['history']; ledger: CostLedgerStore; layout: CostLayoutController }
  /** Layout writes of the cost panel. */
  layoutWrites: {
    preset: (id: CostPresetId) => Promise<boolean>
    widgets: (widgets: readonly CostWidgetPlacement[]) => Promise<boolean>
    range: (range: CostRangePreference) => Promise<boolean>
    discard: () => void
  }
  /** The shared aggregation index for one window and scope. */
  ledgerIndex: (window: CostWindow, scope?: CostScope) => CostIndex
  /** Every priced row the shared ledger holds, oldest first; the store caches the sorted view per version. */
  ledgerRows: () => readonly Charge[]
  /** Replace one bill in the shared ledger from a history read; the fallback path uses it. */
  feedLedger: (billingId: SessionId, series: readonly SpendSeries[], unavailable: readonly SessionId[]) => void
  inspectHistory: Wallet['inspectHistory']
  refreshLimits: () => void
  showSession: (id: SessionId) => void
  saveCsv: (rows: Charge[]) => Promise<void>
}

type Shared = PropsLocale<'settings.account'> & InjectFace<CostInjected>
type ReportProps = Shared & Pick<PropsRuntime<'conversation.view'>, 'useSessions' | 'useResource'> & {
  id: SessionId
  revision?: number | undefined
  running?: boolean
}

const REFETCH_COALESCE_MS = 1_500
/** Container width at or below which the report collapses into the tabbed single-column view. */
const SINGLE_COLUMN_WIDTH = 680
const NO_READINGS: readonly SpendLive[] = []
const NO_SESSIONS: readonly SessionId[] = []

/** Rows inside a window, as the same array while the window's edges cross no settlement. */
function useRowsWithin(rows: readonly Charge[], { from, to }: CostWindow): readonly Charge[] {
  const first = firstAt(rows, from)
  const end = Math.max(first, firstAt(rows, to))
  return useMemo(() => first === 0 && end === rows.length ? rows : rows.slice(first, end), [rows, first, end])
}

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

function Report({ id, revision, running = false, useSessions, useResource, t, useWallet, useSpending, useLayout,
  useLedger, ledgerIndex, ledgerRows, feedLedger, inspectHistory, layoutWrites, refreshLimits, showSession, saveCsv }: ReportProps) {
  const [tick, update] = useState(0)
  const [clock, setNow] = useState(Date.now)
  const [period, choosePeriod] = useState<SpendPeriod>('1d')
  const narrow = useNarrowViewport()
  const reportRef = useRef<HTMLDivElement>(null)
  const [reportWidth, setReportWidth] = useState(0)
  useEffect(() => {
    const element = reportRef.current
    if (element === null || typeof ResizeObserver === 'undefined') return
    const measure = (): void => { setReportWidth(element.clientWidth) }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [])
  const singleColumn = reportWidth > 0 ? reportWidth <= SINGLE_COLUMN_WIDTH : narrow
  const [mobileTab, setMobileTab] = useState<'charts' | 'stream'>('charts')
  const layoutState = useLayout(state => state)
  const range = layoutState.layout.range
  const session = true
  // Session rows change on every streamed event. The report depends only on their titles and billing.
  const metadata = useSessions(list => JSON.stringify(Object.values(list.byId)
    .map(entry => [entry.id, entry.displayTitle, payerOf(entry)])))
  const { label, payers } = useMemo(() => {
    const known = new Map<SessionId, string>()
    const payers = new Map<SessionId, SessionId>()
    for (const [key, title, payer] of JSON.parse(metadata) as [SessionId, string | null, SessionId | null][]) {
      if (title) known.set(key, title)
      if (payer) payers.set(key, payer)
    }
    return { label: (key: SessionId) => known.get(key) ?? key, payers }
  }, [metadata])
  const scopeVersion = useSessions((list) => {
    const entries = [`${id}/${String(revision ?? list.byId[id]?.projectionValues?.sessionSpendRevision ?? -1)}`]
    for (const key of list.ids) {
      const entry = list.byId[key]
      if (payerOf(entry) === id) entries.push(`${key}/${String(entry?.projectionValues?.sessionSpendRevision ?? -1)}`)
    }
    return digestRevisions(entries)
  })

  // Deadline throttle: bursts during active turns coalesce into one refetch per interval without starving continuous streams.
  const [fetched, setFetched] = useState(() => ({ id, scope: scopeVersion }))
  const throttleRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latestScopeRef = useRef({ id, scope: scopeVersion })
  latestScopeRef.current = { id, scope: scopeVersion }
  const immediate = id !== fetched.id || !running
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
  const bill = encodeURIComponent(id)
  // The Host stream owns the bill's rows; a history read stands in only while that stream is unavailable. A manual
  // refresh changes the address, which reopens the stream and reads the bill again.
  const stream = useResource<'cost-stream'>(`dsh-resource://cost-stream/${bill}?t=${tick}`)
  const fallback = stream.status === 'none' || stream.status === 'failed'
  const result = useResource<'cost-history'>(fallback ? `dsh-resource://cost-history/${bill}?t=${tick}&scope=${activeScope}` : '')
  const data = result.status === 'live' ? result.value : undefined
  const wallet = useWallet(state => state)
  const bound = wallet !== undefined
  useEffect(() => bound ? inspectHistory() : undefined, [bound, inspectHistory])
  const limits = useSpending(state => state)
  const ledgerState = useLedger(state => state)
  const snapshot = fallback ? limits.data : ledgerState.snapshot ?? limits.data
  const quota = snapshot?.windows.find(entry => entry.period === period) ?? snapshot?.windows[0]
  const readings = fallback && limits.failed ? [] : snapshot?.live ?? NO_READINGS
  useEffect(() => {
    const timer = setInterval(() => { setNow(Date.now()) }, running || readings.length > 0 ? 1000 : 30_000)
    return () => { clearInterval(timer) }
  }, [running, readings.length])
  useEffect(() => { setNow(Date.now()) }, [data])
  useEffect(() => {
    if (!fallback || data === undefined) return
    feedLedger(id, data.series, data.unavailable)
  }, [fallback, data, feedLedger, id])
  // One window drives every widget, the stream and the export; the handles narrow it inside the tier.
  const billRows = useMemo(() => ledgerRows().filter(row => row.billingId === id), [ledgerRows, ledgerState.sessions, id])
  const billed = useMemo(() => {
    const owners = new Map(payers)
    for (const [key, items] of ledgerState.sessions) owners.set(key, atIndex(items, 0).billingId)
    return owners
  }, [ledgerState.sessions, payers])
  const inFlight = useMemo(() => readings.filter(item => item.sessionId === id
    || billed.get(item.sessionId) === id), [readings, id, billed])
  const lastSample = wallet?.data?.samples.at(-1)?.time ?? 0
  const now = inFlight.reduce((latest, item) => Math.max(latest, item.time + 1),
    Math.max(clock, (billRows.at(-1)?.time ?? 0) + 1, lastSample + 1))
  const earliest = inFlight.reduce((first, item) => Math.min(first, item.time), billRows[0]?.time ?? now)
  const sampling = resolveCostWindow(range, { now, session, earliest })
  const tierSpan = tierWindow(resolveTier(range.tier, session), now, earliest)
  const historyFrom = tierSpan.from
  const start = sampling.from
  const scope = useMemo<CostScope>(() => ({ key: 'bill:' + id, accept: row => row.billingId === id }), [id])
  const index = ledgerIndex(sampling, scope)
  const tierRows = useRowsWithin(billRows, tierSpan)
  const rows = useRowsWithin(billRows, sampling)
  const latestWallet = wallet?.data?.samples.at(-1)?.wallets.find(entry => entry.currency === 'CNY')
  const sampleEnd = sampling.to > lastSample ? Infinity : sampling.to
  const samples = useMemo(() => balances(wallet?.data?.samples ?? [], { from: start, to: sampleEnd }), [wallet?.data, start, sampleEnd])
  const live = useMemo(() => inFlight.filter(item => item.time >= sampling.from && item.time < sampling.to),
    [inFlight, sampling.from, inFlight.length > 0 ? sampling.to : 0])
  const complete = ledgerState.bills.has(id)
  const unavailable = ledgerState.bills.get(id) ?? NO_SESSIONS
  const refreshing = stream.status === 'loading' || result.status === 'loading'
  // History that arrived but has not reached the ledger yet still counts as loading.
  const loading = !complete && (refreshing || data !== undefined)
  const received = ledgerState.reading.get(id)
  const historyFailed = fallback && result.status === 'failed'
  const failures = useMemo(() => [historyFailed && t('cost.failed'), limits.failed && t('spending.failed')]
    .filter((text): text is string => text !== false), [historyFailed, limits.failed, t])
  const widgetProps = useMemo<CostWidgetProps>(() => ({
    index, rows, snapshot, quota, historyFrom, choosePeriod, live, unavailable,
    samples, latestWallet, audit: undefined, bill: id, label, showSession, useResource, t,
  }), [index, rows, snapshot, quota, historyFrom, live, unavailable, samples, latestWallet, id, label, showSession, useResource, t])
  const renderWidget = useCallback((placement: CostWidgetPlacement) => loading
    ? <CostWidgetSkeleton size={normalizeWidgetSize(placement.id, placement.size)} />
    : <CostWidget id={placement.id} />, [loading])
  const refresh = useCallback(() => {
    if (throttleRef.current !== undefined) { clearTimeout(throttleRef.current); throttleRef.current = undefined }
    setFetched({ id, scope: scopeVersion })
    update(n => n + 1)
    refreshLimits()
    setNow(Date.now())
  }, [id, scopeVersion, refreshLimits])
  const changeRange = useCallback((next: CostRangePreference) => {
    void layoutWrites.range(next)
  }, [layoutWrites])
  return (
    <div
      ref={reportRef}
      className={css.report}
      data-conversation-composer-overlay=""
      data-conversation-composer-hidden=""
      data-layout={singleColumn ? 'single' : 'split'}
      data-mobile-tab={singleColumn ? mobileTab : undefined}
      aria-busy={loading || undefined}
    >
      <CostTimeline
        rows={tierRows}
        tierSpan={tierSpan}
        range={range}
        change={changeRange}
        loading={!loading ? undefined : received === undefined ? t('cost.loading') : t('cost.loadingRows', { count: received })}
        t={t}
      />
      <div className={css.progress} data-active={refreshing || loading ? 'true' : undefined} aria-hidden="true" />
      <div className={css.body}>
        {singleColumn && (
          <div className={css.mobileTabsBar}>
            <div className={css.mobileTabs} role="tablist" aria-label={t('cost.viewMode')}>
              <span className={css.mobileTabsThumb} data-active={mobileTab} aria-hidden="true" />
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'charts'}
                className={css.mobileTabButton}
                onClick={() => { setMobileTab('charts') }}
              >
                <span>{t('cost.mobileCharts')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'stream'}
                className={css.mobileTabButton}
                onClick={() => { setMobileTab('stream') }}
              >
                <span>{t('cost.mobileStream')}</span>
                {live.length > 0 && (
                  <span className={css.mobileLiveBadge}>
                    <StateDot state="ongoing" size={10} />
                    <span>{live.length}</span>
                  </span>
                )}
              </button>
            </div>
          </div>
        )}
        <div className={css.columns}>
          {(!singleColumn || mobileTab === 'charts') && (
            <section className={css.left} aria-label={t('cost.panel')}>
              <CostTimeBar range={range} session={session} now={now} earliest={earliest}
                change={changeRange} t={t} />
              <CostWidgetScope value={widgetProps}>
                <CostGrid widgets={FIXED_COST_WIDGETS} render={renderWidget} t={t} />
              </CostWidgetScope>
            </section>
          )}
          {(!singleColumn || mobileTab === 'stream') && (
            <div className={css.right}>
              <CostStream id={id} rows={rows} live={live} billed={billed} label={label} showSession={showSession}
                saveCsv={saveCsv} unavailable={unavailable.length} loading={loading} refreshing={refreshing}
                failures={failures} refresh={refresh} fill t={t} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** @param props - Selection and session revision. @returns The active conversation's cost tab. */
export function SessionCosts(props: PropsRuntime<'conversation.view'> & Shared) {
  const { sessionId, useProjection, useSession } = props
  const billingId = props.useSessions((list) => {
    return payerOf(list.byId[sessionId]) ?? sessionId
  })
  const revision = useProjection('sessionSpendRevision')
  const running = useSession(value => value.running)
  return <Report {...props} key={billingId} id={billingId} revision={revision} running={running} />
}
