/** Fixed single-version widget grid of the cost panel. */
import { memo } from 'react'
import type { ReactNode } from 'react'
import type { CostWidgetPlacement } from '@deepseek-ai/dsh-costs/types'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { costWidget } from './cost-widgets.ts'
import css from './CostGrid.module.css'

/** Props of {@link CostGrid}. */
export interface CostGridProps {
  /** Fixed placements in display order. */
  widgets: readonly CostWidgetPlacement[]
  /** Renders one widget's body; the panel supplies the chart. */
  render: (placement: CostWidgetPlacement) => ReactNode
  /** Locale-bound translate function of the account namespace. */
  t: PropsLocale<'settings.account'>['t']
}

const WidgetFrame = memo(function WidgetFrame({
  placement, render, t,
}: {
  placement: CostWidgetPlacement
  render: (placement: CostWidgetPlacement) => ReactNode
  t: PropsLocale<'settings.account'>['t']
}) {
  const meta = costWidget(placement.id)
  const name = meta === undefined ? placement.id : t(`cost.widget.${meta.id}`)
  return (
    <article className={css.frame} data-widget-id={placement.id} data-size={placement.size}>
      <header className={css.frameHead}>
        <h3 className={css.frameTitle}>{name}</h3>
      </header>
      <div className={css.frameBody}>{render(placement)}</div>
    </article>
  )
})

/**
 * Render the fixed curated grid of cost widgets with stable card sizes.
 * @param props - Ordered widget placements, body renderer and locale translator.
 * @returns The responsive two-column widget grid.
 */
export function CostGrid({ widgets, render, t }: CostGridProps) {
  return (
    <div className={css.root}>
      <div className={css.grid} role="region" aria-label={t('cost.grid')}>
        {widgets.map(placement => (
          <WidgetFrame key={placement.id} placement={placement} render={render} t={t} />
        ))}
      </div>
    </div>
  )
}
