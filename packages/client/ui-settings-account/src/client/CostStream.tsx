/** The right column: one live billing stream that carries the detail view, its filters and the CSV export. @module */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import {
  Button,
  IconChevronRightOutlineRegular,
  IconChevronUpOutlineRegular,
  IconCloseFillRegular,
  IconRefreshOutlineRegular,
  IconSearchOutlineRegular,
  Input,
  Select,
  StateDot,
  Tooltip,
  useMobileSheet,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendLive } from '@deepseek-ai/dsh-spend-limit/types'
import { CostSegments } from './CostSegments.tsx'
import { CostStreamSkeleton } from './CostSkeleton.tsx'
import { paint } from './CostPlot.tsx'
import { ORIGIN_KEYS } from './cost-widget-props.ts'
import { activities, activityLabels, briefCount, briefMoney, money, origins, percent, type Charge } from './cost-report.ts'
import {
  HEAD_HEIGHT,
  ROW_HEIGHT,
  everyRow,
  filterCostRows,
  groupCostRows,
  layoutOf,
  streamItems,
  summarizeRows,
  trailingGroups,
  visibleRange,
  type CostStreamFilter,
  type CostStreamGranularity,
  type CostStreamGroup,
  type CostStreamMode,
} from './cost-stream-model.ts'
import css from './CostStream.module.css'

type T = PropsLocale<'settings.account'>['t']

/** Viewport height used until the element reports its own; a headless renderer reports none. */
const DEFAULT_VIEWPORT = 560
/** Distance from the top that still counts as following the newest rows. */
const TOP_SLACK = 24
/** Duration of the arrival highlight on newly settled incremental rows. */
const FRESH_HIGHLIGHT_MS = 1_600
/** Maximum newly arrived rows highlighted at once so initial or bulk loads do not flash. */
const MAX_FRESH_BATCH = 20
/** Stream column width below which filters collapse behind the toggle button by default. */
const COMPACT_STREAM_WIDTH = 460

const shortTime = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const shortDateTime = (ms: number) => new Date(ms).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
const hourLabel = (ms: number) => `${shortDateTime(ms)}–${new Date(ms + 3_600_000)
  .toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
const formatDuration = (ms: number, unitMs: string) => ms < 1_000
  ? `${Math.round(ms).toLocaleString()} ${unitMs}`
  : `${(ms / 1_000).toFixed(1)}s`

/** What one billing stream reads and does. */
export interface CostStreamProps {
  /** Bill whose rows the stream shows; undefined for the whole account. */
  id: SessionId | undefined
  /** Window rows of the shared ledger, oldest first. */
  rows: readonly Charge[]
  /** In-flight readings of the conversations this view covers. */
  live: readonly SpendLive[]
  /** Bill of every conversation, for the in-flight rows. */
  billed: ReadonlyMap<SessionId, SessionId>
  /** Display name of a conversation. */
  label: (id: SessionId) => string
  /** Open a conversation. */
  showSession: (id: SessionId) => void
  /** Save the filtered rows as CSV. */
  saveCsv: (rows: Charge[]) => Promise<void>
  /** Conversations whose ledger could not be read. */
  unavailable: number
  /** Whether the first full read is still running; placeholder lines stand in for the rows. */
  loading: boolean
  /** Whether a refresh is running. */
  refreshing: boolean
  /** Failures to show above the stream. */
  failures: readonly string[]
  /** Read the fallback history and the limits again. */
  refresh: () => void
  /** Stretch the stream viewport to fill its parent column height instead of capping at 62vh. */
  fill?: boolean
  /** Locale-bound translate function of the account namespace. */
  t: T
}

/** @param props - Rows, readings and callbacks of one panel. @returns The billing stream with its detail controls. */
export const CostStream = memo(function CostStream({
  id, rows, live, billed, label, showSession, saveCsv, unavailable, loading, refreshing, failures, refresh, fill = false, t,
}: CostStreamProps): ReactElement {
  const streamRef = useRef<HTMLElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<CostStreamMode>(id === undefined ? 'session' : 'turn')
  const [granularity, setGranularity] = useState<CostStreamGranularity>('hour')
  const [filter, setFilter] = useState<CostStreamFilter>(everyRow)
  const compactPhone = useMobileSheet()
  const [streamWidth, setStreamWidth] = useState(0)
  useEffect(() => {
    const element = streamRef.current
    if (element === null || typeof ResizeObserver === 'undefined') return
    const measure = (): void => { setStreamWidth(element.clientWidth) }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [])
  const compactStream = compactPhone || (streamWidth > 0 && streamWidth < COMPACT_STREAM_WIDTH)
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const activeFilterCount = (filter.query.trim() !== '' ? 1 : 0)
    + (filter.kind !== '' ? 1 : 0)
    + (filter.origin !== '' ? 1 : 0)
    + (filter.unpriced ? 1 : 0)
  const showFilters = !compactStream || filtersExpanded || activeFilterCount > 0
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())
  const [batches, setBatches] = useState(1)
  const [unread, setUnread] = useState(0)
  const [pinned, setPinned] = useState(true)
  const [exporting, setExporting] = useState<'busy' | 'failed'>()
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set())
  const [scroll, setScroll] = useState({ top: 0, height: DEFAULT_VIEWPORT })
  const position = useRef({ top: 0, height: DEFAULT_VIEWPORT })
  const pinnedRef = useRef(true)
  const seen = useRef(0)
  const knownRows = useRef<ReadonlySet<string> | undefined>(undefined)
  const freshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const filtered = useMemo(() => filterCostRows(rows, filter), [rows, filter])
  const filteredSummary = useMemo(() => summarizeRows(filtered), [filtered])
  const groups = useMemo(() => groupCostRows(filtered, mode, granularity), [filtered, mode, granularity])
  const loaded = useMemo(() => trailingGroups(groups, batches), [groups, batches])
  const items = useMemo(() => streamItems(loaded, collapsed, live), [loaded, collapsed, live])
  const loadedRowKeys = useMemo(() => {
    const keys = new Set<string>()
    for (const item of items) if (item.kind === 'row') keys.add(item.key)
    return keys
  }, [items])
  const layout = useMemo(() => layoutOf(items), [items])
  const range = visibleRange(layout, scroll.top, scroll.height)
  const loadedRows = useMemo(() => loaded.reduce((total, group) => total + group.rows.length, 0), [loaded])
  const conversations = useMemo(() => new Set(filtered.map(row => row.billingId)).size, [filtered])
  const older = groups.length - loaded.length

  const applyScroll = useCallback((offset: number) => {
    const element = viewport.current
    if (!element) return
    const height = element.clientHeight || position.current.height
    position.current = { top: offset, height }
    element.scrollTop = offset
    setScroll({ top: offset, height })
  }, [])

  const onScroll = useCallback(() => {
    const element = viewport.current
    if (element === null || element.clientHeight === 0) return
    const top = element.scrollTop
    const height = element.clientHeight
    const atTop = top <= TOP_SLACK
    if (top !== position.current.top || height !== position.current.height) {
      position.current = { top, height }
      setScroll({ top, height })
    }
    if (atTop !== pinnedRef.current) {
      pinnedRef.current = atTop
      setPinned(atTop)
      if (atTop) setUnread(0)
    }
  }, [])

  const toTop = useCallback(() => {
    pinnedRef.current = true
    setPinned(true)
    setUnread(0)
    applyScroll(0)
  }, [applyScroll])

  useEffect(() => {
    const element = viewport.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (!element.clientHeight || element.clientHeight === position.current.height) return
      if (pinnedRef.current) toTop()
      else onScroll()
    })
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [onScroll, toTop])

  const loadEarlier = useCallback(() => {
    setBatches(count => count + 1)
  }, [])

  // A new grouping or filter restarts the stream at its newest batch and follows it again.
  const signature = `${mode}|${granularity}|${filter.query}|${filter.kind}|${filter.origin}|${String(filter.unpriced)}`
  const lastSignature = useRef(signature)
  const freshScope = `${signature}|${String(batches)}`
  const lastFreshScope = useRef(freshScope)

  useEffect(() => {
    const scopeChanged = lastFreshScope.current !== freshScope
    lastFreshScope.current = freshScope
    const previous = knownRows.current
    knownRows.current = loadedRowKeys
    if (scopeChanged || previous === undefined || previous.size === 0) {
      if (freshTimer.current !== undefined) {
        clearTimeout(freshTimer.current)
        freshTimer.current = undefined
      }
      setFresh(current => current.size === 0 ? current : new Set())
      return
    }
    const added: string[] = []
    for (const key of loadedRowKeys) if (!previous.has(key)) added.push(key)
    if (added.length === 0 || added.length > MAX_FRESH_BATCH) return
    if (freshTimer.current !== undefined) clearTimeout(freshTimer.current)
    setFresh(new Set(added))
    freshTimer.current = setTimeout(() => {
      freshTimer.current = undefined
      setFresh(new Set())
    }, FRESH_HIGHLIGHT_MS)
  }, [loadedRowKeys, freshScope])

  useEffect(() => () => {
    if (freshTimer.current !== undefined) clearTimeout(freshTimer.current)
  }, [])

  useLayoutEffect(() => {
    if (lastSignature.current !== signature) {
      lastSignature.current = signature
      setBatches(1)
      setCollapsed(new Set())
      pinnedRef.current = true
    }
    const previous = seen.current
    seen.current = filtered.length
    if (pinnedRef.current) toTop()
    else if (filtered.length > previous) setUnread(count => count + filtered.length - previous)
  }, [signature, layout.total, filtered.length, toTop])

  const change = useCallback((patch: Partial<CostStreamFilter>) => {
    setFilter(previous => ({ ...previous, ...patch }))
  }, [])
  const clearSearch = useCallback(() => {
    change({ query: '' })
    search.current?.focus()
  }, [change])
  const toggle = useCallback((key: string) => {
    setCollapsed((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])
  const exportCsv = useCallback(() => {
    setExporting('busy')
    void saveCsv(filtered).then(() => { setExporting(undefined) }, () => { setExporting('failed') })
  }, [saveCsv, filtered])

  const modeOptions = useMemo(() => (id === undefined
    ? [
      { value: 'session' as const, label: t('cost.bySession') },
      { value: 'turn' as const, label: t('cost.byTurn') },
      { value: 'time' as const, label: t('cost.byTime') },
      { value: 'request' as const, label: t('cost.byRequest') },
    ]
    : [
      { value: 'turn' as const, label: t('cost.byTurn') },
      { value: 'time' as const, label: t('cost.byTime') },
      { value: 'request' as const, label: t('cost.byRequest') },
    ]), [id, t])
  const granularityOptions = useMemo(() => [
    { value: 'hour' as const, label: t('cost.granularityHour') },
    { value: 'day' as const, label: t('cost.granularityDay') },
  ], [t])
  const originOptions = useMemo(() => (['', ...origins] as const).map(origin => ({
    value: origin,
    label: t(origin === '' ? 'cost.all' : origin === 'main' ? 'cost.mainShort' : `cost.${origin}`),
  })), [t])

  return (
    <section ref={streamRef} className={css.stream} data-fill={fill ? 'true' : undefined} aria-label={t('cost.stream')}>
      <div className={css.toolbar}>
        <div className={css.toolbarTop}>
          <div className={css.modes}>
            <CostSegments value={mode} options={modeOptions} label={t('cost.groupBy')} onChange={setMode} />
          </div>
          <div className={css.actions}>
            {compactStream && (
              <button
                type="button"
                className={css.chip}
                aria-expanded={showFilters}
                aria-pressed={activeFilterCount > 0}
                onClick={() => { setFiltersExpanded(open => !open) }}
              >
                {activeFilterCount > 0 ? `${t('cost.filtersToggle')} (${String(activeFilterCount)})` : t('cost.filtersToggle')}
              </button>
            )}
            <Tooltip label={t('balance.refresh')} side="top" delayMs={150} portal>
              <Button size="sm" variant="outline" className={css.refreshBtn} aria-label={t('balance.refresh')}
                title={t('balance.refresh')} aria-busy={refreshing || undefined} onClick={refresh}>
                <span className={css.btnIcon} data-spinning={refreshing ? 'true' : undefined} aria-hidden="true">
                  <IconRefreshOutlineRegular size={13} />
                </span>
              </Button>
            </Tooltip>
            <Button size="sm" variant="outline" className={css.exportBtn} disabled={filtered.length === 0 || exporting === 'busy'}
              title={t('cost.exportHint', { count: filtered.length })} onClick={exportCsv}>{t('cost.export')}</Button>
          </div>
        </div>
        {showFilters && <div className={css.filters}>
          <span className={css.search}>
            <Input
              ref={search}
              type="search"
              icon={<IconSearchOutlineRegular size={14} />}
              aria-label={t('cost.filter')}
              placeholder={t('cost.filter')}
              value={filter.query}
              onChange={(event) => { change({ query: event.currentTarget.value }) }}
              onKeyDown={(event) => {
                // The first Escape clears the search. The next one may close the dialog around it.
                if (event.key !== 'Escape' || filter.query === '' || event.nativeEvent.isComposing) return
                event.preventDefault()
                clearSearch()
              }}
            />
            {filter.query !== '' && (
              <button type="button" aria-label={t('cost.clearSearch')} onClick={clearSearch}>
                <IconCloseFillRegular size={14} />
              </button>
            )}
          </span>
          <Select
            className={css.select}
            label={t('cost.kind')}
            value={filter.kind}
            onChange={(kind) => { change({ kind }) }}
            options={[{ value: '', label: t('cost.allKinds') }, ...activities.map(value => ({ value, label: t(activityLabels[value]) }))]}
          />
          <CostSegments value={filter.origin} options={originOptions} label={t('cost.sources')}
            onChange={(origin) => { change({ origin }) }} />
          <button type="button" className={css.chip} aria-pressed={filter.unpriced}
            onClick={() => { change({ unpriced: !filter.unpriced }) }}>{t('cost.onlyUnpriced')}</button>
        </div>}
      </div>
      {failures.length > 0 && (
        <div role="alert" className={css.notice}>
          {failures.join(' ')}<Button size="sm" onClick={refresh}>{t('spending.retry')}</Button>
        </div>
      )}
      {exporting === 'failed' && <div role="alert" className={css.notice}>{t('cost.exportFailed')}</div>}
      {unavailable > 0 && <div role="alert" className={css.notice}>{t('cost.partial', { count: unavailable })}</div>}
      <div className={css.meta}>
        <div className={css.metaLeft}>
          {mode === 'time' && (
            <span className={css.granularityWrap}>
              <CostSegments value={granularity} options={granularityOptions} label={t('cost.granularity')} onChange={setGranularity} />
            </span>
          )}
          <small className={css.metaInfo}>
            <span>{t('cost.filtered', { count: loadedRows, total: rows.length })}</span>
            {id === undefined && <span> · {t('cost.conversations', { count: conversations })}</span>}
            {refreshing && <span> · {t('cost.updating')}</span>}
          </small>
        </div>
        <div className={css.metaRight}>
          {live.length > 0 && (
            <span className={css.livePill}>
              <StateDot state="ongoing" size={11} />
              <span>{t('cost.liveNow')}</span>
              <span>{live.length}</span>
            </span>
          )}
          {filtered.length > 0 && (
            <span className={css.metaTotal} title={money(filteredSummary.cost)}>
              {filteredSummary.unpriced > 0 ? '≥ ' : ''}{briefMoney(filteredSummary.cost)}
            </span>
          )}
          {filtered.length !== rows.length && (
            <Button size="sm" onClick={() => { setFilter(everyRow) }}>{t('cost.clearFilter')}</Button>
          )}
        </div>
      </div>
      <div className={css.viewportWrap}>
        <div ref={viewport} className={css.viewport} onScroll={onScroll} tabIndex={0} role="region" aria-label={t('cost.details')}>
          {items.length === 0 ? loading ? <CostStreamSkeleton /> : (
            <p className={css.empty}>{rows.length > 0 ? t('cost.noMatch') : t('cost.empty')}</p>
          ) : (
            <div className={css.canvas} style={{ height: layout.total }}>
              {items.slice(range.first, range.last + 1).map((item, offset) => {
                const index = range.first + offset
                const style: CSSProperties = {
                  top: layout.starts[index],
                  height: item.kind === 'head' ? HEAD_HEIGHT : ROW_HEIGHT,
                }
                return (
                  <div key={item.key} className={css.line} data-kind={item.kind}
                    data-fresh={item.kind === 'row' && fresh.has(item.key) ? 'true' : undefined} style={style}>
                    {item.kind === 'head' && (
                      <GroupHead group={item.group} open={!collapsed.has(item.group.key)} toggle={toggle}
                        billId={id} label={label} showSession={showSession} t={t} />
                    )}
                    {item.kind === 'row' && <RequestLine row={item.row} t={t} />}
                    {item.kind === 'live' && (
                      <LiveLine reading={item.reading} target={billed.get(item.reading.sessionId) ?? item.reading.sessionId}
                        account={id === undefined} label={label} showSession={showSession} t={t} />
                    )}
                  </div>
                )
              })}
            </div>
          )}
          {older > 0 && (
            <div className={css.batchBar}>
              <span>{t('cost.loaded', { count: loadedRows, total: filtered.length })}</span>
              <Button size="sm" onClick={loadEarlier}>{t('cost.loadEarlier')}</Button>
            </div>
          )}
        </div>
        {!pinned && (
          <Button size="sm" className={css.jump} data-unread={unread > 0 ? 'true' : undefined} onClick={toTop}>
            <IconChevronUpOutlineRegular size={13} aria-hidden="true" />
            <span>{unread > 0 ? t('cost.unread', { count: unread }) : t('cost.backToTop')}</span>
          </Button>
        )}
      </div>
    </section>
  )
})

/** One collapsible group header: title, totals and, for a bill, a way to open its conversation. */
const GroupHead = memo(function GroupHead({ group, open, toggle, billId, label, showSession, t }: {
  group: Exclude<CostStreamGroup, { mode: 'request' }>
  open: boolean
  toggle: (key: string) => void
  billId: SessionId | undefined
  label: (id: SessionId) => string
  showSession: (id: SessionId) => void
  t: T
}): ReactElement {
  const account = billId === undefined
  const summary = summarizeRows(group.rows)
  const title = group.mode === 'session'
    ? label(group.sessionId)
    : group.mode === 'turn'
      ? `${t('cost.turn')} ${group.turn ?? '—'}`
      : group.daily ? new Date(group.time).toLocaleDateString() : hourLabel(group.time)
  const subtitle = group.mode === 'turn' && (account || group.sessionId !== billId) ? label(group.sessionId) : ''
  const groupOrigin = group.mode === 'turn' ? group.rows[0]?.origin : undefined
  const parts = [
    t('cost.times', { count: summary.requests }),
    summary.tokens === null ? undefined : `${briefCount(summary.tokens)} ${t('cost.tokensShort')}`,
    summary.hit === null ? undefined : percent(summary.hit),
    summary.ms === null ? undefined : formatDuration(summary.ms, t('cost.unitMs')),
  ].filter((part): part is string => part !== undefined)
  return (
    <>
      <button type="button" className={css.headToggle} aria-expanded={open} onClick={() => { toggle(group.key) }}>
        <span className={css.chevron} data-open={open || undefined} aria-hidden="true">
          <IconChevronRightOutlineRegular size={14} />
        </span>
        <span className={css.headMain}>
          <span className={css.headTitleRow}>
            {groupOrigin !== undefined && groupOrigin !== 'main' && (
              <span className={css.origin} data-origin={groupOrigin}>{t(ORIGIN_KEYS[groupOrigin])}</span>
            )}
            <Tooltip label={title} side="top" delayMs={180} portal>
              <span className={css.headTitle} title={title}>{title}</span>
            </Tooltip>
          </span>
          <span className={css.headSub}>
            {subtitle !== '' && (
              <>
                <Tooltip label={subtitle} side="top" delayMs={180} portal>
                  <span className={css.headSession} title={subtitle}>{subtitle}</span>
                </Tooltip>
                <span className={css.headSep} aria-hidden="true">·</span>
              </>
            )}
            <span className={css.headStats}>{parts.join(' · ')}</span>
          </span>
        </span>
        <span className={css.headCost} title={money(summary.cost)}>
          {summary.unpriced > 0 ? '≥ ' : ''}{briefMoney(summary.cost)}
        </span>
      </button>
      {account && group.mode === 'session' && (
        <Button size="sm" variant="ghost" className={css.openBtn} onClick={() => { showSession(group.sessionId) }}>
          {t('cost.openSession')}
        </Button>
      )}
    </>
  )
})

/** One settled request: what it was, what it cost and how it ran. */
const RequestLine = memo(function RequestLine({ row, t }: { row: Charge; t: T }): ReactElement {
  const input = row.input ?? 0
  const cacheRead = row.cacheRead ?? 0
  const cacheWrite = row.cacheWrite ?? 0
  const context = input + cacheRead + cacheWrite
  const tokens = row.output === null ? null : context + row.output
  const modelTitle = `${row.provider ?? '—'} / ${row.model ?? '—'}`
  const tokenBreakdown = row.output === null
    ? undefined
    : [
      `${t('cost.input')} ${input.toLocaleString()}`,
      `${t('cost.cacheRead')} ${cacheRead.toLocaleString()}`,
      `${t('cost.output')} ${row.output.toLocaleString()}${context > 0 ? ` (${percent(cacheRead / context)})` : ''}`,
    ].join(' · ')
  const detailParts = [
    modelTitle,
    tokenBreakdown,
    row.firstTokenMs === null ? undefined : t('cost.ttftShort', { ms: formatDuration(row.firstTokenMs, t('cost.unitMs')) }),
    row.durationMs === null ? undefined : formatDuration(row.durationMs, t('cost.unitMs')),
    row.cost === null ? t('cost.unpriced') : money(row.cost),
  ].filter((part): part is string => part !== undefined)
  const detailLabel = detailParts.join(' · ')
  return (
    <>
      <span className={css.dot} style={{ background: paint(Math.max(0, activities.indexOf(row.kind))) }} aria-hidden="true" />
      <span className={css.main}>
        <span className={css.title}>
          {row.origin !== 'main' && <span className={css.origin} data-origin={row.origin}>{t(ORIGIN_KEYS[row.origin])}</span>}
          <span className={css.kind}>{t(activityLabels[row.kind])}</span>
          <Tooltip label={detailLabel} side="top" delayMs={150} portal>
            <span className={css.model} title={modelTitle}>{row.model ?? row.provider ?? '—'}</span>
          </Tooltip>
        </span>
        <Tooltip label={detailLabel} side="top" delayMs={180} portal>
          <span className={css.sub}>
            <span title={new Date(row.time).toLocaleString()}>{shortTime(row.time)}</span>
            <span>{t('cost.turn')} {row.turn ?? '—'} · {t('cost.step')} {row.step ?? '—'}</span>
            {tokens !== null && <span>{briefCount(tokens)} {t('cost.tokensShort')}</span>}
            {row.searches !== null && row.searches > 0 && <span>{t('cost.searches')} {row.searches}</span>}
            {row.durationMs !== null && <span>{formatDuration(row.durationMs, t('cost.unitMs'))}</span>}
          </span>
        </Tooltip>
      </span>
      <span className={css.cost} title={row.cost === null ? undefined : money(row.cost)}>
        {row.cost === null ? <span className={css.unpriced}>{t('cost.unpriced')}</span> : money(row.cost)}
      </span>
    </>
  )
})

/** One request in flight: its rate and its running estimate, replaced by the settled row once it lands. */
function LiveLine({ reading, target, account, label, showSession, t }: {
  reading: SpendLive
  target: SessionId
  account: boolean
  label: (id: SessionId) => string
  showSession: (id: SessionId) => void
  t: T
}): ReactElement {
  return (
    <>
      <StateDot state="ongoing" size={13} />
      <span className={css.main}>
        <span className={css.title}>
          <span className={css.liveBadge}>{t('cost.liveNow')}</span>
          <span className={css.kind}>{label(target)}</span>
          <span className={css.model}>{t('cost.inFlight')}</span>
        </span>
        <span className={css.sub}>
          <span>{reading.tokensPerSecond === null ? '—' : reading.tokensPerSecond.toFixed(1)} {t('cost.speed')}</span>
          <span>{reading.costPerMinute === null ? '—' : `${briefMoney(reading.costPerMinute)} ${t('cost.perMinute')}`}</span>
        </span>
      </span>
      <span className={css.cost}>
        {account && (
          <Button size="sm" variant="ghost" className={css.openBtn} onClick={() => { showSession(target) }}>
            {t('cost.openSession')}
          </Button>
        )}
      </span>
    </>
  )
}
