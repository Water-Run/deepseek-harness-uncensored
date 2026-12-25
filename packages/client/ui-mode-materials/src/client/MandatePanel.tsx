/** Mode tool-mandate switches: one settings card per owning mode. @module */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { MandateField, MandateSnapshot } from './contract.ts'
import type { Translate } from './ui.tsx'
import css from './MandatePanel.module.css'

/** One switch row: the field it writes and its localized copy. */
interface MandateRow {
  readonly id: MandateField
  readonly label: string
  readonly hint: string
}

/**
 * List the mandates one mode owns.
 * @param modeId - mode the settings page is configuring.
 * @param t - localized-text function.
 * @returns the rows that mode renders; empty for every other mode.
 */
function rowsOf(modeId: string | undefined, t: Translate): readonly MandateRow[] {
  if (modeId === 'reverse') {
    return [
      { id: 'reaTools', label: t('mandate.reaTools'), hint: t('mandate.reaToolsHint') },
      { id: 'seepKnowledge', label: t('mandate.seepKnowledge'), hint: t('mandate.seepKnowledgeHint') },
    ]
  }
  if (modeId === 'security') {
    return [
      { id: 'payloadsKnowledge', label: t('mandate.payloadsKnowledge'), hint: t('mandate.payloadsKnowledgeHint') },
    ]
  }
  return []
}

/**
 * Render the mandate switches the configured mode owns.
 * @param props - Mode id, mirrored Host settings, the write path, and localized copy.
 * @returns The switches, or nothing while the namespace is unserved or the mode owns none.
 */
export function MandatePanel({ modeId, snapshot, setMandate, t }: {
  readonly modeId: string | undefined
  readonly snapshot: MandateSnapshot
  readonly setMandate: (field: MandateField, value: boolean) => Promise<boolean>
  readonly t: Translate
}): ReactNode {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const mounted = useRef(true)
  useEffect(() => () => { mounted.current = false }, [])
  const rows = rowsOf(modeId, t)
  const value = snapshot.value
  if (rows.length === 0 || snapshot.status !== 'ready' || value === undefined || !snapshot.writable) return null
  const toggle = async (field: MandateField, next: boolean): Promise<void> => {
    setBusy(true)
    setFailure('')
    try {
      const accepted = await setMandate(field, next)
      if (mounted.current && !accepted) setFailure(t('mandate.refused'))
    } catch (error: unknown) {
      if (mounted.current) setFailure(error instanceof Error ? error.message : String(error))
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  return <section className={css.panel} aria-label={t('mandate.title')}>
    <div className={css.heading}>
      <h3>{t('mandate.title')}</h3>
      <p>{t('mandate.intro')}</p>
    </div>
    <div className={css.rows}>
      {rows.map(row => <div className={css.row} key={row.id}>
        <div className={css.copy}>
          <span className={css.rowLabel}>{row.label}</span>
          <p className={css.rowHint} id={`mandate-${row.id}-hint`}>{row.hint}</p>
        </div>
        <Switch checked={value[row.id] === true} busy={busy} label={row.label}
          describedBy={`mandate-${row.id}-hint`}
          onChange={(next) => { void toggle(row.id, next) }} />
      </div>)}
    </div>
    {failure === '' ? null : <div className={css.error} role="alert">{t('mandate.failed', { reason: failure })}</div>}
  </section>
}
