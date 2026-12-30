/** Time bar above the widget grid: the tier switcher and the two-handle window every widget and the stream sample. */
import type { CostRangePreference } from '@deepseek-ai/dsh-costs/types'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { CostRange } from './CostRange.tsx'
import { CostSegments } from './CostSegments.tsx'
import { COST_TIERS, SESSION_COST_TIERS, resolveCostWindow, resolveTier, tierLabelKey, tierWindow } from './cost-window.ts'
import css from './Costs.module.css'

/**
 * Select the sampling tier and narrow it with the two handles.
 * @param props - Stored selection, the resolving view, the clock and the change callback.
 * @returns The tier switcher over the two-handle window, with the resolved range in text.
 */
export function CostTimeBar({ range, session, now, earliest = 0, change, t }: {
  range: CostRangePreference
  session: boolean
  now: number
  earliest?: number
  change: (next: CostRangePreference) => void
  t: PropsLocale<'settings.account'>['t']
}) {
  const tier = resolveTier(range.tier, session)
  const tiers = session ? SESSION_COST_TIERS : COST_TIERS
  const span = tierWindow(tier, now, earliest)
  const at = (position: number) => Math.round(span.from + (span.to - span.from) * position / 100)
  const sampling = resolveCostWindow(range, { now, session, earliest })
  const narrowed = range.start > 0 || range.end < 100
  return <div className={css.timeBar}>
    <CostSegments value={tier} options={tiers.map(value => ({ value, label: t(tierLabelKey(value)) }))}
      className={tiers.length > 4 ? css.timeSegmentsScroll : undefined}
      label={t('cost.range')} onChange={(value) => { change({ ...range, tier: value }) }} />
    <CostRange range={{ start: range.start, end: range.end }} label={position => new Date(at(position)).toLocaleString()}
      change={(next) => { change({ ...range, start: next.start, end: next.end }) }} t={t} />
    <div className={css.timeBarFooter}>
      <small className={css.timeBarWindow}>{new Date(sampling.from).toLocaleString()} – {new Date(sampling.to).toLocaleString()}</small>
      {narrowed && (
        <button type="button" className={css.timeBarReset} onClick={() => { change({ ...range, start: 0, end: 100 }) }}>
          {t('cost.clearFilter')}
        </button>
      )}
    </div>
  </div>
}
