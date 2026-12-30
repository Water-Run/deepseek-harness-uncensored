/** Balance controls, observations and a shared sidebar hover card. */
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { Big } from 'big.js'
import { Button, HoverCard, IconChevronRightOutlineRegular, IconClockOutlineRegular, IconRefreshOutlineRegular, Input, Modal, PreferenceControlRow, Select, Switch, Toast, useMobileSheet } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { BalanceCleanupRequest, BalancePreferences, BalanceSidebarRange, BalanceSnapshot, BalanceWallet } from '@deepseek-ai/dsh-balance/types'
import type { BalanceController, BalanceViewState } from './balance-controller.ts'
import { BalanceHistory } from './BalanceHistory.tsx'
import { balancePeriod, balancePeriodEnd } from './balance-hours.ts'
import { formatBalance, formatBalanceDetail, splitSubCent } from './formatBalance.ts'
import { shiftRangeWindow } from './range-window.ts'
import { RollingAmount } from './RollingAmount.tsx'
import css from './BalanceView.module.css'

/** Shared data and callbacks supplied by the account plugin. */
export interface BalanceInjected {
  hooks: { balance: SnapshotStore<BalanceViewState>; balancePreferences: ConfigForm<BalancePreferences> }
  inspectHistory: BalanceController['inspectHistory']
  refresh: () => void
  save: BalanceController['save']
  clear: BalanceController['clear']
  dismissToast: (id: number) => void
}
type SharedProps = PropsLocale<'settings.account'> & InjectFace<BalanceInjected>
type BalanceSettingsProps = PropsRuntime<'settings.budget.item'> & SharedProps
type BalanceSidebarProps = PropsRuntime<'sidebar.footer.budget'> & SharedProps

/** Seconds between sidebar clock ticks: the period row counts down between samples. */
const COUNTDOWN_TICK_MS = 1_000

/**
 * Re-read the wall clock every {@link COUNTDOWN_TICK_MS} while the row is shown.
 * The stored balance sample runs on its own slower cadence; the countdown
 * would otherwise hold still between samples.
 * @param active - whether a period row is on screen and worth ticking.
 * @returns the live epoch milliseconds.
 */
function useLiveClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = window.setInterval(() => { setNow(Date.now()) }, COUNTDOWN_TICK_MS)
    return () => { window.clearInterval(timer) }
  }, [active])
  return now
}

/**
 * Format time left in the current pricing window.
 * @param ms - remaining milliseconds; clamped at zero across a boundary.
 * @returns `HH:MM:SS`, with hours allowed past two digits for long holidays.
 */
function remainingTime(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1_000))
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(Math.floor(seconds / 3_600))}:${pad(Math.floor((seconds % 3_600) / 60))}:${pad(seconds % 60)}`
}

function amount(value: string, currency: BalanceWallet['currency']): string { return formatBalance(value, currency === 'CNY' ? '¥' : '$') }
function total(wallet: BalanceWallet): Big { return new Big(wallet.toppedUp).plus(wallet.granted) }

function BalanceDetails({ data, refreshing = false, sidebarDays, t }: { sidebarDays?: BalanceSidebarRange; data: BalanceSnapshot | undefined; refreshing?: boolean; t: SharedProps['t'] }) {
  const [selected, select] = useState<BalanceWallet['currency']>('CNY')
  const latest = data?.samples.at(-1)
  const currency = latest?.wallets.some(wallet => wallet.currency === selected) ? selected : latest?.wallets[0]?.currency ?? 'CNY'
  const wallet = latest?.wallets.find(entry => entry.currency === currency)
  const series = useMemo(() => {
    const observations = data?.samples ?? []
    const all = observations.flatMap((sample) => {
      const entry = sample.wallets.find(value => value.currency === currency)
      if (!entry) return []
      const value = total(entry)
      return [{ time: sample.time, value: value.toNumber(), exactValue: value.toString() }]
    })
    if (sidebarDays === undefined || all.length === 0) return all
    const latestPoint = all[all.length - 1]
    if (latestPoint === undefined) return all
    const cutoff = latestPoint.time - Number(sidebarDays) * 86_400_000
    const first = all.findIndex(point => point.time >= cutoff)
    const start = first > 0 && all.length - first === 1 ? first - 1 : first
    return all.slice(start)
  }, [currency, data?.samples, sidebarDays])
  const [bounds, setBounds] = useState<{ start?: number | undefined; end?: number | undefined }>({})
  const lastIndex = Math.max(0, series.length - 1)
  const { start: from = 0, end: through = Infinity } = bounds
  const endIndex = series.findLastIndex(point => point.time <= through)
  const end = lastIndex > 0 && endIndex < 1 ? lastIndex : Math.max(0, endIndex)
  const firstIndex = series.findIndex(point => point.time >= from)
  const rawStart = firstIndex < 0 ? 0 : firstIndex
  const start = lastIndex > 0 && rawStart >= end ? Math.max(0, end - 1) : Math.min(end, rawStart)
  const samples = useMemo(() => series.slice(start, end + 1), [series, start, end])
  const firstVisible = series[start]
  const lastVisible = series[end]
  const trackRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    width: number
    window: { start: number; end: number }
  } | undefined>(undefined)
  const [dragging, setDragging] = useState(false)
  if (data?.status === 'signed-out') return <p className={css.hint}>{t('balance.credentials')}</p>
  if (data === undefined || wallet === undefined || latest === undefined) {
    return <p className={css.hint}>{t(data?.status === 'disabled' ? 'balance.disabled' : 'balance.empty')}</p>
  }
  const commitWindow = (next: { start: number; end: number }): void => {
    setBounds({
      ...(next.start === 0 ? {} : { start: series[next.start]?.time }),
      ...(next.end === lastIndex ? {} : { end: series[next.end]?.time }),
    })
  }
  const beginWindowDrag = (event: ReactPointerEvent<HTMLSpanElement>): void => {
    if (event.button !== 0) return
    const width = trackRef.current?.getBoundingClientRect().width ?? 0
    if (width <= 0) return
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, width, window: { start, end } }
    setDragging(true)
    if ('setPointerCapture' in event.currentTarget) event.currentTarget.setPointerCapture(event.pointerId)
  }
  const moveWindowDrag = (event: ReactPointerEvent<HTMLSpanElement>): void => {
    const drag = dragRef.current
    if (drag === undefined || drag.pointerId !== event.pointerId) return
    const delta = (event.clientX - drag.startX) / drag.width * lastIndex
    commitWindow(shiftRangeWindow(drag.window, lastIndex, delta))
  }
  const endWindowDrag = (event: ReactPointerEvent<HTMLSpanElement>): void => {
    const drag = dragRef.current
    if (drag === undefined || drag.pointerId !== event.pointerId) return
    dragRef.current = undefined
    setDragging(false)
    if ('releasePointerCapture' in event.currentTarget) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  const change = splitSubCent(formatBalanceDetail(new Big(samples.at(-1)?.exactValue ?? 0).minus(samples[0]?.exactValue ?? 0).toString(), currency === 'CNY' ? '¥' : '$'))
  return <div className={css.details}>
    {latest.wallets.length > 1 && <div className={css.currencies}>{latest.wallets.map(entry => <Button key={entry.currency} size="sm" aria-pressed={entry.currency === currency} onClick={() => { select(entry.currency); setBounds({}) }}>{entry.currency}</Button>)}</div>}
    <div className={css.total}>
      <span>{t('balance.total')}</span>
      <strong><RollingAmount text={amount(total(wallet).toString(), currency)} /></strong>
      <span className={css.refreshState} role="status" aria-label={refreshing ? t('balance.refreshing') : undefined}>
        {refreshing && <IconRefreshOutlineRegular className={css.refreshIcon} />}
      </span>
    </div>
    {new Big(wallet.granted).gt(0) && <div className={css.breakdown}>
      <span>{t('bonusBalance')} <b>{amount(wallet.granted, currency)}</b></span>
      <span>{t('balance')} <b>{amount(wallet.toppedUp, currency)}</b></span>
    </div>}
    <div className={css.chartGroup}><BalanceHistory samples={samples} symbol={currency === 'CNY' ? '¥' : '$'} label={t('balance.curve')}
      help={t('balance.historyHelp')} dashHint={t('balance.dashHint')} stepIncreases />
    {sidebarDays === undefined && lastIndex > 0 && firstVisible && lastVisible && <div className={css.rangeTrack} ref={trackRef}>
      <span className={css.rangeSelection} aria-hidden="true" data-dragging={dragging}
        style={{ left: `${start / lastIndex * 100}%`, right: `${(lastIndex - end) / lastIndex * 100}%` }}
        onPointerDown={beginWindowDrag} onPointerMove={moveWindowDrag} onPointerUp={endWindowDrag} onPointerCancel={endWindowDrag} />
      <input type="range" aria-label={t('balance.start')} min={0} max={lastIndex} value={start}
        aria-valuetext={new Date(firstVisible.time).toLocaleString()}
        onChange={(event) => {
          const index = Math.min(event.currentTarget.valueAsNumber, Math.max(0, end - 1))
          setBounds({ ...bounds, start: index === 0 ? undefined : series[index]?.time })
        }} />
      <input type="range" aria-label={t('balance.end')} min={0} max={lastIndex} value={end}
        aria-valuetext={new Date(lastVisible.time).toLocaleString()}
        onChange={(event) => {
          const index = Math.max(event.currentTarget.valueAsNumber, Math.min(lastIndex, start + 1))
          setBounds({ ...bounds, end: index === lastIndex ? undefined : series[index]?.time })
        }} />
    </div>}
    </div>
    {series.length === 1 && <p className={css.hint}>{t('balance.single')}</p>}
    <dl className={css.stats}>
      <div><dt>{t('balance.change')}</dt><dd>{change.head}{change.tail !== '' && <span className={css.subCent}>{change.tail}</span>}</dd></div>
      <div><dt>{t('balance.samples')}</dt><dd>{sidebarDays === undefined ? data.sampleCount : (data.windowSampleCount ?? series.length)}</dd></div>
      <div><dt>{t('balance.updated')}</dt><dd>{new Date(latest.time).toLocaleString()}</dd></div>
    </dl>
    <p className={css.hint}>{t('balance.changeHint')}</p>
  </div>
}

/** Cleanup modes offered for stored samples. */
type CleanupMode = BalanceCleanupRequest['mode']
/** Cleanup modes that keep a number of samples or days; `all` names no number. */
type RetentionMode = Exclude<CleanupMode, 'all'>
/** One draft per retention mode, so switching modes never carries the other mode's number. */
type RetentionDrafts = Readonly<Record<RetentionMode, string | null>>

/** Toast copy per controller outcome. */
const TOAST_KEYS = {
  saved: 'balance.saved',
  saveFailed: 'balance.saveFailed',
  cleared: 'balance.cleared',
  clearFailed: 'balance.clearFailed',
  accountChanged: 'balance.accountChanged',
  previousCleared: 'balance.previousCleared',
} as const

/** @param props - Shared balance state and live preferences. @returns The built-in settings section. */
export function BalanceSettings({ useBalance, useBalancePreferences, inspectHistory, refresh, save, clear, t }: BalanceSettingsProps) {
  const state = useBalance(value => value)
  const form = useBalancePreferences(value => value)
  useEffect(inspectHistory, [inspectHistory])
  const preferences = form.value
  const [draft, setDraft] = useState<string | null>(null)
  const [retainDrafts, setRetainDrafts] = useState<RetentionDrafts>({ age: null, count: null })
  const [cleanupMode, setCleanupMode] = useState<CleanupMode>('age')
  const [cleanupDrafts, setCleanupDrafts] = useState<RetentionDrafts>({ age: null, count: null })
  const historyTag = state.data?.historyTag
  const [armedHistory, arm] = useState<typeof historyTag>()
  const armed = historyTag !== undefined && armedHistory === historyTag
  const id = useId()
  useEffect(() => {
    if (armedHistory === undefined) return
    if (armedHistory !== historyTag) { arm(undefined); return }
    const timer = window.setTimeout(() => { arm(undefined) }, 5_000)
    return () => { window.clearTimeout(timer) }
  }, [armedHistory, historyTag])
  if (preferences === undefined) return null
  const interval = draft ?? String(preferences.refreshSeconds)
  const invalid = draft !== null && (!Number.isInteger(Number(draft)) || Number(draft) < 3 || Number(draft) > 3600)
  const retainMode: RetentionMode = preferences.autoCleanup === 'count' ? 'count' : 'age'
  const retainField = retainMode === 'count' ? 'retainCount' : 'retainDays'
  const retainMinimum = retainMode === 'count' ? 2 : 1
  const retainLimit = retainMode === 'count' ? 40320 : 3650
  const retainDraft = retainDrafts[retainMode]
  const retainValue = retainDraft ?? String(preferences[retainField])
  const retainInvalid = retainDraft !== null && (!Number.isInteger(Number(retainDraft))
    || Number(retainDraft) < retainMinimum || Number(retainDraft) > retainLimit)
  const cleanupLimit = cleanupMode === 'count' ? 40320 : 3650
  // Each mode starts from the retention default of its own kind: days for age, samples for count.
  const cleanupDraft = cleanupMode === 'all' ? ''
    : cleanupDrafts[cleanupMode] ?? String(cleanupMode === 'count' ? preferences.retainCount : preferences.retainDays)
  const cleanupValue = Number(cleanupDraft)
  const cleanupInvalid = cleanupMode !== 'all'
    && (!Number.isInteger(cleanupValue) || cleanupValue < 1 || cleanupValue > cleanupLimit)
  const request: BalanceCleanupRequest = cleanupMode === 'all' ? { mode: 'all' }
    : cleanupMode === 'count' ? { mode: 'count', keep: cleanupValue } : { mode: 'age', days: cleanupValue }
  const busy = state.saving || state.clearing
  return <section className={css.settings}>
    <header className={css.sectionHead}><h3>{t('balance.title')}</h3><Switch label={t('balance.enabled')} checked={preferences.enabled} busy={state.saving} disabled={!form.writable} onChange={(value) => { void save('enabled', value) }} /></header>
    <div className={css.observation}>
      <div className={css.row}>
        <Select label={t('balance.source')} value={preferences.source} disabled={state.saving || !form.writable}
          options={[{ value: 'local', label: t('balance.local') }, { value: 'api', label: t('balance.api') }]}
          onChange={(value) => { void save('source', value) }} />
        <Button variant="ghost" size="sm" disabled={state.loading || !preferences.enabled} onClick={refresh}><IconRefreshOutlineRegular />{t('balance.refresh')}</Button>
      </div>
      {preferences.enabled && state.failed && <p role="alert" className={css.error}>{t('balance.failed')}</p>}
      {preferences.enabled ? <BalanceDetails data={state.data} refreshing={state.loading && state.data !== undefined} t={t} />
        : <p className={css.hint}>{t('balance.disabled')}</p>}
    </div>
    <div className={css.displayControls}>
      <PreferenceControlRow title={t('balance.sidebar')}>
        <Switch label={t('balance.sidebar')} checked={preferences.showInSidebar} disabled={busy || !form.writable}
          onChange={(value) => { void save('showInSidebar', value) }} />
      </PreferenceControlRow>
      {preferences.showInSidebar && <PreferenceControlRow title={t('balance.window')}>
        <Select label={t('balance.window')} value={preferences.sidebarDays} disabled={busy || !form.writable}
          options={(['0.5', '1', '7', '15', '30'] as const).map(value => ({ value, label: t(`balance.${value}`) }))}
          onChange={(value) => { void save('sidebarDays', value) }} />
      </PreferenceControlRow>}
    </div>
    <details className={css.preferences}><summary>{t('balance.sampling')}</summary>
      <PreferenceControlRow title={t('balance.interval')}>
        <div className={css.interval}><Input id={`${id}-interval`} aria-label={t('balance.interval')} type="number" inputMode="numeric" min={3} max={3600} step={1} value={interval} aria-invalid={invalid} aria-describedby={invalid ? `${id}-error` : undefined} disabled={state.saving || !form.writable}
          onChange={(event) => { setDraft(event.target.value) }} onBlur={() => { if (!invalid && draft !== null) void save('refreshSeconds', Number(draft)).then((ok) => { if (ok) setDraft(null) }) }} /></div>
      </PreferenceControlRow>
      {invalid && <p id={`${id}-error`} role="alert" className={css.error}>{t('balance.intervalError')}</p>}
      <PreferenceControlRow title={t('balance.cleanup')}>
        <div className={css.cleanup} role="group" aria-label={t('balance.cleanup')}>
          <Select label={t('balance.cleanup')} value={cleanupMode} disabled={busy || !preferences.enabled}
            options={[{ value: 'age', label: t('balance.cleanupByAge') }, { value: 'count', label: t('balance.cleanupByCount') }, { value: 'all', label: t('balance.cleanupAll') }]}
            onChange={(value) => { setCleanupMode(value); arm(undefined) }} />
          {cleanupMode !== 'all' && <div className={css.interval}><Input id={`${id}-cleanup`} aria-label={t(cleanupMode === 'count' ? 'balance.keepCount' : 'balance.keepDays')} type="number" inputMode="numeric" min={1} max={cleanupLimit} step={1}
            value={cleanupDraft} aria-invalid={cleanupInvalid} aria-describedby={cleanupInvalid ? `${id}-cleanup-error` : undefined} disabled={busy || !preferences.enabled}
            onChange={(event) => {
              setCleanupDrafts(drafts => ({ ...drafts, [cleanupMode]: event.target.value }))
              arm(undefined)
            }} /></div>}
          <Button size="sm" variant={armed ? 'primary' : 'outline'} disabled={cleanupInvalid || busy || !preferences.enabled || historyTag === undefined}
            onClick={() => {
              if (cleanupMode === 'all' && !armed) { arm(historyTag); return }
              arm(undefined)
              void clear(request, historyTag)
            }}>{armed ? t('balance.cleanupConfirm') : t('balance.cleanupNow')}</Button>
        </div>
      </PreferenceControlRow>
      {cleanupInvalid && <p id={`${id}-cleanup-error`} role="alert" className={css.error}>{t('balance.keepRangeError', { min: 1, max: cleanupLimit })}</p>}
      <p className={css.hint}>{t('balance.cleanupHint')}</p>
      <PreferenceControlRow title={t('balance.autoCleanup')}>
        <div className={css.cleanup} role="group" aria-label={t('balance.autoCleanup')}>
          <Select label={t('balance.autoCleanup')} value={preferences.autoCleanup} disabled={state.saving || !form.writable}
            options={[{ value: 'off', label: t('balance.autoOff') }, { value: 'count', label: t('balance.cleanupByCount') }, { value: 'age', label: t('balance.cleanupByAge') }]}
            onChange={(value) => { void save('autoCleanup', value) }} />
          {preferences.autoCleanup !== 'off' && <div className={css.interval}><Input id={`${id}-retain`} aria-label={t(preferences.autoCleanup === 'count' ? 'balance.keepCount' : 'balance.keepDays')} type="number" inputMode="numeric" min={retainMinimum} max={retainLimit} step={1}
            value={retainValue} aria-invalid={retainInvalid} aria-describedby={retainInvalid ? `${id}-retain-error` : undefined} disabled={state.saving || !form.writable}
            onChange={(event) => { setRetainDrafts(drafts => ({ ...drafts, [retainMode]: event.target.value })) }}
            onBlur={() => {
              if (retainInvalid || retainDraft === null) return
              void save(retainField, Number(retainDraft)).then((ok) => {
                if (ok) setRetainDrafts(drafts => ({ ...drafts, [retainMode]: null }))
              })
            }} /></div>}
        </div>
      </PreferenceControlRow>
      {retainInvalid && <p id={`${id}-retain-error`} role="alert" className={css.error}>{t('balance.keepRangeError', { min: retainMinimum, max: retainLimit })}</p>}
      <p className={css.hint}>{t('balance.autoCleanupHint')}</p>
      <p className={css.hint}>{t(preferences.source === 'api' ? 'balance.apiHint' : 'balance.localHint')}</p>
      <a href="https://api-docs.deepseek.com/quick_start/pricing/" target="_blank" rel="noreferrer">{t('balance.pricing')}</a>
    </details>
  </section>
}

/**
 * Sidebar balance summary: inline hover card on desktop and expandable bottom sheet on mobile.
 * @param props - Sidebar geometry and shared balance observations.
 * @returns The balance card row.
 */
export function BalanceSidebar({ wide, useBalance, useBalancePreferences, refresh, dismissToast, t }: BalanceSidebarProps) {
  const state = useBalance(value => value)
  const preferences = useBalancePreferences(value => value.value)
  const mobileSheet = useMobileSheet()
  const [sheetOpen, setSheetOpen] = useState(false)
  const enabled = preferences?.enabled && preferences.showInSidebar
  const wallets = state.data?.samples.at(-1)?.wallets
  const wallet = wallets?.find(entry => total(entry).gt(0)) ?? wallets?.[0]
  // The row's period and its countdown follow the wall clock, not the slower
  // balance sampling cadence, so crossing a boundary or a tick is immediate.
  const now = useLiveClock(Boolean(enabled && wallet !== undefined))
  const period = balancePeriod(now)
  const periodLabel = t(period === 'peak' ? 'balance.peak' : period === 'valley' ? 'balance.valley' : 'balance.unknownPeriod')
  const endsAt = balancePeriodEnd(now)
  const left = endsAt === undefined ? undefined : remainingTime(endsAt - now)
  const summaryButton = (onClick: () => void, expandable: boolean) => (
    <button
      type="button"
      onClick={onClick}
      className={css.summary}
      data-period={period}
      data-wide={wide}
      data-failed={state.failed}
      aria-label={t('balance.title')}
      aria-busy={state.loading}
      aria-haspopup={expandable ? 'dialog' : undefined}
      aria-expanded={expandable ? sheetOpen : undefined}
    >
      {wide ? <>
        <span className={css.period}>
          <span className={css.periodLabel}><i className={css.periodDot} />{periodLabel}</span>
          <span className={css.periodTrailing}>
            {left !== undefined && <span className={css.remaining} aria-label={t('balance.periodLeftLabel', { period: periodLabel, time: left })}><IconClockOutlineRegular size={12} />{left}</span>}
            {expandable && <IconChevronRightOutlineRegular size={12} className={css.expandChevron} aria-hidden="true" />}
          </span>
        </span>
        <div className={css.wallets}>
          {wallet !== undefined && new Big(wallet.granted).gt(0) && <div><span>{t('bonusBalance')}</span><strong><RollingAmount text={amount(wallet.granted, wallet.currency)} /></strong></div>}
          {wallet !== undefined && <div><span>{t('balance')}</span><strong><RollingAmount text={amount(wallet.toppedUp, wallet.currency)} /></strong></div>}
        </div>
      </>
        : <strong>{wallet?.currency === 'CNY' ? '¥' : '$'}</strong>}
    </button>
  )
  return <>
    {state.toast !== null && <Toast key={state.toastId} text={t(TOAST_KEYS[state.toast])} onDone={() => { dismissToast(state.toastId) }} />}
    {enabled && wallet !== undefined && <div className={css.sidebar}>
      {mobileSheet ? <>
        {summaryButton(() => {
          setSheetOpen(true)
          refresh()
        }, true)}
        <Modal
          open={sheetOpen}
          onClose={() => { setSheetOpen(false) }}
          mobileSheet
          title={t('balance.title')}
          closeLabel={t('close')}
        >
          <div className={css.mobileSheetBody}>
            <div className={css.mobileSheetBar}>
              <span className={css.mobilePeriodPill} data-period={period}>
                <i className={css.periodDot} />
                <span>{periodLabel}</span>
                {left !== undefined && <span className={css.remaining}><IconClockOutlineRegular size={12} />{left}</span>}
              </span>
              <Button variant="ghost" size="sm" disabled={state.loading} onClick={refresh}>
                <IconRefreshOutlineRegular />
                {t('balance.refresh')}
              </Button>
            </div>
            {state.failed && <p role="alert" className={css.error}>{t('balance.failed')}</p>}
            <BalanceDetails data={state.data} refreshing={state.loading} sidebarDays={preferences.sidebarDays} t={t} />
          </div>
        </Modal>
      </> : (
        <HoverCard
          inline
          openOnClick
          anchor={summaryButton(refresh, false)}
          content={<div className={css.hover}><div className={css.hoverHead}><h3>{t('balance.title')}</h3><Button variant="ghost" size="sm" disabled={state.loading} onClick={refresh}><IconRefreshOutlineRegular />{t('balance.refresh')}</Button></div>{state.failed && <p role="alert" className={css.error}>{t('balance.failed')}</p>}<BalanceDetails data={state.data} refreshing={state.loading} sidebarDays={preferences.sidebarDays} t={t} /></div>}
        />
      )}
    </div>}
  </>
}
