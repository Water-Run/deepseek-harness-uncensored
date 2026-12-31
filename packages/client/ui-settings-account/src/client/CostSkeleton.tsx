/** Placeholders shown until the first read of a bill completes; they keep the size of what replaces them. @module */
import type { ReactElement } from 'react'
import type { CostWidgetSize } from './cost-widgets.ts'
import { ROW_HEIGHT } from './cost-stream-model.ts'
import css from './CostSkeleton.module.css'

const LINES = [0, 1, 2, 3, 4, 5, 6, 7] as const

/**
 * Stand in for one widget body below its real title.
 * @param props - Grid tier of the widget.
 * @returns Decorative bars; the panel's status line carries the announcement.
 */
export function CostWidgetSkeleton({ size }: { size: CostWidgetSize }): ReactElement {
  return <div className={css.widget} data-size={size} aria-hidden="true">
    <span className={css.fill} />
    <span className={css.fill} />
    <span className={css.fill} />
  </div>
}

/**
 * Stand in for the newest lines of the billing stream.
 * @returns Decorative lines at the height of a request row.
 */
export function CostStreamSkeleton(): ReactElement {
  return <div className={css.stream} aria-hidden="true" data-cost-skeleton="">
    {LINES.map(line => <div key={line} className={css.line} style={{ height: ROW_HEIGHT }}>
      <span className={css.text}><span className={css.fill} /><span className={css.fill} /></span>
      <span className={`${css.fill} ${css.amount}`} />
    </div>)}
  </div>
}
