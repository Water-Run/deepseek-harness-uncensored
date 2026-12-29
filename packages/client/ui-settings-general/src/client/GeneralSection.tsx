/** The General section: a page title over one column of feature-owned item contributions. */
import type { PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './GeneralSection.module.css'

/** Full component props: section owner share, item render share, and the section's own copy. */
export type GeneralSectionComponentProps =
  PropsRuntime<'settings.section'> & PropsRenderSlots<'settings.general.item'> & PropsLocale<'settings'>

/**
 * Render the General section content column.
 * @param props - composed slot props (settings contract).
 * @returns the section element tree.
 */
export function GeneralSection({ renderSlot, t }: GeneralSectionComponentProps) {
  return (
    <div className={css.section}>
      <h2 className={css.title} data-settings-section-title="">{t('general.nav')}</h2>
      <div className={css.rows}>{renderSlot('settings.general.item', {})}</div>
    </div>
  )
}
