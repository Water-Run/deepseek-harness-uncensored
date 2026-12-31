/** Full-width trajectory-style overview timeline pinned above both columns of the cost panel. @module */
import { memo, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactElement } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { CostRangePreference } from '@deepseek-ai/dsh-costs/types'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { atIndex } from './chart-data.ts'
import { firstAt, type CostWindow } from './cost-ledger.ts'
import { ORIGIN_KEYS } from './cost-widget-props.ts'
import { activityLabels, briefCount, money, type Charge } from './cost-report.ts'
import css from './CostTimeline.module.css'

type T = PropsLocale<'settings.account'>['t']
type SpanTone = 'main' | 'side' | 'btw' | 'search' | 'aux'

/** Minimum slot count used to scale short sessions so 1-5 requests stay crisp blocks rather than full-width stripes. */
const MIN_PACKED_SLOTS = 6
/** Slots the strip draws at most; a longer history merges the requests that share one slot and lane. */
const MAX_SLOTS = 360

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

/** One drawn block: a request, or the neighbouring requests of one lane that share a slot. */
interface TimelineMark {
  readonly key: string
  readonly lane: 0 | 1 | 2
  readonly tone: SpanTone
  readonly leftPct: number
  readonly widthPct: number
  readonly ttftPct: number | null
  /** Positions of the first and last request the block covers. */
  readonly first: number
  readonly last: number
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
  /** Progress of the first read, shown while there is nothing to plot. */
  readonly loading?: string | undefined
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
 * Bound the blocks the strip draws. A slot is narrower than the smallest visible block, so merging loses no detail.
 * @param spans - Packed requests, oldest first.
 * @returns One block per request, or one per occupied slot and lane in a long history.
 */
function marksOf(spans: readonly TimelineSpan[]): readonly TimelineMark[] {
  if (spans.length <= MAX_SLOTS) {
    return spans.map(({ key, lane, tone, leftPct, widthPct, ttftPct }, position) =>
      ({ key, lane, tone, leftPct, widthPct, ttftPct, first: position, last: position }))
  }
  const slots = new Map<string, TimelineMark>()
  for (const [position, { lane, tone, leftPct, endPct }] of spans.entries()) {
    const key = `${String(Math.floor(leftPct * MAX_SLOTS / 100))}:${String(lane)}`
    const mark = slots.get(key)
    slots.set(key, mark === undefined
      ? { key, lane, tone, leftPct, widthPct: endPct - leftPct, ttftPct: null, first: position, last: position }
      : { ...mark, widthPct: endPct - mark.leftPct, last: position })
  }
  return [...slots.values()]
}

/** The drawn blocks. Hovering and brushing move overlays above them, so pointer input never redraws this layer. */
const TimelineMarks = memo(function TimelineMarks({ marks, boundaries, first, last }: {
  marks: readonly TimelineMark[]
  boundaries: readonly number[]
  /** Positions of the first and last request inside the selected range. */
  first: number
  last: number
}): ReactElement {
  return <>
    <div className={css.boundaries} aria-hidden="true">
      {boundaries.map(leftPct => (
        <span key={leftPct} className={css.boundary} style={{ left: `${String(leftPct)}%` }} />
      ))}
    </div>
    <div className={css.lanes} aria-hidden="true">
      {marks.map(mark => <TimelineBlock key={mark.key} mark={mark} selected={mark.last >= first && mark.first <= last} />)}
    </div>
  </>
})

function TimelineBlock({ mark, selected, hovered = false }: {
  mark: Pick<TimelineMark, 'lane' | 'tone' | 'leftPct' | 'widthPct' | 'ttftPct'>
  selected: boolean
  hovered?: boolean
}): ReactElement {
  const style: CSSProperties & { '--cost-left': string; '--cost-width': string; '--cost-ttft'?: string } = {
    '--cost-left': `${String(mark.leftPct)}%`,
    '--cost-width': `${String(mark.widthPct)}%`,
    ...(mark.ttftPct !== null ? { '--cost-ttft': `${String(mark.ttftPct)}%` } : {}),
  }
  return <span className={css.span} data-lane={mark.lane} data-tone={mark.tone}
    data-has-ttft={mark.ttftPct !== null ? 'true' : undefined} data-selected={selected ? 'true' : 'false'}
    data-hovered={hovered ? 'true' : undefined} style={style} />
}

/**
 * Full-width three-lane timeline strip mirroring the Trajectory overview with idle-compressed proportional blocks.
 * Dragging brushes the shared time-range handles; hovering previews exact request details.
 * @param props - Tier-scoped charges, tier bounds, shared range preference and locale translator.
 * @returns The pinned overview strip above the two-column cost layout.
 */
export const CostTimeline = memo(function CostTimeline({
  rows, tierSpan, range, change, loading, t,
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
    // More turns than slots would rule the whole strip with evenly spaced lines.
    return { spans: built, boundaries: turns.length > MAX_SLOTS ? [] : turns }
  }, [rows])
  const marks = useMemo(() => marksOf(spans), [spans])

  const tierDuration = Math.max(1, tierSpan.to - tierSpan.from)
  const rangeNarrowed = range.start > 0 || range.end < 100
  const dragging = drag !== null && drag.moved
  const dragStart = dragging ? Math.min(drag.anchor, drag.current) : 0
  const dragEnd = dragging ? Math.max(drag.anchor, drag.current) : 100
  const winFrom = tierSpan.from + tierDuration * range.start / 100
  const winTo = tierSpan.from + tierDuration * range.end / 100

  const selectedFirst = rangeNarrowed ? firstAt(rows, winFrom) : 0
  const selectedLast = rangeNarrowed ? firstAt(rows, Math.floor(winTo) + 1) - 1 : rows.length - 1

  let selectionBox: { left: number; width: number } | null = null
  if (dragging) {
    selectionBox = { left: dragStart, width: Math.max(0.5, dragEnd - dragStart) }
  } else if (rangeNarrowed && selectedFirst <= selectedLast) {
    const left = atIndex(spans, selectedFirst).leftPct
    selectionBox = { left, width: Math.max(0.5, atIndex(spans, selectedLast).endPct - left) }
  }

  const pctFromClientX = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return 0
    return clamp((clientX - rect.left) / rect.width * 100, 0, 100)
  }

  // Spans are packed without gaps, so the last one starting at or before the pointer is the nearest.
  const nearestSpan = (pct: number): TimelineSpan | null => {
    if (spans.length === 0) return null
    let low = 0
    let high = spans.length - 1
    while (low < high) {
      const middle = (low + high + 1) >>> 1
      if (atIndex(spans, middle).leftPct <= pct) low = middle
      else high = middle - 1
    }
    return atIndex(spans, low)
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
  const brush: CSSProperties & { '--cost-brush-start'?: string; '--cost-brush-end'?: string } = dragging
    ? { '--cost-brush-start': `${String(dragStart)}%`, '--cost-brush-end': `${String(dragEnd)}%` }
    : {}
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
            loading === undefined
              ? <span className={css.empty}>{t('cost.widgetEmpty')}</span>
              : <span className={css.empty} role="status"><StateDot state="ongoing" size={11} />{loading}</span>
          ) : (
            <>
              <div
                className={css.marks}
                data-brushing={dragging ? 'true' : undefined}
                style={brush}
              >
                <TimelineMarks marks={marks} boundaries={boundaries} first={selectedFirst} last={selectedLast} />
              </div>
              {hoveredSpan !== null && (
                <div className={css.lanes} aria-hidden="true"><TimelineBlock mark={hoveredSpan} selected hovered /></div>
              )}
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
