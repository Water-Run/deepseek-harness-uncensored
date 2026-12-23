/** Costs are read on demand. Retain the last complete page set while its replacement is in flight. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Modal, Select } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionSpendUsage } from '@deepseek-ai/dsh-spend-limit/types'
import type { SpendingState } from './spending-controller.ts'
import type { registerBalance } from './balance.ts'
import { balances, day, sum, money, type Charge } from './cost-report.ts'
import { CostOverview, CostLimits } from './CostOverview.tsx'
import { CostDetails } from './CostDetails.tsx'
import { CostAnalysis } from './CostAnalysis.tsx'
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
const sections = ['overview', 'analysis', 'details'] as const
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

function useRetained<T>(value: T | undefined) {
  const last = useRef<T | undefined>(undefined)
  useEffect(() => { if (value !== undefined) last.current = value }, [value])
  return value ?? last.current
}

function Report({ id, revision, running, usage, useSessions, useResource, t, useWallet, useSpending, inspectHistory,
  refreshLimits, showSession, saveCsv }: ReportProps) {
  const [tab, setTab] = useState<typeof sections[number]>('overview')
  const [period, setPeriod] = useState(id ? 'all' : '7')
  const [tick, update] = useState(0)
  const [now, setNow] = useState(Date.now)
  const sessions = useSessions(list => list.byId)
  const scopeVersion = useSessions((list) => {
    if (id !== undefined) {
      const entries = [`${id}/${String(revision ?? list.byId[id]?.projectionValues?.sessionSpendRevision ?? -1)}`]
      for (const key of list.ids) {
        const entry = list.byId[key]
        if (entry?.parentId !== id) continue
        if (entry.origin === 'side' || entry.projectionValues?.sessionListMetadata?.side !== undefined) {
          entries.push(`${key}/${String(entry.projectionValues?.sessionSpendRevision ?? -1)}`)
        }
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
  const history = useMemo(() => data?.series.flatMap(({ sessionId, billingId, requests }) =>
    requests.map(row => ({ sessionId, billingId, ...row }))).sort((a, b) => a.time - b.time) ?? [], [data])
  const start = period === 'all' ? 0 : period === 'today' ? new Date(now).setHours(0, 0, 0, 0) : now - Number(period) * day
  const all = useMemo(() => history.filter(row => row.time >= start), [history, start])
  const rows = useMemo(() => id ? all.filter(r => r.billingId === id) : all, [all, id])
  const samples = useMemo(() => balances(wallet?.data?.samples ?? [], start), [wallet?.data, start])
  const latestWallet = wallet?.data?.samples.at(-1)?.time
  const live = !limits.failed && id ? limits.data?.live?.find(item => item.sessionId === id) : undefined
  const label = (key: SessionId) => sessions[key]?.displayTitle || key
  const summary = period === 'all' && data === undefined ? usage : undefined
  const unknown = summary?.unpricedRequests ?? rows.filter(row => row.cost === null).length
  const total = summary ? Math.round(summary.total * 1_000_000) : sum(rows)
  const unavailable = data?.unavailable.length ?? 0
  const lastMinute = rows.filter(row => row.time > now - 60_000)
  const lastReceipt = rows.findLast(row => row.output !== null)
  const timed = lastMinute.filter(row => row.durationMs !== null && row.output !== null
    && row.firstTokenMs !== null && row.durationMs > row.firstTokenMs)
  const tokens = timed.reduce((n, row) => n + (row.output ?? 0), 0)
  const decode = timed.reduce((n, row) => n + (row.durationMs ?? 0) - (row.firstTokenMs ?? 0), 0)
  const options = [{ value: 'all', label: t('cost.all') }, ...(id ? [{ value: 'today', label: t('cost.today') }] : []),
    ...ranges.filter(n => !id || n === '7' || n === '30').map(value => ({ value, label: t(`balance.${value}`) }))]
  return <div className={css.report} data-conversation-composer-overlay={id ? '' : undefined}>
    <div className={css.body}>
      <div className={css.row}>
        <div className={css.segment}>{sections.map(name => <button type="button" key={name} aria-pressed={name === tab}
          onClick={() => { setTab(name) }}>{t(`cost.${name}`)}</button>)}</div>
        <div className={css.actions}>
          <Select label={t('cost.range')} options={options} value={period} onChange={setPeriod} />
          <Button variant="ghost" size="sm" onClick={() => { setFetched({ id, scope: scopeVersion }); update(n => n + 1); refreshLimits(); setNow(Date.now()) }}>{t('balance.refresh')}</Button>
        </div>
      </div>
      {result.status === 'failed' && <p role="alert">{t('cost.failed')}</p>}
      {unavailable > 0 && <p role="alert">{t('cost.partial', { count: unavailable })}</p>}
      {data === undefined && summary === undefined ? result.status !== 'failed' && <p role="status">{t('cost.loading')}</p> :
        <>
          <header className={css.hero}>
            <div className={css.metrics}>
              <div>{t(id ? 'cost.current' : 'cost.total')}<strong>{(unknown > 0 || unavailable > 0) && '≥ '}{money(total)}</strong></div>
              <div>{t('cost.requests')}<strong>{summary?.requests ?? rows.length}</strong></div>
              <div>{t('cost.unpriced')}<strong>{unknown}</strong></div>
            </div>
            {id && <div className={css.live}>
              {live ? <>
                <span data-active>{t('cost.inFlight')} · {new Date(live.time).toLocaleTimeString()}</span>
                <span>{live.tokensPerSecond?.toFixed(1) ?? '—'} {t('cost.speed')}</span>
                <span>{live.costPerMinute === null ? '—' : money(live.costPerMinute)} {t('cost.perMinute')}</span>
              </> : <>
                {running && <span data-active>{t('cost.awaiting')}</span>}
                <span>{t('cost.minute')}</span>
                <span>{decode ? (tokens * 1000 / decode).toFixed(1) : '—'} {t('cost.speed')}</span>
                <span>{lastMinute.some(row => row.cost === null) && '≥ '}{money(sum(lastMinute))}</span>
                {lastReceipt && <span>{t('cost.time')} · {new Date(lastReceipt.time).toLocaleString()}</span>}
              </>}
            </div>}
            {!id && latestWallet !== undefined && <small>{t('balance.current')} · {new Date(latestWallet).toLocaleString()}
              {start > 0 && <span>　{t('cost.range')} · {new Date(start).toLocaleString()} – {new Date(now).toLocaleString()}</span>}
            </small>}
            <small>{t('cost.note')}</small>
          </header>
          {data && (tab === 'details' ? <CostDetails rows={rows} t={t} saveCsv={saveCsv} />
            : tab === 'analysis' ? <CostAnalysis rows={rows} t={t} account={!id} /> : <>
              <CostOverview id={id} t={t} rows={rows} all={all} samples={samples} label={label} showSession={showSession} />
              {limits.failed && <p role="alert">{t('spending.failed')}</p>}
              {limits.data && <CostLimits data={limits.data} useResource={useResource} t={t} start={start} account={!id} />}
            </>)}
        </>}
    </div>
  </div>
}

/** @param props - Selection and session revision. @returns The active conversation's cost tab. */
export function SessionCosts(props: PropsRuntime<'conversation.view'> & Shared) {
  const { sessionId, useProjection, useResource, useSession } = props
  const billingId = props.useSessions((list) => {
    const entry = list.byId[sessionId]
    const side = entry?.origin === 'side' || entry?.projectionValues?.sessionListMetadata?.side !== undefined
    return side && entry.parentId ? entry.parentId : sessionId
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
