/** Wrapping button group with an animated sliding pill indicator for cost periods, grouping modes, and filters. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import css from './Costs.module.css'

/** One option in a {@link CostSegments} group. */
export interface CostSegmentOption<Value extends string> {
  value: Value
  label: string
}

interface ThumbRect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/**
 * Render mutually exclusive buttons with a smooth sliding pill indicator.
 * @param props - Controlled value, display options, accessible group label, and change handler.
 * @returns A `role="group"` switcher matching the toolbar button height.
 */
export function CostSegments<Value extends string>({ value, options, onChange, label, className }: {
  value: Value
  options: readonly CostSegmentOption<Value>[]
  onChange: (next: Value) => void
  label: string
  className?: string | undefined
}) {
  const groupRef = useRef<HTMLDivElement>(null)
  const measuredOnce = useRef(false)
  const [thumb, setThumb] = useState<ThumbRect | null>(null)
  const [animated, setAnimated] = useState(false)

  const measure = useCallback(() => {
    const active = groupRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    if (!active || active.offsetWidth === 0 || active.offsetHeight === 0) {
      setThumb(null)
      return
    }
    const next: ThumbRect = {
      x: active.offsetLeft,
      y: active.offsetTop,
      w: active.offsetWidth,
      h: active.offsetHeight,
    }
    setThumb(previous => (
      previous !== null && previous.x === next.x && previous.y === next.y
        && previous.w === next.w && previous.h === next.h
        ? previous
        : next
    ))
    if (measuredOnce.current) setAnimated(true)
    else measuredOnce.current = true
  }, [])

  useLayoutEffect(measure, [measure, value, options])

  useEffect(() => {
    const group = groupRef.current
    if (group === null || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(group)
    return () => { observer.disconnect() }
  }, [measure])

  const thumbStyle: CSSProperties | undefined = thumb === null
    ? undefined
    : {
      width: `${String(thumb.w)}px`,
      height: `${String(thumb.h)}px`,
      transform: `translate3d(${String(thumb.x)}px, ${String(thumb.y)}px, 0)`,
    }

  return (
    <div
      ref={groupRef}
      className={[css.segment, className].filter(Boolean).join(' ')}
      data-thumb={thumb !== null ? 'true' : undefined}
      role="group"
      aria-label={label}
    >
      {thumbStyle !== undefined && (
        <span
          className={css.segmentThumb}
          data-animated={animated ? 'true' : undefined}
          style={thumbStyle}
          aria-hidden="true"
        />
      )}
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
