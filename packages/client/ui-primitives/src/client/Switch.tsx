// Switch: two-state toggle. `label` is required and has no default, so a render
// site cannot ship the control without an accessible name.

import clsx from 'clsx'
import css from './Switch.module.css'

/**
 * Render a toggle switch.
 * @param props.checked - the current state; the control is fully controlled.
 * @param props.onChange - called with the state the click asks for.
 * @param props.label - localized accessible name, owned by the render site.
 * @param props.disabled - whether the control refuses input, for example when a deployment locks the toggle.
 * @param props.busy - whether a write of this toggle is in flight; the control refuses input,
 * reports `aria-busy`, and pulses its thumb instead of dimming.
 * @param props.title - localized hover text, typically why the toggle is locked.
 * @param props.describedBy - ID of the text describing this switch.
 * @param props.className - extra class for layout placement.
 * @returns the switch element.
 */
export function Switch({ checked, onChange, label, disabled = false, busy = false, title, className, describedBy }: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  describedBy?: string | undefined
  disabled?: boolean
  busy?: boolean
  title?: string | undefined
  // `| undefined` so a caller can forward an optional class straight through
  // under exactOptionalPropertyTypes (a CSS-module lookup is string|undefined).
  className?: string | undefined
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      title={title}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={clsx(css.switch, className)}
      onClick={() => { onChange(!checked) }}
    >
      <span className={css.thumb} />
    </button>
  )
}
