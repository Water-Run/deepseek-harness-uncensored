// Composer statistics subscribe to whole-Session projections independently of the visible transcript.

import { memo, useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconDatabaseOutlineRegular, IconGaugeOutlineRegular, Modal, OVERLAY_EXIT_MS, Tooltip, useMobileSheet, useOverlayPresence } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { UseProjection } from '@deepseek-ai/dsh-api-session-controller/client'
import type { InjectFace, OwnerOf } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionStatsProjection } from '@deepseek-ai/dsh-session-stats/client'
import type { TokenUsageProjection } from '@deepseek-ai/dsh-token-meter/client'
import type { ChatViewSlotProps, PerformanceUsageInjected } from '../contract/slots.ts'
import { formatTokensPerSecond } from './message-chrome.ts'
import { formatCacheHitPercent, formatExactTokens, formatTokens } from './token-format.ts'
import { useStatDialog } from './stat-dialog.ts'
import css from './StatsPills.module.css'
import dialogCss from './stat-dialog.module.css'

/**
 * Compact duration: 45.2s under a minute, 2m42s from there on.
 * @param ms - duration in milliseconds.
 * @returns display string.
 */
export function formatDuration(ms: number, t: ChatViewSlotProps['t']): string {
  const s = ms / 1_000
  if (s < 60) return t('duration.compactSeconds', { seconds: Math.round(s * 10) / 10 })
  const whole = Math.round(s)
  return t('duration.compactMinutes', {
    minutes: Math.floor(whole / 60),
    seconds: whole % 60,
  })
}

/**
 * Display-ready cache-hit share of prompt-side input over the whole durable log.
 * @param usage - the session's token-usage projection value.
 * @returns integer text when integer rounding stays below 100, otherwise the
 * minimum decimal precision that still rounds below 100; a full hit returns
 * 100, and no billed input returns null.
 */
export function cacheHitPercent(usage: TokenUsageProjection): string | null {
  const denominator = billedInputTokens(usage)
  return formatCacheHitPercent(usage.cacheReadTokens, denominator)
}

/**
 * Sum the three disjoint prompt-side billing buckets.
 * @param usage - the session's token-usage projection value.
 * @returns billed input tokens.
 */
export function billedInputTokens(usage: TokenUsageProjection): number {
  return usage.uncachedInputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
}

type Translate = ChatViewSlotProps['t']

/** Projection hooks, locale and the dock position used by embedded footers. */
export type StatPillProps = InjectFace<PerformanceUsageInjected> & OwnerOf<'conversation.composer.dock'> & {
  useProjection: UseProjection
  /** The owning dock's locale seat. */
  t: Translate
}

/**
 * Whether this pill renders inside the side panel's footer. A side conversation
 * starts empty, so its readouts must exist before the first answer does;
 * elsewhere an empty session shows no pill at all.
 * @param props - the pill's owner share.
 * @returns Whether the zeros state applies.
 */
export function showsEmptyState(props: Pick<StatPillProps, 'occurrence' | 'footer'>): boolean {
  return props.occurrence === 'embedded' && props.footer === true
}

/** Dock entry id carried as `data-composer-stat` on each pill. */
type StatId = 'activity' | 'usage'

interface PillContent {
  stat: StatId
  icon: ReactNode
  label: ReactNode
  /** The full reading as plain text: the accessible name and the tooltip shown while the label is cut off. */
  text: string
}

function exactCount(value: number, t: Translate): string {
  return t('message.turnUsage.count', { count: formatExactTokens(value, t) })
}

/** One or two reading segments, visually joined by a separator glyph. */
function reading(first: string, second: string | null): Pick<PillContent, 'label' | 'text'> {
  if (second === null) return { label: first, text: first }
  return {
    label: (
      <>
        {first}
        <span className={css.sep} aria-hidden>·</span>
        {second}
      </>
    ),
    text: `${first} · ${second}`,
  }
}

function decodeSpeed(stats: SessionStatsProjection, t: Translate): string {
  return t('message.tokensPerSecond', {
    tps: formatTokensPerSecond(stats.decodeTokens / (stats.decodeMs / 1_000)),
  })
}

/** The full reading above a pill, only while an ellipsis cuts its label; the delay matches the dock's context meter. */
const FULL_READING_TOOLTIP = { side: 'top', portal: true, delayMs: 200, onlyWhenClipped: true } as const

// Keep the outer anchor mounted when a reading gains or loses its dialog.
function StatPill({ stat, icon, label, text, title, titleValue, children }: PillContent & {
  title?: string
  titleValue?: string
  children?: ReactNode
}) {
  const mobileSheet = useMobileSheet()
  const { open, setOpen, rootRef, panelRef, anchorName } = useStatDialog(!mobileSheet)
  const desktopOpen = title !== undefined && !mobileSheet && open
  const desktopPresent = useOverlayPresence(desktopOpen, OVERLAY_EXIT_MS.dialog)
  useEffect(() => { if (title === undefined && open) setOpen(false) }, [title, open, setOpen])
  const dialogHeader = (
    <>
      <div className={dialogCss.title}>
        <span className={dialogCss.titleLabel}>
          {icon}
          {title}
        </span>
        {titleValue !== undefined && <span className={dialogCss.titleValue}>{titleValue}</span>}
      </div>
      <div className={dialogCss.titleRule} aria-hidden />
    </>
  )
  return (
    <span ref={rootRef} style={{ anchorName }} className={css.anchor} data-composer-stat={stat}>
      {title === undefined ? <Tooltip label={text} {...FULL_READING_TOOLTIP} openOnClick>
        <span className={css.pill}>
          {icon}
          <span className={css.label}>{label}</span>
        </span>
      </Tooltip> : <Tooltip label={text} {...FULL_READING_TOOLTIP} disabled={open || mobileSheet}>
        <button
          type="button"
          className={css.pill}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={text}
          onClick={() => { setOpen(!open) }}
        >
          {icon}
          <span className={css.label}>{label}</span>
        </button>
      </Tooltip>}
      {title !== undefined && (mobileSheet ? (
        <Modal open={open} onClose={() => { setOpen(false) }} headless mobileSheet title={title} className={dialogCss.sheet ?? ''}>
          <div className={dialogCss.sheetBody}>
            {dialogHeader}
            {children}
          </div>
        </Modal>
      ) : desktopPresent && createPortal(
        <div
          ref={panelRef}
          className={dialogCss.panel}
          role={desktopOpen ? 'dialog' : undefined}
          aria-label={title}
          aria-hidden={!desktopOpen || undefined}
          inert={!desktopOpen}
          data-exiting={!desktopOpen || undefined}
          style={{ positionAnchor: anchorName }}
        >
          {dialogHeader}
          {children}
        </div>,
        document.body,
      ))}
    </span>
  )
}

/**
 * Turn and step counts with whole-session speed, opening the time and speed
 * dialog; Compact keeps only the speed reading.
 */
export const ActivityPill = memo(function ActivityPill(props: StatPillProps) {
  const { useProjection, usePerformanceUsage, t } = props
  const mode = usePerformanceUsage(value => value)
  const stats = useProjection('sessionStats')
  const icon = <IconGaugeOutlineRegular />
  if (stats === undefined || stats.steps === 0) {
    if (!showsEmptyState(props)) return null
    return <StatPill stat="activity" icon={icon} {...reading(t('stats.counts', { turns: 0, steps: 0 }), null)} />
  }
  const speed = stats.decodeMs > 0 ? decodeSpeed(stats, t) : null
  if (mode === 'compact') return speed === null ? null : <StatPill stat="activity" icon={icon} {...reading(speed, null)} />
  const counts = t('stats.counts', { turns: stats.turns, steps: stats.steps })
  const content: PillContent = { stat: 'activity', icon, ...reading(counts, speed) }
  if (stats.llmMs <= 0 && stats.toolMs <= 0 && stats.ttftSteps <= 0 && speed === null) return <StatPill {...content} />
  return (
    // The counts head the dialog, so a cut-off reading stays complete once the dialog opens.
    <StatPill {...content} title={t('stats.dialog.title')} titleValue={counts}>
      <dl className={dialogCss.details} data-session-stats-details>
        {stats.llmMs > 0 && (
          <>
            <dt>{t('stats.dialog.llmTime')}</dt>
            <dd>{formatDuration(stats.llmMs, t)}</dd>
          </>
        )}
        {stats.toolMs > 0 && (
          <>
            <dt>{t('stats.dialog.toolTime')}</dt>
            <dd>{formatDuration(stats.toolMs, t)}</dd>
          </>
        )}
        {stats.ttftSteps > 0 && (
          <>
            <dt>{t('stats.dialog.ttft')}</dt>
            <dd>{formatDuration(stats.ttftMs / stats.ttftSteps, t)}</dd>
          </>
        )}
        {speed !== null && (
          <>
            <dt>{t('stats.dialog.speed')}</dt>
            <dd>{speed}</dd>
          </>
        )}
      </dl>
    </StatPill>
  )
})

/** Whole-log token total and cache hit; Compact keeps only the cache hit. */
export const UsagePill = memo(function UsagePill(props: StatPillProps) {
  const { useProjection, usePerformanceUsage, t } = props
  const mode = usePerformanceUsage(value => value)
  const usage = useProjection('tokenUsage')
  const empty = showsEmptyState(props)
  const billed = usage === undefined ? 0 : billedInputTokens(usage)
  const output = usage === undefined ? 0 : usage.outputTokens
  // Gated on actual token activity: a session whose steps all settled without
  // billing (e.g. every request failed) shows no usage pill — except in a side
  // panel footer, where the row must exist before the first billable request.
  if (billed === 0 && output === 0 && !empty) return null
  const cacheHit = usage === undefined ? null : cacheHitPercent(usage)
  const cacheHitText = cacheHit !== null ? t('stats.cacheHit', { percent: cacheHit }) : null
  const icon = <IconDatabaseOutlineRegular />
  if (mode === 'compact') {
    return cacheHitText === null ? null : <StatPill stat="usage" icon={icon} {...reading(cacheHitText, null)} />
  }
  // Same aggregate as the Turn pill's totalTokens: every prompt-side billing bucket plus output.
  const total = billed + output
  const totalText = t('message.turnUsage.count', { count: formatTokens(total, t) })
  if (usage === undefined || (billed === 0 && output === 0)) {
    // Nothing has been billed yet: the zeros reading is not worth a dialog.
    return <StatPill stat="usage" icon={icon} {...reading(totalText, cacheHitText)} />
  }
  return (
    <StatPill
      stat="usage"
      icon={icon}
      {...reading(totalText, cacheHitText)}
      title={t('stats.dialog.usageTitle')}
      titleValue={exactCount(total, t)}
    >
      {/* jscpd:ignore-start -- the session-total bucket rows deliberately mirror
          TurnUsagePanel's per-turn dl: same skin, different data contract (the
          buckets are always present here; per-turn fields are optional). A
          session that never wrote cache drops the row, as the per-turn panel
          drops its absent fields. */}
      <dl className={dialogCss.details} data-session-stats-usage>
        {cacheHit !== null && (
          <>
            <dt>{t('message.turnUsage.cacheHit')}</dt>
            <dd>{`${cacheHit}%`}</dd>
          </>
        )}
        <dt>{t('message.turnUsage.input')}</dt>
        <dd>{exactCount(usage.uncachedInputTokens, t)}</dd>
        <dt>{t('message.turnUsage.cacheRead')}</dt>
        <dd>{exactCount(usage.cacheReadTokens, t)}</dd>
        {usage.cacheWriteTokens !== 0 && (
          <>
            <dt>{t('message.turnUsage.cacheWrite')}</dt>
            <dd>{exactCount(usage.cacheWriteTokens, t)}</dd>
          </>
        )}
        <dt>{t('message.turnUsage.output')}</dt>
        <dd>{exactCount(usage.outputTokens, t)}</dd>
      </dl>
      {/* jscpd:ignore-end */}
    </StatPill>
  )
})
