/** Trajectory-style primary billing ledger grouped by conversation, turn, time bucket, or request. */
import { memo, useCallback, useMemo, useRef, useState } from 'react'
import {
  Button,
  IconChevronRightOutlineRegular,
  IconCloseFillRegular,
  IconSearchOutlineRegular,
  Input,
  Select,
  StateDot,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SpendLive, SpendOrigin } from '@deepseek-ai/dsh-spend-limit/types'
import { CostDetails, type RequestView } from './CostDetails.tsx'
import { OriginBadge } from './CostOverview.tsx'
import { paint } from './CostPlot.tsx'
import { CostSegments } from './CostSegments.tsx'
import {
  activities,
  activityLabels,
  briefCount,
  briefMoney,
  buckets,
  metrics,
  money,
  origins,
  percent,
  sum,
  type Charge,
} from './cost-report.ts'
import css from './Costs.module.css'

type T = PropsLocale<'settings.account'>['t']
type LedgerMode = 'session' | 'turn' | 'time' | 'request'
type TimeGranularity = 'hour' | 'day'

const PAGE_SIZE = 25
const unpriced = (rows: readonly Charge[]) => rows.some(row => row.cost === null)
const bound = (partial: boolean) => partial ? '≥ ' : ''
const shortTime = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const shortDateTime = (ms: number) => new Date(ms).toLocaleString([], { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
const shortDate = (ms: number) => new Date(ms).toLocaleDateString()
const hourLabel = (ms: number) => `${shortDateTime(ms)}–${new Date(ms + 3_600_000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`

interface LedgerGroup {
  key: string
  title: string
  subtitle?: string
  origin?: SpendOrigin
  sessionId?: SessionId
  latest: number
  items: Charge[]
  cost: number
  partial: boolean
  tokens: number | null
  hit: number | null
  ms: number | null
  turns: number
  sessions: number
  sideCount: number
  btwCount: number
}

function summarizeGroup(
  key: string,
  title: string,
  items: Charge[],
  extra: { subtitle?: string; origin?: SpendOrigin; sessionId?: SessionId } = {},
): LedgerGroup {
  const ordered = [...items].sort((a, b) => b.time - a.time)
  const measured = metrics(ordered)
  const turns = new Set(ordered.map(row => `${row.sessionId}:${String(row.turn)}`)).size
  const sessions = new Set(ordered.map(row => row.billingId)).size
  const sideCount = ordered.filter(row => row.origin === 'side').length
  const btwCount = ordered.filter(row => row.origin === 'btw').length
  return {
    key,
    title,
    ...extra,
    latest: ordered[0]?.time ?? 0,
    items: ordered,
    cost: sum(ordered),
    partial: unpriced(ordered),
    tokens: measured.tokens,
    hit: measured.hit,
    ms: measured.ms,
    turns,
    sessions,
    sideCount,
    btwCount,
  }
}

function ActivityStrip({ items }: { items: readonly Charge[] }) {
  const total = sum(items)
  if (total <= 0) return null
  return (
    <span className={css.track} aria-hidden="true">
      {activities.map((kind, index) => {
        const part = sum(items.filter(row => row.kind === kind))
        if (!part) return null
        return <span key={kind} style={{ width: percent(part / total), background: paint(index) }} />
      })}
    </span>
  )
}

function NestedRequests({ items, showSessionColumn, label, t }: {
  items: readonly Charge[]
  showSessionColumn: boolean
  label: (id: SessionId) => string
  t: T
}) {
  return (
    <div className={css.ledgerDetail}>
      <table className={css.nestedTable}>
        <thead>
          <tr>
            <th scope="col">{t('cost.time')}</th>
            {showSessionColumn && <th scope="col">{t('cost.sessionId')}</th>}
            <th scope="col">{t('cost.turn')} / {t('cost.step')}</th>
            <th scope="col">{t('cost.kind')}</th>
            <th scope="col">{t('cost.provider')} / {t('cost.model')}</th>
            <th scope="col" data-number="">{t('cost.tokens')}</th>
            <th scope="col" data-number="">{t('cost.cost')}</th>
            <th scope="col" data-number="">{t('cost.firstTokenMs')}</th>
            <th scope="col" data-number="">{t('cost.durationMs')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((row) => {
            const totalTokens = row.output === null ? null
              : (row.input ?? 0) + (row.cacheRead ?? 0) + (row.cacheWrite ?? 0) + row.output
            const kindIndex = activities.indexOf(row.kind)
            return (
              <tr key={`${row.sessionId}:${String(row.seq)}`}>
                <td title={new Date(row.time).toLocaleString()}>{shortTime(row.time)}</td>
                {showSessionColumn && <td className={css.nestedSession} title={label(row.sessionId)}>{label(row.sessionId)}</td>}
                <td>
                  <OriginBadge origin={row.origin} t={t} />
                  {row.turn ?? '—'} · {row.step ?? '—'}
                </td>
                <td>
                  <span className={css.kindDot} style={{ background: paint(Math.max(0, kindIndex)) }} aria-hidden="true" />
                  {t(activityLabels[row.kind])}
                </td>
                <td title={`${row.provider ?? '—'} / ${row.model ?? '—'}`}>{row.provider ?? '—'} / {row.model ?? '—'}</td>
                <td data-number="" title={totalTokens === null ? undefined
                  : `${t('cost.input')} ${row.input ?? 0} · ${t('cost.cacheRead')} ${row.cacheRead ?? 0} · ${t('cost.output')} ${row.output ?? 0}`}>
                  {totalTokens === null ? '—' : briefCount(totalTokens)}
                </td>
                <td data-number="" title={row.cost === null ? undefined : money(row.cost)}>
                  {row.cost === null
                    ? <span className={css.badge} data-origin="unpriced">{t('cost.unpriced')}</span>
                    : money(row.cost)}
                </td>
                <td data-number="">{row.firstTokenMs?.toLocaleString() ?? '—'}</td>
                <td data-number="">{row.durationMs?.toLocaleString() ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Primary billing view modeled after the Trajectory ledger: live in-flight rows at the top,
 * collapsible conversation / turn / time-bucket rows, and an exact flat request view sharing one filter bar.
 * @param props - Filtered requests, active filter state, live readings, and session navigation callbacks.
 * @returns The primary ledger card with equal-width mode switchers and persistent row expansion.
 */
export const CostLedger = memo(function CostLedger({
  id,
  rows,
  live,
  billed,
  view,
  change,
  label,
  showSession,
  t,
}: {
  id: SessionId | undefined
  rows: Charge[]
  live: readonly SpendLive[]
  billed: ReadonlyMap<SessionId, SessionId>
  view: RequestView
  change: (patch: Partial<RequestView>) => void
  label: (id: SessionId) => string
  showSession: (id: SessionId) => void
  t: T
}) {
  const search = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<LedgerMode>(id ? 'turn' : 'session')
  const [granularity, setGranularity] = useState<TimeGranularity>('hour')
  const [groupPage, setGroupPage] = useState(0)
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())

  const toggle = useCallback((key: string) => {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const clearSearch = () => { change({ query: '' }); search.current?.focus() }
  const modeOptions = useMemo(() => (id
    ? [
      { value: 'turn' as const, label: t('cost.byTurn') },
      { value: 'time' as const, label: t('cost.byTime') },
      { value: 'request' as const, label: t('cost.byRequest') },
    ]
    : [
      { value: 'session' as const, label: t('cost.bySession') },
      { value: 'time' as const, label: t('cost.byTime') },
      { value: 'request' as const, label: t('cost.byRequest') },
    ]), [id, t])

  const originOptions = useMemo(() => (['', ...origins] as const).map(origin => ({
    value: origin,
    label: t(origin === '' ? 'cost.all' : origin === 'main' ? 'cost.mainShort' : `cost.${origin}`),
  })), [t])

  const granularityOptions = useMemo(() => [
    { value: 'hour' as const, label: t('cost.granularityHour') },
    { value: 'day' as const, label: t('cost.granularityDay') },
  ], [t])

  const groups = useMemo<LedgerGroup[]>(() => {
    if (mode === 'request') return []
    if (mode === 'session') {
      return Array.from(Map.groupBy(rows, row => row.billingId), ([billingId, items]) =>
        summarizeGroup(`s:${billingId}`, label(billingId), items, { sessionId: billingId }))
        .sort((a, b) => b.latest - a.latest)
    }
    if (mode === 'turn') {
      return Array.from(Map.groupBy(rows, row => `${row.sessionId}:${String(row.turn)}`), ([key, items]) => {
        const first = items[0]
        const origin = first?.origin ?? 'main'
        const title = `${t('cost.turn')} ${first?.turn ?? '—'}`
        return summarizeGroup(`t:${key}`, title, items, { origin })
      }).sort((a, b) => b.latest - a.latest)
    }
    const orderedAsc = [...rows].sort((a, b) => a.time - b.time)
    const daily = granularity === 'day'
    return buckets(orderedAsc, daily).map(({ time, items }) =>
      summarizeGroup(`b:${daily ? 'd' : 'h'}:${String(time)}`, daily ? shortDate(time) : hourLabel(time), items))
      .sort((a, b) => b.latest - a.latest)
  }, [mode, rows, label, t, granularity])

  const maxCost = useMemo(() => Math.max(1, ...groups.map(group => group.cost)), [groups])
  const pages = Math.max(1, Math.ceil(groups.length / PAGE_SIZE))
  const activePage = Math.min(pages - 1, groupPage)
  const visible = groups.slice(activePage * PAGE_SIZE, (activePage + 1) * PAGE_SIZE)

  return (
    <section className={css.card} data-cost-section="ledger" tabIndex={-1} aria-label={t('cost.viewLedger')}>
      <div className={css.ledgerHead}>
        <div className={css.ledgerModes}>
          <CostSegments
            value={mode}
            options={modeOptions}
            label={t('cost.groupBy')}
            onChange={(next) => { setMode(next); setGroupPage(0) }}
          />
          {mode === 'time' && (
            <CostSegments
              value={granularity}
              options={granularityOptions}
              label={t('cost.granularity')}
              onChange={(next) => { setGranularity(next); setGroupPage(0) }}
            />
          )}
        </div>
        <div className={css.filters}>
          <span className={css.search}>
            <Input
              ref={search}
              type="search"
              icon={<IconSearchOutlineRegular size={14} />}
              aria-label={t('cost.filter')}
              placeholder={t('cost.filter')}
              value={view.query}
              onChange={(event) => { change({ query: event.currentTarget.value }); setGroupPage(0) }}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || !view.query || event.nativeEvent.isComposing) return
                event.preventDefault()
                clearSearch()
              }}
            />
            {view.query && (
              <button type="button" aria-label={t('cost.clearSearch')} onClick={clearSearch}>
                <IconCloseFillRegular size={14} />
              </button>
            )}
          </span>
          <Select
            className={css.select}
            label={t('cost.kind')}
            value={view.kind}
            onChange={(kind) => { change({ kind }); setGroupPage(0) }}
            options={[{ value: '', label: t('cost.allKinds') }, ...activities.map(value => ({ value, label: t(activityLabels[value]) }))]}
          />
          <CostSegments
            value={view.origin}
            options={originOptions}
            label={t('cost.sources')}
            onChange={(origin) => { change({ origin }); setGroupPage(0) }}
          />
          <button
            type="button"
            className={css.chip}
            aria-pressed={view.unpriced}
            onClick={() => { change({ unpriced: !view.unpriced }); setGroupPage(0) }}
          >
            {t('cost.onlyUnpriced')}
          </button>
        </div>
      </div>

      {live.length > 0 && (
        <div className={css.liveList} role="status" aria-label={t('cost.liveNow')}>
          {live.map((item) => {
            const target = billed.get(item.sessionId) ?? item.sessionId
            return (
              <div key={`${item.sessionId}:${String(item.time)}`} className={css.liveRow}>
                <StateDot state="ongoing" size={14} />
                <span className={css.liveBadge}>{t('cost.liveNow')}</span>
                <span className={css.liveTitle} title={label(target)}>{id ? t('cost.inFlight') : label(target)}</span>
                <span className={css.liveMeta}>{item.tokensPerSecond?.toFixed(1) ?? '—'} {t('cost.speed')}</span>
                <span className={css.liveMeta}>
                  {item.costPerMinute === null ? '—' : `${briefMoney(item.costPerMinute)} ${t('cost.perMinute')}`}
                </span>
                {!id && (
                  <Button size="sm" variant="ghost" onClick={() => { showSession(target) }}>
                    {t('cost.openSession')}
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {mode === 'request' ? (
        <CostDetails rows={rows} view={view} change={change} t={t} showHeader={false} />
      ) : (
        <>
          <div className={css.ledgerList} role="region" aria-label={t('cost.details')}>
            {visible.length === 0 ? (
              <p className={css.ledgerEmpty}>{t('cost.noMatch')}</p>
            ) : visible.map((group) => {
              const open = expanded.has(group.key)
              const metaParts = [
                mode === 'session' ? t('cost.turnsCount', { count: group.turns }) : undefined,
                mode === 'time' && !id ? t('cost.sessionsCount', { count: group.sessions }) : undefined,
                t('cost.times', { count: group.items.length }),
                group.tokens === null ? undefined : `${briefCount(group.tokens)} tok`,
                group.hit === null ? undefined : percent(group.hit),
                group.ms === null ? undefined : `${Math.round(group.ms).toLocaleString()} ms`,
              ].filter((part): part is string => part !== undefined)
              return (
                <div key={group.key} className={css.ledgerGroup} data-open={open || undefined}>
                  <div className={css.ledgerRow}>
                    <button
                      type="button"
                      className={css.ledgerToggle}
                      aria-expanded={open}
                      onClick={() => { toggle(group.key) }}
                    >
                      <span className={css.chevron} data-open={open || undefined} aria-hidden="true">
                        <IconChevronRightOutlineRegular size={14} />
                      </span>
                      <span className={css.ledgerPrimary}>
                        <span className={css.ledgerTitleRow}>
                          {group.origin && <OriginBadge origin={group.origin} t={t} />}
                          <span className={css.ledgerTitle} title={group.title}>{group.title}</span>
                          {mode === 'session' && (group.sideCount > 0 || group.btwCount > 0) && (
                            <span className={css.ledgerOrigins}>
                              {group.sideCount > 0 && <span className={css.badge} data-origin="side">{t('cost.side')} {group.sideCount}</span>}
                              {group.btwCount > 0 && <span className={css.badge} data-origin="btw">{t('cost.btw')} {group.btwCount}</span>}
                            </span>
                          )}
                        </span>
                        <span className={css.ledgerSub}>
                          {mode !== 'time' && <span>{shortDateTime(group.latest)}</span>}
                          {metaParts.map((part, idx) => <span key={idx}>{part}</span>)}
                        </span>
                      </span>
                      <span className={css.ledgerCost}>
                        <span title={money(group.cost)}>{bound(group.partial)}{money(group.cost)}</span>
                        {mode === 'time'
                          ? <ActivityStrip items={group.items} />
                          : (
                            <span className={css.track} aria-hidden="true">
                              <span style={{ width: percent(group.cost / maxCost) }} />
                            </span>
                          )}
                      </span>
                    </button>
                    {mode === 'session' && group.sessionId && (() => {
                      const targetId = group.sessionId
                      return (
                        <Button
                          size="sm"
                          variant="ghost"
                          className={css.ledgerOpenBtn}
                          onClick={() => { showSession(targetId) }}
                        >
                          {t('cost.openSession')}
                        </Button>
                      )
                    })()}
                  </div>
                  {open && (
                    <NestedRequests
                      items={group.items}
                      showSessionColumn={mode === 'time' && !id}
                      label={label}
                      t={t}
                    />
                  )}
                </div>
              )
            })}
          </div>
          <div className={css.pagerRow}>
            <small>{t('cost.times', { count: rows.length })}</small>
            <div className={css.actions}>
              <Button size="sm" disabled={activePage === 0} onClick={() => { setGroupPage(activePage - 1) }}>{t('cost.prev')}</Button>
              <span className={css.pageCount}>{activePage + 1} / {pages}</span>
              <Button size="sm" disabled={activePage + 1 >= pages} onClick={() => { setGroupPage(activePage + 1) }}>{t('cost.next')}</Button>
            </div>
          </div>
        </>
      )}
    </section>
  )
})
