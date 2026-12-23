/** Request-level cost inspection and export. */
import { useMemo, useState } from 'react'
import { Button, Input, Select } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { activities, components, money, type Charge } from './cost-report.ts'
import css from './Costs.module.css'

type T = PropsLocale<'settings.account'>['t']
const columns = ['time', 'turn', 'step', 'kind', 'provider', 'model', 'input', 'cacheRead', 'cacheWrite', 'output', 'searches', 'cost',
  'firstTokenMs', 'durationMs', 'sessionId'] as const
type Column = typeof columns[number]
const limit = 25
function display(t: T, row: Charge, column: Column) {
  const value = row[column]
  if (value === null) return '—'
  if (column === 'time') return new Date(row.time).toLocaleString()
  if (column === 'cost') return money(row.cost ?? 0)
  if (column === 'kind') return t(row.kind === 'title' ? 'cost.titleGen' : `cost.${row.kind}`)
  return value
}

/** @param props - Selected scope, translated labels and local file action. @returns Paged details and export. */
export function CostDetails({ rows, t, saveCsv }: { rows: Charge[]; t: T; saveCsv: (rows: Charge[]) => Promise<void> }) {
  const [filter, setFilter] = useState('')
  const [kind, setKind] = useState('')
  const [page, setPage] = useState(0)
  const [failed, setFailed] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [sort, setSort] = useState<{ key: Column; ascending: boolean }>({ key: 'time', ascending: false })
  const filtered = useMemo(() => {
    const query = filter.trim().toLocaleLowerCase()
    return rows.filter(row => (!kind || (kind === 'unpriced' ? row.cost === null : row.kind === kind))
      && [row.provider, row.model, row.sessionId, row.billingId].join(' ').toLocaleLowerCase().includes(query)).sort((a, b) => {
      const x = a[sort.key], y = b[sort.key]
      if (x === y) return 0
      if (x === null || y === null) return x === null ? 1 : -1
      return (x < y ? -1 : 1) * (sort.ascending ? 1 : -1)
    })
  }, [filter, kind, rows, sort])
  const pages = Math.max(1, Math.ceil(filtered.length / limit))
  const active = Math.min(pages - 1, page)
  return <section className={css.card}>
    <div className={css.actions}>
      <Input type="search" aria-label={t('cost.filter')} placeholder={t('cost.filter')} value={filter}
        onChange={(event) => { setFilter(event.currentTarget.value); setPage(0) }} />
      <Select label={t('cost.kind')} value={kind} options={[{ value: '', label: t('cost.all') },
        ...[...activities, 'unpriced' as const].map(value => ({ value, label: t(value === 'title' ? 'cost.titleGen' : `cost.${value}`) }))]}
      onChange={(value) => { setPage(0); setKind(value) }} />
      <Button size="sm" disabled={!filtered.length || exporting} onClick={() => {
        setFailed(false)
        setExporting(true)
        void saveCsv(filtered).catch(() => { setFailed(true) }).finally(() => { setExporting(false) })
      }}>{t('cost.export')}</Button>
    </div>
    {failed && <p role="alert">{t('cost.exportFailed')}</p>}
    <div className={css.scroll} tabIndex={0} role="region" aria-label={t('cost.details')}>
      <table className={css.table} aria-label={t('cost.details')}><thead><tr>
        {columns.map(key => <th key={key} scope="col" aria-sort={sort.key === key ? sort.ascending ? 'ascending' : 'descending' : 'none'}>
          <button type="button" onClick={() => { setPage(0); setSort({ key, ascending: sort.key === key && !sort.ascending }) }}>
            {t(`cost.${key}`)} {sort.key === key && <span aria-hidden="true">{sort.ascending ? '↑' : '↓'}</span>}
          </button>
        </th>)}
        {components.map(key => <th key={key} scope="col">{t(`cost.${key}`)} (¥)</th>)}
      </tr></thead>
      <tbody>{filtered.slice(active * limit, (active + 1) * limit).map(row => <tr key={row.sessionId + ':' + String(row.seq)}>
        {columns.map(key => <td key={key}>{display(t, row, key)}</td>)}
        {components.map(key => <td key={key}>{row.parts ? money(row.parts[key]) : '—'}</td>)}
      </tr>)}</tbody></table>
    </div>
    <div className={css.row}>
      <span>{t('spending.sessionRequests', { count: filtered.length })}</span>
      <div className={css.actions}>
        <Button size="sm" disabled={active === 0} onClick={() => { setPage(active - 1) }}>{t('cost.prev')}</Button>
        <span>{active + 1} / {pages}</span>
        <Button size="sm" disabled={active + 1 >= pages} onClick={() => { setPage(active + 1) }}>{t('cost.next')}</Button>
      </div>
    </div>
  </section>
}
