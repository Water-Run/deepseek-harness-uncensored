/**
 * The cost panel: the time bar and the widget grid on the left, the live billing stream on the right.
 *
 * Every reader samples one window of one shared ledger. The Host change stream feeds that ledger; a full history
 * read stands in while that stream is unavailable.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Modal, StateDot, useNarrowViewport } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CostRangePreference, CostWidgetPlacement } from '@deepseek-ai/dsh-costs/types'
import type { SpendPeriod, SpendSeries } from '@deepseek-ai/dsh-spend-limit/types'
import type { SpendingState } from './spending-controller.ts'
import type { registerBalance } from './balance.ts'
import { between, type CostIndex, type CostLedgerStore, type CostScope, type CostWindow } from './cost-ledger.ts'
import type { CostLayoutController } from './cost-layout.ts'
import type { CostPresetId } from './cost-widgets.ts'
import type { CostWidgetProps } from './cost-widget-props.ts'
import { balances, payerOf, reconcile, type Charge } from './cost-report.ts'
import { resolveCostWindow, resolveTier, tierWindow } from './cost-window.ts'
import { CostGrid } from './CostGrid.tsx'
import { CostStream } from './CostStream.tsx'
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
  /** Every priced row the shared ledger holds, oldest first; the store caches the sorted view per version. */
  ledgerRows: () => readonly Charge[]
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
}

const REFETCH_COALESCE_MS = 1_500
/** Container width at or below which the report collapses into the tabbed single-column view. */
const SINGLE_COLUMN_WIDTH = 740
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
  const session = id !== undefined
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
  // The Host stream owns the ledger; a full history read stands in only while that stream is unavailable.
  const stream = useResource<'cost-stream'>(COST_STREAM_ADDRESS)
  const fallback = stream.status === 'none' || stream.status === 'failed'
  const result = useResource<'cost-history'>(fallback ? `dsh-resource://cost-history/all?t=${tick}&scope=${activeScope}` : '')
  const data = result.status === 'live' ? result.value : undefined
  const wallet = useWallet(state => state)
  const bound = wallet !== undefined
  useEffect(() => bound ? inspectHistory() : undefined, [bound, inspectHistory])
  const limits = useSpending(state => state)
  const ledgerState = useLedger(state => state)
  const snapshot = fallback ? limits.data : ledgerState.snapshot ?? limits.data
  const quota = snapshot?.windows.find(entry => entry.period === period) ?? snapshot?.windows[0]
  const readings = fallback && limits.failed ? [] : snapshot?.live ?? []
  useEffect(() => {
    const timer = setInterval(() => { setNow(Date.now()) }, running || readings.length > 0 ? 1000 : 30_000)
    return () => { clearInterval(timer) }
  }, [running, readings.length])
  useEffect(() => { setNow(Date.now()) }, [data])
  useEffect(() => {
    if (!fallback || data === undefined) return
    feedLedger(data.series, data.unavailable)
  }, [fallback, data, feedLedger])
  // One window drives every widget, the stream and the export; the handles narrow it inside the tier.
  const allRows = useMemo(() => ledgerRows(), [ledgerRows, ledgerState.sessions])
  const billed = useMemo(() => {
    const owners = new Map(payers)
    for (const [key, items] of ledgerState.sessions) if (items[0]) owners.set(key, items[0].billingId)
    return owners
  }, [ledgerState.sessions, payers])
  const inFlight = useMemo(() => readings.filter(item => id === undefined || item.sessionId === id
    || billed.get(item.sessionId) === id), [readings, id, billed])
  const lastSample = wallet?.data?.samples.at(-1)?.time ?? 0
  const now = inFlight.reduce((latest, item) => Math.max(latest, item.time + 1),
    Math.max(clock, (allRows.at(-1)?.time ?? 0) + 1, lastSample + 1))
  const firstCharge = useMemo(() => id === undefined ? allRows[0] : allRows.find(row => row.billingId === id), [id, allRows])
  const firstSample = id === undefined ? wallet?.data?.samples[0]?.time : undefined
  const earliest = inFlight.reduce((first, item) => Math.min(first, item.time), Math.min(firstCharge?.time ?? now, firstSample ?? now))
  const sampling = resolveCostWindow(range, { now, session, earliest })
  const historyFrom = tierWindow(resolveTier(range.tier, session), now, earliest).from
  const start = sampling.from
  const scope = useMemo<CostScope | undefined>(() => id === undefined ? undefined
    : { key: 'bill:' + id, accept: row => row.billingId === id }, [id])
  const index = ledgerIndex(sampling, scope)
  const windowRows = useMemo(() => between(allRows, sampling.from, sampling.to),
    [allRows, sampling.from, sampling.to])
  const rows = useMemo(() => id === undefined ? windowRows : windowRows.filter(row => row.billingId === id),
    [windowRows, id])
  const sampleEnd = sampling.to > lastSample ? Infinity : sampling.to
  const samples = useMemo(() => balances(wallet?.data?.samples ?? [], { from: start, to: sampleEnd }), [wallet?.data, start, sampleEnd])
  const audit = useMemo(() => reconcile(windowRows, samples), [windowRows, samples])
  const live = useMemo(() => inFlight.filter(item => item.time >= sampling.from && item.time < sampling.to),
    [inFlight, sampling.from, sampling.to])
  const unavailable = ledgerState.complete ? ledgerState.unavailable : data?.unavailable ?? []
  const loading = !ledgerState.complete && (stream.status === 'loading' || result.status === 'loading')
  const refreshing = stream.status === 'loading' || result.status === 'loading'
  const failures = [fallback && result.status === 'failed' && t('cost.failed'), limits.failed && t('spending.failed')]
    .filter((text): text is string => text !== false)
  const widgetProps: CostWidgetProps = {
    index, snapshot, quota, historyFrom, choosePeriod, live, unavailable,
    samples, audit, now, bill: id, label, showSession, useResource, t,
  }
  const renderWidget = useCallback((placement: CostWidgetPlacement) => <CostWidget id={placement.id} />, [])
  const refresh = useCallback(() => {
    if (throttleRef.current !== undefined) { clearTimeout(throttleRef.current); throttleRef.current = undefined }
    setFetched({ id, scope: scopeVersion })
    update(n => n + 1)
    refreshLimits()
    setNow(Date.now())
  }, [id, scopeVersion, refreshLimits])
  return (
    <div
      ref={reportRef}
      className={css.report}
      data-conversation-composer-overlay={id ? '' : undefined}
      data-conversation-composer-hidden={id ? '' : undefined}
      data-mobile-tab={singleColumn ? mobileTab : undefined}
      aria-busy={loading || undefined}
    >
      <div className={css.body}>
        {singleColumn && (
          <div className={css.mobileTabsBar}>
            <div className={css.mobileTabs} role="tablist" aria-label={t('cost.viewMode')}>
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
                change={(next) => { void layoutWrites.range(next) }} t={t} />
              <CostWidgetScope value={widgetProps}>
                <CostGrid layout={layoutState.layout} render={renderWidget} failed={layoutState.failed}
                  editable={layoutState.writable} change={(widgets) => { void layoutWrites.widgets(widgets) }}
                  preset={(preset) => { void layoutWrites.preset(preset) }} discard={layoutWrites.discard} t={t} />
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

/** @param props - Account menu visibility and owner callbacks. @returns Account report with a fixed, accessible close action. */
export function AccountCosts(props: PropsRuntime<'shell.overlay'> & Shared) {
  const open = props.useCostsOpen(value => value)
  return <Modal open={open} mobileFullscreen title={props.t('cost.title')} closeLabel={props.t('close')} onClose={props.closeCosts} enter="fade"
    className={css.dialog as string} contentClassName={css.content as string}>{open && <Report {...props} />}</Modal>
}
