// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { CostAnalysis } from '../src/client/CostAnalysis.tsx'
import { CostOverview } from '../src/client/CostOverview.tsx'
import { CostDetails } from '../src/client/CostDetails.tsx'
import { en, zh, ja, de, fr, pt, es, ru } from '../src/client/locales.ts'
import type { Charge } from '../src/client/cost-report.ts'

afterEach(cleanup)

const id = SessionId('main')
const rows: Charge[] = Array.from({ length: 61 }, (_, i) => ({
  sessionId: id, billingId: id, seq: i, time: i * 1000, kind: i === 2 ? 'summary' : 'answer', turn: i, step: 1,
  input: 12, output: 8, cacheRead: 20, cacheWrite: 8, firstTokenMs: 40, durationMs: 80,
  provider: 'test', model: 'model', searches: 0, cost: 48, parts: { input: 12, output: 8, cacheRead: 20, cacheWrite: 8, search: 0 },
}))

it.each([en, zh, ja, de, fr, pt, es, ru].map(labels => [labels['cost.title'], labels] as const))(
  'presents accessible keyboard charts and paged request details in %s', (_language, labels) => {
    const t = makeTranslate(labels)
    const view = render(<CostOverview id={id} label={key => key} t={t} rows={rows} all={rows} samples={[]} showSession={vi.fn()} />)
    const plot = screen.getByRole('slider', { name: t('cost.cumulative') })
    fireEvent.keyDown(plot, { key: 'Home' })
    expect(plot.getAttribute('aria-valuetext')).toContain('¥0.00')
    fireEvent.keyDown(plot, { key: 'ArrowRight' })
    expect(plot.getAttribute('aria-valuetext')).toContain('¥0.000048')
    view.rerender(<CostAnalysis account={false} rows={rows} t={t} />)
    expect(screen.getByRole('slider', { name: t('cost.context') }).getAttribute('aria-valuemax')).toBe('60')
    fireEvent.click(screen.getByRole('button', { name: t('cost.prev') }))
    expect(screen.getByRole('slider', { name: t('cost.context') }).getAttribute('aria-valuemax')).toBe('1')
    const save = vi.fn(async () => {})
    view.rerender(<CostDetails rows={rows} t={t} saveCsv={save} />)
    expect(screen.getAllByRole('row')).toHaveLength(26)
    fireEvent.click(screen.getByRole('button', { name: t('cost.next') }))
    fireEvent.click(screen.getByRole('button', { name: t('cost.next') }))
    expect(screen.getAllByRole('row')).toHaveLength(12)
    fireEvent.click(screen.getByRole('button', { name: t('cost.turn') }))
    fireEvent.click(screen.getByRole('button', { name: t('cost.export') }))
    expect(save).toHaveBeenCalledWith(rows.toReversed())
  },
)

it('counts only current-session unpriced requests in the session share card', () => {
  const t = makeTranslate(en)
  const otherId = SessionId('other')
  const sessionRows: Charge[] = [rows[0]!]
  const accountRows: Charge[] = [
    rows[0]!,
    {
      ...rows[0]!, sessionId: otherId, billingId: otherId, seq: 1, cost: null,
      parts: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, search: 0 },
    },
  ]
  render(<CostOverview id={id} label={key => key} t={t} rows={sessionRows} all={accountRows} samples={[]} showSession={vi.fn()} />)
  expect(screen.getByText('0 / 1')).toBeTruthy()
})
