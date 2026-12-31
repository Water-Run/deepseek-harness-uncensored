/** Full-width trajectory-style overview timeline pinned above both columns of the cost panel. @module */
import { memo, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactElement } from 'react'
import type { CostRangePreference } from '@deepseek-ai/dsh-costs/types'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { CostWindow } from './cost-ledger.ts'
import { ORIGIN_KEYS } from './cost-widget-props.ts'
import { activityLabels, briefCount, money, type Charge } from './cost-report.ts'
import css from './CostTimeline.module.css'

type T = PropsLocale<'settings.account'>['t']
type SpanTone = 'main' | 'side' | 'btw' | 'search' | 'aux'

/** Minimum slot count used to scale short sessions so 1-5 requests stay crisp blocks rather than full-width stripes. */
const MIN_PACKED_SLOTS = 6

interface TimelineSpan {
  readonly key: string
  readonly row: Charge
  readonly rowDuration: number
  readonly lane: 0 | 1 | 2
  readonly tone: SpanTone
  readonly leftPct: number
  readonly endPct: number
  readonly widthPct: number
  readonly ttftPct: number | null
}

/** Props of {@link CostTimeline}. */
export interface CostTimelineProps {
  /** All charges in the active tier window (oldest first), before handle narrowing. */
  readonly rows: readonly Charge[]
  /** Unnarrowed time bounds of the active tier. */
  readonly tierSpan: CostWindow
  /** Current tier and whole-percent handle selection. */
  readonly range: CostRangePreference
  /** Commit a brushed or reset selection into the shared range preference. */
  readonly change: (next: CostRangePreference) => void
  /** Locale-bound translate function of the account namespace. */
  readonly t: T
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value))
}

function spanToneOf(row: Charge): { lane: 0 | 1 | 2; tone: SpanTone } {
  if (row.origin === 'side') return { lane: 1, tone: 'side' }
  if (row.origin === 'btw') return { lane: 1, tone: 'btw' }
  if (row.kind === 'answer' || row.kind === 'retry') return { lane: 0, tone: 'main' }
  if (row.kind === 'search') return { lane: 2, tone: 'search' }
  return { lane: 2, tone: 'aux' }
}

function formatDuration(ms: number, unitMs: string): string {
  return ms < 1_000 ? `${Math.round(ms).toLocaleString()} ${unitMs}` : `${(ms / 1_000).toFixed(1)}s`
}

/**
 * Full-width three-lane timeline strip mirroring the Trajectory overview with idle-compressed proportional blocks.
 * Dragging brushes the shared time-range handles; hovering previews exact request details.
 * @param props - Tier-scoped charges, tier bounds, shared range preference and locale translator.
 * @returns The pinned overview strip above the two-column cost layout.
 */
export const CostTimeline = memo(function CostTimeline({
  rows, tierSpan, range, change, t,
}: CostTimelineProps): ReactElement {
  const trackRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ pointerId: number; anchor: number; current: number; moved: boolean } | null>(null)
  const [hover, setHover] = useState<{ pct: number; span: TimelineSpan | null } | null>(null)

  const { spans, boundaries } = useMemo(() => {
    const built: TimelineSpan[] = []
    const turns: number[] = []
    if (rows.length === 0) return { spans: built, boundaries: turns }

    let timedSum = 0
    let timedCount = 0
    for (const row of rows) {
      if (row.durationMs !== null && row.durationMs > 0) {
        timedSum += row.durationMs
        timedCount += 1
      }
    }
    const meanDur = timedCount > 0 ? timedSum / timedCount : 1_000
    const weighted = rows.map((row) => {
      const rowDuration = row.durationMs !== null && row.durationMs > 0 ? row.durationMs : 0
      const weight = rowDuration > 0 ? meanDur * 0.35 + rowDuration * 0.65 : meanDur * 0.7
      return { row, rowDuration, weight }
    })
    const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0)
    const domainWeight = rows.length < MIN_PACKED_SLOTS
      ? totalWeight * (MIN_PACKED_SLOTS / rows.length)
      : totalWeight

    let cursor = 0
    let previousTurn: string | undefined
    for (const { row, rowDuration, weight } of weighted) {
      const { lane, tone } = spanToneOf(row)
      const leftPct = cursor / domainWeight * 100
      const widthPct = weight / domainWeight * 100
      const endPct = leftPct + widthPct
      cursor += weight
      const ttftPct = tone === 'main' && rowDuration > 0 && row.firstTokenMs !== null && row.firstTokenMs > 0
        ? Math.round(clamp(row.firstTokenMs / rowDuration * 100, 8, 92))
        : null
      const turnKey = `${row.sessionId}#${String(row.turn ?? '')}`
      if (previousTurn !== undefined && turnKey !== previousTurn) turns.push(leftPct)
      previousTurn = turnKey
      built.push({
        key: `${row.sessionId}:${String(row.seq)}:${row.kind}:${String(row.time)}`,
        row,
        rowDuration,
        lane,
        tone,
        leftPct,
        endPct,
        widthPct,
        ttftPct,
      })
    }
    return { spans: built, boundaries: turns }
  }, [rows])

  const tierDuration = Math.max(1, tierSpan.to - tierSpan.from)
  const rangeNarrowed = range.start > 0 || range.end < 100
  const dragging = drag !== null && drag.moved
  const dragStart = dragging ? Math.min(drag.anchor, drag.current) : 0
  const dragEnd = dragging ? Math.max(drag.anchor, drag.current) : 100
  const winFrom = tierSpan.from + tierDuration * range.start / 100
  const winTo = tierSpan.from + tierDuration * range.end / 100

  const isInside = (span: TimelineSpan): boolean => {
    if (dragging) return span.endPct >= dragStart && span.leftPct <= dragEnd
    if (!rangeNarrowed) return true
    return span.row.time >= winFrom && span.row.time <= winTo
  }

  let selectionBox: { left: number; width: number } | null = null
  if (dragging) {
    selectionBox = { left: dragStart, width: Math.max(0.5, dragEnd - dragStart) }
  } else if (rangeNarrowed) {
    let firstLeft: number | null = null
    let lastEnd = 0
    for (const span of spans) {
      if (span.row.time < winFrom || span.row.time > winTo) continue
      if (firstLeft === null) firstLeft = span.leftPct
      lastEnd = span.endPct
    }
    if (firstLeft !== null) selectionBox = { left: firstLeft, width: Math.max(0.5, lastEnd - firstLeft) }
  }

  const pctFromClientX = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return 0
    return clamp((clientX - rect.left) / rect.width * 100, 0, 100)
  }

  const nearestSpan = (pct: number): TimelineSpan | null => {
    let best: TimelineSpan | null = null
    let bestDistance = Number.POSITIVE_INFINITY
    for (const span of spans) {
      const distance = pct >= span.leftPct && pct <= span.endPct
        ? 0
        : Math.min(Math.abs(pct - span.leftPct), Math.abs(pct - span.endPct))
      if (distance <= bestDistance) {
        bestDistance = distance
        best = span
      }
    }
    return best
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || spans.length === 0) return
    const pct = pctFromClientX(event.clientX)
    setDrag({ pointerId: event.pointerId, anchor: pct, current: pct, moved: false })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const pct = pctFromClientX(event.clientX)
    setHover({ pct, span: nearestSpan(pct) })
    if (drag !== null && drag.pointerId === event.pointerId) {
      const moved = drag.moved || Math.abs(pct - drag.anchor) >= 1
      setDrag({ ...drag, current: pct, moved })
    }
  }

  const finishDrag = (event: PointerEvent<HTMLDivElement>, commit: boolean): void => {
    if (drag === null || drag.pointerId !== event.pointerId) return
    if (commit && drag.moved) {
      const low = Math.min(drag.anchor, drag.current)
      const high = Math.max(drag.anchor, drag.current)
      const selected = spans.filter(span => span.endPct >= low && span.leftPct <= high)
      const first = selected[0]
      const last = selected.at(-1)
      if (first !== undefined && last !== undefined) {
        const firstStart = Math.max(tierSpan.from, first.row.time - first.rowDuration)
        const start = clamp(Math.floor((firstStart - tierSpan.from) / tierDuration * 100), 0, 99)
        const end = clamp(Math.max(start + 1, Math.ceil((last.row.time - tierSpan.from) / tierDuration * 100)), 1, 100)
        change({ ...range, start, end })
      }
    }
    setDrag(null)
  }

  const onDoubleClick = (): void => {
    if (rangeNarrowed) change({ ...range, start: 0, end: 100 })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape' && rangeNarrowed) {
      event.preventDefault()
      change({ ...range, start: 0, end: 100 })
    }
  }

  const hoveredSpan = hover?.span ?? null
  const hoveredTokens = hoveredSpan === null || hoveredSpan.row.output === null
    ? null
    : (hoveredSpan.row.input ?? 0) + (hoveredSpan.row.cacheRead ?? 0)
      + (hoveredSpan.row.cacheWrite ?? 0) + hoveredSpan.row.output

  return (
    <div className={css.root} data-cost-timeline="">
      <div className={css.plot}>
        <div className={css.labels} aria-hidden="true">
          <span>{t('cost.timelineMain')}</span>
          <span>{t('cost.timelineAside')}</span>
          <span>{t('cost.timelineAux')}</span>
        </div>
        <div
          ref={trackRef}
          className={css.track}
          role="region"
          tabIndex={0}
          aria-label={t('cost.timeline')}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(event) => { finishDrag(event, true) }}
          onPointerCancel={(event) => { finishDrag(event, false) }}
          onPointerLeave={() => { setHover(null) }}
          onDoubleClick={onDoubleClick}
          onKeyDown={onKeyDown}
        >
          {spans.length === 0 ? (
            <span className={css.empty}>{t('cost.widgetEmpty')}</span>
          ) : (
            <>
              <div className={css.boundaries} aria-hidden="true">
                {boundaries.map((leftPct, index) => (
                  <span key={index} className={css.boundary} style={{ left: `${String(leftPct)}%` }} />
                ))}
              </div>
              <div className={css.lanes} aria-hidden="true">
                {spans.map((span) => {
                  const inside = isInside(span)
                  const style: CSSProperties & {
                    '--cost-left': string
                    '--cost-width': string
                    '--cost-ttft'?: string
                  } = {
                    '--cost-left': `${String(span.leftPct)}%`,
                    '--cost-width': `${String(span.widthPct)}%`,
                    ...(span.ttftPct !== null ? { '--cost-ttft': `${String(span.ttftPct)}%` } : {}),
                  }
                  return (
                    <span
                      key={span.key}
                      className={css.span}
                      data-lane={span.lane}
                      data-tone={span.tone}
                      data-has-ttft={span.ttftPct !== null ? 'true' : undefined}
                      data-selected={inside ? 'true' : 'false'}
                      data-hovered={hoveredSpan?.key === span.key ? 'true' : undefined}
                      style={style}
                    />
                  )
                })}
              </div>
              {selectionBox !== null && (
                <>
                  <div
                    className={css.selection}
                    data-dragging={dragging ? 'true' : undefined}
                    style={{ left: `${String(selectionBox.left)}%`, width: `${String(selectionBox.width)}%` }}
                    aria-hidden="true"
                  />
                  <div
                    className={css.selectionEdges}
                    style={{ left: `${String(selectionBox.left)}%`, width: `${String(selectionBox.width)}%` }}
                    aria-hidden="true"
                  />
                </>
              )}
              {hover !== null && (
                <div className={css.hoverLine} style={{ left: `${String(hover.pct)}%` }} aria-hidden="true" />
              )}
            </>
          )}
        </div>
      </div>
      {hoveredSpan !== null && hover !== null && (
        <div
          className={css.tip}
          role="status"
          style={hover.pct > 65 ? { right: '10px' } : { left: `calc(48px + ${String(Math.max(0, hover.pct - 4))}%)` }}
        >
          <div className={css.tipHead}>
            <span>{t(activityLabels[hoveredSpan.row.kind])}</span>
            {hoveredSpan.row.origin !== 'main' && <span>· {t(ORIGIN_KEYS[hoveredSpan.row.origin])}</span>}
            <span>· {hoveredSpan.row.model ?? hoveredSpan.row.provider ?? '—'}</span>
            <span>· {hoveredSpan.row.cost === null ? t('cost.unpriced') : money(hoveredSpan.row.cost)}</span>
          </div>
          <div className={css.tipSub}>
            {t('cost.turn')} {hoveredSpan.row.turn ?? '—'} · {new Date(hoveredSpan.row.time).toLocaleTimeString()}
            {hoveredTokens !== null ? ` · ${briefCount(hoveredTokens)} ${t('cost.tokensShort')}` : ''}
            {hoveredSpan.row.durationMs !== null ? ` · ${formatDuration(hoveredSpan.row.durationMs, t('cost.unitMs'))}` : ''}
          </div>
        </div>
      )}
    </div>
  )
})
