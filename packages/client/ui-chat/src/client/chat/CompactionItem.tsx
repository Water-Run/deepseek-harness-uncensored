/** Inline disclosure of the summary attached to a landed compaction. */
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  IconApiOutlineRegular,
  IconChevronDownOutlineRegular,
  IconChevronRightOutlineRegular,
  MarkdownText,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ChatViewSlotProps } from '../contract/slots.ts'
import { markdownLabels } from '../markdown-labels.ts'
import type { CompactionSummaryNode } from '../contract/snapshot.ts'
import type { LoadCompactionSummary } from './compaction-summary-reader.ts'
import css from './MessageItem.module.css'

/** Session-bound history access for compaction rows. */
export interface CompactionSummaryInjected {
  loadCompactionSummary?: LoadCompactionSummary | undefined
}

interface CompactionItemProps extends CompactionSummaryInjected {
  node: CompactionSummaryNode
  /** Optional command title for a manual compaction folded into this marker. */
  title?: string
  /** Command settlement text used when structured compaction counts are unavailable. */
  fallbackSummary?: string | null
  /** The owning view's locale seat. */
  t: ChatViewSlotProps['t']
}

/**
 * Renders the model-history compaction marker.
 * @param props - the marker node off the snapshot cache.
 * @returns the marker row, with the summary disclosure when one is available.
 */
export const CompactionItem = memo(function CompactionItem({
  node,
  title,
  fallbackSummary,
  loadCompactionSummary,
  t,
}: CompactionItemProps) {
  const seq = node.summaryEventSeq
  const identity = useMemo(() => ({ checkpoint: node.seq, seq, loadCompactionSummary }), [node.seq, seq, loadCompactionSummary])
  const [expansion, setExpansion] = useState<typeof identity>()
  const [read, setRead] = useState<{ identity: typeof identity; text: string | null }>()
  const pending = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => { pending.current?.abort() }, [identity])
  const labels = useMemo(() => markdownLabels(t), [t])
  const expandable = node.summary !== null || (seq !== null && loadCompactionSummary !== undefined)
  const open = expandable && expansion === identity
  const result = read?.identity === identity ? read : undefined
  const text = node.summary ?? result?.text ?? null
  const loading = open && text === null && result === undefined

  function toggle(): void {
    if (open) {
      pending.current?.abort()
      setExpansion(undefined)
      return
    }
    setExpansion(identity)
    if (text !== null || seq === null || loadCompactionSummary === undefined) return
    setRead(undefined)
    const controller = new AbortController()
    pending.current = controller
    void loadCompactionSummary(seq, controller.signal).then(
      (value) => { if (!controller.signal.aborted) setRead({ identity, text: value }) },
      () => { if (!controller.signal.aborted) setRead({ identity, text: null }) },
    )
  }
  const summary = node.shadowedItemCount !== null && node.shadowedTokenCount !== null
    ? t('message.compaction.completed', {
      items: node.shadowedItemCount,
      tokens: node.shadowedTokenCount,
    })
    : fallbackSummary
      ?? (expandable ? t('message.compaction.expand') : t('message.compaction.unavailable'))
  return (
    <div className={css.compactionRow}>
      <button
        type="button"
        className={css.compactionButton}
        disabled={!expandable}
        aria-expanded={expandable ? open : undefined}
        aria-busy={loading || undefined}
        onClick={toggle}
      >
        <span className={css.compactionLeading} aria-hidden>
          <span className={css.compactionContextIcon} data-compaction-icon="context">
            <IconApiOutlineRegular />
          </span>
          <span
            className={css.compactionDisclosureIcon}
            data-compaction-disclosure={open ? 'expanded' : 'collapsed'}
          >
            {open ? <IconChevronDownOutlineRegular /> : <IconChevronRightOutlineRegular />}
          </span>
        </span>
        <span className={css.compactionTitle}>{title ?? t('message.compaction')}</span>
        <span className={css.compactionSep} aria-hidden />
        <span className={css.compactionSummary}>{summary}</span>
      </button>
      {open && (
        <div className={css.compactionBody}>
          {text !== null
            ? <MarkdownText text={text} labels={labels} />
            : <span role="status">{loading ? t('chat.loadingHistory') : t('message.compaction.unavailable')}</span>}
        </div>
      )}
    </div>
  )
})
