/** Equal-width sliding-indicator button group for cost periods, grouping modes, and origin filters. */
import type { CSSProperties } from 'react'
import css from './Costs.module.css'

/** One option in a {@link CostSegments} group. */
export interface CostSegmentOption<Value extends string> {
  value: Value
  label: string
}

/**
 * Render mutually exclusive pressed buttons with equal grid widths and a sliding selection pill.
 * @param props - Controlled value, display options, accessible group label, and change handler.
 * @returns A non-shifting `role="group"` switcher matching the toolbar button height.
 */
export function CostSegments<Value extends string>({ value, options, onChange, label, className }: {
  value: Value
  options: readonly CostSegmentOption<Value>[]
  onChange: (next: Value) => void
  label: string
  className?: string | undefined
}) {
  const selected = options.findIndex(option => option.value === value)
  const style = {
    '--seg-count': String(options.length),
    '--seg-index': String(Math.max(0, selected)),
  } as CSSProperties
  return (
    <div className={[css.segment, className].filter(Boolean).join(' ')} role="group" aria-label={label} style={style}>
      {selected >= 0 && <span className={css.segmentIndicator} aria-hidden="true" />}
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            type="button"
            key={option.value}
            className={css.segmentButton}
            aria-pressed={active}
            onClick={() => { onChange(option.value) }}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
