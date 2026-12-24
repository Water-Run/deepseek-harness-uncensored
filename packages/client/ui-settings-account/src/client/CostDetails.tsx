/** Request-level cost inspection. The report owns the view, so its tiles and the export follow the same filter. */
import { memo, useRef } from 'react'
import { Button, IconCloseFillRegular, IconSearchOutlineRegular, Input, Select } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SpendKind, SpendOrigin } from '@deepseek-ai/dsh-spend-limit/types'
import { OriginBadge } from './CostOverview.tsx'
import { CostSegments } from './CostSegments.tsx'
import { activities, activityLabels, components, money, origins, type Charge } from './cost-report.ts'
import css from './Costs.module.css'

type T = PropsLocale<'settings.account'>['t']
const columns = ['time', 'turn', 'step', 'kind', 'provider', 'model', 'input', 'cacheRead', 'cacheWrite', 'output', 'searches', 'cost',
  'firstTokenMs', 'durationMs', 'sessionId'] as const
type Column = typeof columns[number]
const text: ReadonlySet<Column> = new Set(['time', 'turn', 'kind', 'provider', 'model', 'sessionId'])
const limit = 25

/** Filters, order and page of the request table. An empty choice matches every request. */
export interface RequestView {
  query: string
  kind: SpendKind | ''
  origin: SpendOrigin | ''
  unpriced: boolean
  sort: { key: Column; ascending: boolean }
  page: number
}

/** Every request, newest first. */
export const allRequests: RequestView = { query: '', kind: '', origin: '', unpriced: false, sort: { key: 'time', ascending: false }, page: 0 }

/**
 * Apply the filters and order shared by the table and the CSV export.
 * @param rows - Scope rows.
 * @param view - Selected filters and order. The page is ignored.
 * @returns Matching requests, with missing values last in either direction.
 */
export function selectRequests(rows: readonly Charge[], { query, kind, origin, unpriced, sort }: RequestView): Charge[] {
  const needle = query.trim().toLocaleLowerCase()
  return rows.filter(row => (!kind || row.kind === kind) && (!origin || row.origin === origin) && (!unpriced || row.cost === null)
    && [row.provider, row.model, row.sessionId, row.billingId].join(' ').toLocaleLowerCase().includes(needle)).sort((a, b) => {
    const x = a[sort.key], y = b[sort.key]
    if (x === y) return 0
    if (x === null || y === null) return x === null ? 1 : -1
    return (x < y ? -1 : 1) * (sort.ascending ? 1 : -1)
  })
}

function display(t: T, row: Charge, column: Column) {
  const value = row[column]
  if (value === null) return '—'
  if (column === 'time') return new Date(row.time).toLocaleString()
  if (column === 'cost') return money(row.cost ?? 0)
  if (column === 'kind') return t(activityLabels[row.kind])
  if (column === 'turn' || column === 'step' || typeof value === 'string') return value
  return value.toLocaleString()
}

/**
 * One page of requests with the filters on a single line.
 * @param props - Requests matching the view, the view itself and its change callback.
 * @returns The filters, the pager and the table.
 */
export const CostDetails = memo(function CostDetails({ rows, view, change, t, showHeader = true }: {
  rows: Charge[]
  view: RequestView
  /** Any change other than turning the page returns to the first page. */
  change: (patch: Partial<RequestView>) => void
  t: T
  showHeader?: boolean
}) {
  const search = useRef<HTMLInputElement>(null)
  const { sort } = view
  const pages = Math.max(1, Math.ceil(rows.length / limit))
  const active = Math.min(pages - 1, view.page)
  const clear = () => { change({ query: '' }); search.current?.focus() }
  const originOptions = ([ '', ...origins ] as const).map(origin => ({
    value: origin,
    label: t(origin === '' ? 'cost.all' : origin === 'main' ? 'cost.mainShort' : `cost.${origin}`),
  }))
  const table = (
    <div className={css.scroll} tabIndex={0} role="region" aria-label={t('cost.details')}>
      <table className={css.table} aria-label={t('cost.details')}><thead><tr>
        {columns.map(key => <th key={key} scope="col" data-number={text.has(key) ? undefined : ''}
          aria-sort={sort.key === key ? sort.ascending ? 'ascending' : 'descending' : 'none'}>
          <button type="button" onClick={() => { change({ sort: { key, ascending: sort.key === key && !sort.ascending } }) }}>
            {t(`cost.${key}`)} {sort.key === key && <span aria-hidden="true">{sort.ascending ? '↑' : '↓'}</span>}
          </button>
        </th>)}
        {components.map(key => <th key={key} scope="col" data-number="">{t(`cost.${key}`)} (¥)</th>)}
      </tr></thead>
      <tbody>{rows.slice(active * limit, (active + 1) * limit).map(row => <tr key={row.sessionId + ':' + String(row.seq)}>
        {columns.map(key => <td key={key} data-number={text.has(key) ? undefined : ''}>
          {key === 'turn' && <OriginBadge origin={row.origin} t={t} />}{display(t, row, key)}</td>)}
        {components.map(key => <td key={key} data-number="">{row.parts ? money(row.parts[key]) : '—'}</td>)}
      </tr>)}</tbody></table>
      {rows.length === 0 && <p>{t('cost.noMatch')}</p>}
    </div>
  )
  if (!showHeader) return <>
    {table}
    <div className={css.pagerRow}>
      <small>{t('cost.times', { count: rows.length })}</small>
      <div className={css.actions}>
        <Button size="sm" disabled={active === 0} onClick={() => { change({ page: active - 1 }) }}>{t('cost.prev')}</Button>
        <span className={css.pageCount}>{active + 1} / {pages}</span>
        <Button size="sm" disabled={active + 1 >= pages} onClick={() => { change({ page: active + 1 }) }}>{t('cost.next')}</Button>
      </div>
    </div>
  </>
  return <section className={css.card} data-cost-section="details" tabIndex={-1} aria-label={t('cost.details')}>
    <div className={css.head}>
      <h3>{t('cost.details')}</h3>
      <div className={css.filters}>
        <span className={css.search}>
          <Input ref={search} type="search" icon={<IconSearchOutlineRegular size={14} />} aria-label={t('cost.filter')} placeholder={t('cost.filter')} value={view.query}
            onChange={(event) => { change({ query: event.currentTarget.value }) }}
            onKeyDown={(event) => {
              // The first Escape clears the search. The next one may close the dialog around it.
              if (event.key !== 'Escape' || !view.query || event.nativeEvent.isComposing) return
              event.preventDefault()
              clear()
            }} />
          {view.query && <button type="button" aria-label={t('cost.clearSearch')} onClick={clear}><IconCloseFillRegular size={14} /></button>}
        </span>
        <Select className={css.select} label={t('cost.kind')} value={view.kind} onChange={(kind) => { change({ kind }) }}
          options={[{ value: '', label: t('cost.allKinds') }, ...activities.map(value => ({ value, label: t(activityLabels[value]) }))]} />
        <CostSegments value={view.origin} options={originOptions} onChange={(origin) => { change({ origin }) }} label={t('cost.sources')} />
        <button type="button" className={css.chip} aria-pressed={view.unpriced} onClick={() => { change({ unpriced: !view.unpriced }) }}>{t('cost.onlyUnpriced')}</button>
      </div>
      <div className={css.actions}>
        <small>{t('cost.times', { count: rows.length })}</small>
        <Button size="sm" disabled={active === 0} onClick={() => { change({ page: active - 1 }) }}>{t('cost.prev')}</Button>
        <span className={css.pageCount}>{active + 1} / {pages}</span>
        <Button size="sm" disabled={active + 1 >= pages} onClick={() => { change({ page: active + 1 }) }}>{t('cost.next')}</Button>
      </div>
    </div>
    {table}
  </section>
})
