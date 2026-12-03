/** Balance and spending limits grouped as one block at the end of the Models settings page. */
import { useEffect, useId, useRef } from 'react'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-models/client'
import css from './BudgetSection.module.css'

/** Navigation requests that bring this block into view. */
export interface BudgetSectionInjected {
  hooks: { budgetFocus: SnapshotStore<number> }
  /** @returns whether an unconsumed request exists; consuming it clears it. */
  takeBudgetFocus: () => boolean
}

/**
 * Keep balance and rolling limits together, with independent local drafts.
 * @param props - Settings close action, feature slots, focus requests and localized labels.
 * @returns One continuous budget block.
 */
export function BudgetSection({ close, renderSlot, useBudgetFocus, takeBudgetFocus, t }: Pick<PropsRuntime<'settings.models.footer'>, 'close'>
  & PropsRenderSlots<'settings.budget.item' | 'settings.budget.account'> & PropsLocale<'settings.account'>
  & InjectFace<BudgetSectionInjected>) {
  const root = useRef<HTMLElement | null>(null)
  const titleId = useId()
  const requests = useBudgetFocus(value => value)
  useEffect(() => {
    // The section element is attached before effects run, so a consumed request always has its target.
    if (!takeBudgetFocus()) return
    root.current?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }, [requests, takeBudgetFocus])
  return <section ref={root} className={css.section} aria-labelledby={titleId}>
    <header className={css.heading}>
      <h3 id={titleId}>{t('budget.title')}</h3>
      {renderSlot('settings.budget.account', {})}
    </header>
    <div className={css.panel}>{renderSlot('settings.budget.item', { close }, { only: 'balance' })}</div>
    <div className={css.panel}>{renderSlot('settings.budget.item', { close }, { only: 'spending' })}</div>
  </section>
}
