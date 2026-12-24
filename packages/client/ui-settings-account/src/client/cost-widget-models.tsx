/** Model, billing-part, price, ranking and context widgets of the cost panel. @module */
import { memo, useState } from 'react'
import type { ReactElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { tokensOf, zeroTotals } from './cost-ledger.ts'
import { CostDonut } from './CostArcs.tsx'
import { CostHeatmap } from './CostHeatmap.tsx'
import { CostSegments } from './CostSegments.tsx'
import { CostBars, CostWidgetEmpty } from './CostWidgetParts.tsx'
import type { CostWidgetProps } from './cost-widget-props.ts'
import { activities, activityLabels, briefCount, briefMoney, components, money } from './cost-report.ts'
import css from './CostWidgets.module.css'

/** Shown instead of a model id when a row reported none. */
const UNKNOWN = '—'

/** Most rows a ranking widget lists. */
const RANKING_ROWS = 50

/** Locale keys of the disjoint billing parts. */
const PART_KEYS = {
  input: 'cost.input', cacheRead: 'cost.cacheRead', cacheWrite: 'cost.cacheWrite', output: 'cost.output', search: 'cost.search',
} as const

/** Dimensions the ranking widget switches between. */
const DIMENSIONS = ['model', 'session', 'turn'] as const

/** Locale keys of the ranking dimensions. */
const DIMENSION_KEYS = { model: 'cost.model', session: 'cost.sessionId', turn: 'cost.turn' } as const

type RankingDimension = typeof DIMENSIONS[number]

const modelName = (id: string): string => id === '' ? UNKNOWN : id

/**
 * @param dimension - Grouping the ranking reads.
 * @param id - Group id of that dimension.
 * @param label - Display name of a conversation.
 * @param turnLabel - Translated name of a turn.
 * @returns The group's display name.
 */
function rankingName(dimension: RankingDimension, id: string, label: (id: SessionId) => string, turnLabel: string): string {
  if (dimension === 'model') return modelName(id)
  if (dimension === 'session') return label(SessionId(id))
  const cut = id.lastIndexOf('#')
  const turn = id.slice(cut + 1)
  return label(SessionId(id.slice(0, cut))) + ' · ' + turnLabel + ' ' + (turn === '' ? UNKNOWN : turn)
}

/** Cost per model as a ring, with the largest models ranked below it. */
export const ByModel = memo(function ByModel({ index, t }: CostWidgetProps): ReactElement {
  const groups = index.groups('model')
  if (groups.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <div className={css.widget}>
    <CostDonut title={t('cost.widget.by-model')} hideTitle other={t('cost.rollup')} empty={t('cost.widgetEmpty')}
      shares={groups.map(group => ({ id: group.id, label: modelName(group.id), value: group.cost }))} />
    <CostBars rows={groups.slice(0, 5).map(group => ({
      id: group.id, label: modelName(group.id), value: group.cost,
      text: briefMoney(group.cost) + ' · ' + t('cost.times', { count: group.requests }), title: money(group.cost),
    }))} />
  </div>
})

/** Cost split into the five disjoint billing parts. */
export const ByPart = memo(function ByPart({ index, t }: CostWidgetProps): ReactElement {
  const parts = index.totals().parts
  const shares = components.map(key => ({ id: key, label: t(PART_KEYS[key]), value: parts[key] }))
  if (shares.every(share => share.value <= 0)) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostDonut title={t('cost.widget.by-part')} hideTitle shares={shares} other={t('cost.rollup')}
    empty={t('cost.widgetEmpty')} />
})

/** Token makeup of the context and the answers it produced. */
export const ContextMix = memo(function ContextMix({ index, t }: CostWidgetProps): ReactElement {
  const totals = index.totals()
  const shares = [
    { id: 'input', label: t('cost.input'), value: totals.input },
    { id: 'cacheRead', label: t('cost.cacheRead'), value: totals.cacheRead },
    { id: 'cacheWrite', label: t('cost.cacheWrite'), value: totals.cacheWrite },
    { id: 'output', label: t('cost.output'), value: totals.output },
  ]
  if (shares.every(share => share.value <= 0)) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  return <CostDonut title={t('cost.widget.context-mix')} hideTitle shares={shares} format={value => value.toLocaleString()}
    brief={briefCount} other={t('cost.rollup')} empty={t('cost.widgetEmpty')} />
})

/** Paid amount per million tokens, by model. */
export const UnitPrice = memo(function UnitPrice({ index, t }: CostWidgetProps): ReactElement {
  const groups = index.groups('model')
  if (groups.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const rows = groups.map((group) => {
    const tokens = tokensOf(group)
    const price = tokens > 0 ? group.cost / tokens * 1_000_000 : 0
    return {
      id: group.id, label: modelName(group.id), value: price, text: tokens > 0 ? money(Math.round(price)) : UNKNOWN,
      title: money(group.cost) + ' · ' + t('cost.tokens') + ' ' + tokens.toLocaleString(),
    }
  })
  return <div className={css.widget}>
    <p className={css.note}>{t('cost.unitPrice')} · {t('cost.perMillion')}</p>
    <CostBars rows={rows} />
  </div>
})

/** Cost of every model and activity pair. */
export const ModelKindMatrix = memo(function ModelKindMatrix({ index, t }: CostWidgetProps): ReactElement {
  const groups = index.groups('modelKind')
  if (groups.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const cells = new Map(groups.map(group => [group.id, group]))
  const models = [...new Set(groups.map(group => group.id.slice(0, group.id.lastIndexOf('|'))))]
  const rows = models.map(model => ({
    id: model,
    label: modelName(model),
    cells: activities.map(kind => cells.get(model + '|' + kind) ?? zeroTotals()),
  }))
  return <CostHeatmap title={t('cost.widget.model-kind-matrix')} hideTitle rows={rows}
    columns={activities.map(kind => t(activityLabels[kind]))} measure={total => total.cost}
    other={t('cost.rollup')} empty={t('cost.widgetEmpty')} />
})

/** Cost ranking by model, conversation or turn. */
export const Ranking = memo(function Ranking({ index, label, t }: CostWidgetProps): ReactElement {
  const [dimension, setDimension] = useState<RankingDimension>('model')
  const groups = index.groups(dimension)
  const options = DIMENSIONS.map(value => ({ value, label: t(DIMENSION_KEYS[value]) }))
  if (groups.length === 0) return <CostWidgetEmpty text={t('cost.widgetEmpty')} />
  const rows = groups.slice(0, RANKING_ROWS).map(group => ({
    id: group.id,
    label: rankingName(dimension, group.id, label, t('cost.turn')),
    value: group.cost,
    text: briefMoney(group.cost) + ' · ' + t('cost.times', { count: group.requests }),
    title: money(group.cost),
  }))
  return <div className={css.widget}>
    <CostSegments value={dimension} options={options} label={t('cost.groupBy')} onChange={setDimension} />
    <CostBars rows={rows} />
  </div>
})
