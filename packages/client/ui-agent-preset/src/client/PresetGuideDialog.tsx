/** Read-only help stays local to Settings and never changes the selected preset. */
import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, IconChevronLeftOutlineRegular, IconCloseOutlineRegular, IconListPenOutlineRegular, MarkdownText, Modal, SegmentedTabs, Tag, useFullPageModal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { AgentPresetSettingsKey } from './locales.ts'
import { PresetIcon } from './PresetIcon.tsx'
import { SecurityLibrary } from './SecurityLibrary.tsx'
import { modeTone } from './mode-tone.ts'
import modeCard from './ModeCard.module.css'
import css from './PresetGuideDialog.module.css'

export type PresetGuidePage = 'explanation' | 'usage'

/** Locale references for one known, shipped preset. */
interface PresetGuide {
  id: string
  name: AgentPresetSettingsKey
  intro: AgentPresetSettingsKey
  explanation: AgentPresetSettingsKey
  usage: AgentPresetSettingsKey
}

const guides = new Map<string, Omit<PresetGuide, 'id'>>([
  ['standard', { name: 'presetStandardName', intro: 'guideStandardIntro', explanation: 'guideStandardExplanation', usage: 'guideStandardUsage' }],
  ['security', { name: 'presetSecurityName', intro: 'guideSecurityIntro', explanation: 'guideSecurityExplanation', usage: 'guideSecurityUsage' }],
  ['reverse', { name: 'presetReverseName', intro: 'guideReverseIntro', explanation: 'guideReverseExplanation', usage: 'guideReverseUsage' }],
  ['writing', { name: 'presetWritingName', intro: 'guideWritingIntro', explanation: 'guideWritingExplanation', usage: 'guideWritingUsage' }],
  ['ptc', { name: 'presetPtcName', intro: 'guidePtcIntro', explanation: 'guidePtcExplanation', usage: 'guidePtcUsage' }],
  ['minimal', { name: 'presetMinimalName', intro: 'guideMinimalIntro', explanation: 'guideMinimalExplanation', usage: 'guideMinimalUsage' }],
  ['cordis', { name: 'presetCordisName', intro: 'guideCordisIntro', explanation: 'guideCordisExplanation', usage: 'guideCordisUsage' }],
])

/**
 * Look up help only for known, shipped presets.
 * @param id - preset identifier from the roster.
 * @param trust - roster source; custom presets own their capability claims.
 * @returns the shipped guide, or undefined for unknown and custom presets.
 */
export function presetGuide(id: string, trust: string): PresetGuide | undefined {
  const guide = trust === 'system' ? guides.get(id) : undefined
  return guide === undefined ? undefined : { ...guide, id }
}

/** Keep keyboard focus inside a preset reader while Tab moves through its controls.
 * @param event Keyboard event from the active reader.
 */
export function trapPresetReaderTab(event: KeyboardEvent<HTMLDivElement>): void {
  if (event.key !== 'Tab') return
  const targets = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
    'button:not([disabled]):not([tabindex="-1"]), [tabindex="0"], summary, input:not([disabled])',
  )).filter(element => !element.closest('[hidden]'))
  const first = targets[0]
  const last = targets[targets.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first?.focus()
  }
}

/** Curated usage dictionaries contain only level-three example sections. */
function GuideUsage({ text, t }: {
  text: string
  t: TranslateNS<'settings.agentPreset'>
}): ReactNode {
  const labels = {
    code: { copyLabel: t('guideCopy'), copiedLabel: t('guideCopied'), toolbarLabels: { codeLabel: t('codeBlock.title'), wrapLabel: t('codeBlock.wrap'), unwrapLabel: t('codeBlock.unwrap') } },
    footnotes: t('guideFootnotes'),
  }
  return text.split(/(?=^### )/m).map((section) => {
    const headingEnd = section.indexOf('\n')
    const title = section.slice(4, headingEnd)
    return (
      <section key={title} className={css.guideExample}>
        <div className={css.guideExampleHeader}>
          <h3>{title}</h3>
          <Tag tone="neutral" className={css.guideExampleTag}>
            <IconListPenOutlineRegular size={12} />
            {t('guideExampleTask')}
          </Tag>
        </div>
        <MarkdownText text={section.slice(headingEnd + 1)} labels={labels} />
      </section>
    )
  })
}

/**
 * Open read-only help without changing the selected preset.
 * @param props - localized guide, initial page, and close callback.
 * @returns the modal reader with independent scroll positions for each page.
 */
export function PresetGuideDialog({ open = true, guide, initialPage, t, onClose }: {
  open?: boolean
  guide: PresetGuide
  initialPage: PresetGuidePage
  t: TranslateNS<'settings.agentPreset'>
  onClose: () => void
}): ReactNode {
  const [page, setPage] = useState<PresetGuidePage | 'library' | 'review'>(initialPage)
  const mobileFullscreen = useFullPageModal()
  const guideId = useId()
  const tab = (value: typeof page, label: string) => ({
    value, label, id: `${guideId}-${value}-tab`, panelId: `${guideId}-${value}-panel`,
  })
  const pages = [
    tab('explanation', t('modeExplanation')), tab('usage', t('howToUse')),
    ...guide.id === 'security' ? [tab('library', t('guideLibrary')), tab('review', t('guideReview'))] : [],
  ] as const
  const content = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open) return
    content.current?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]')?.focus()
  }, [open])

  // This reader sits above Settings. Keep keyboard navigation in the reader,
  // and let Escape dismiss only this layer before returning to its trigger.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
    } else trapPresetReaderTab(event)
  }

  return (
    <Modal open={open} headless mobileFullscreen onClose={onClose} title={t(guide.name)} className={`${css.guideDialog} ${modeCard[modeTone(guide.id)]}`}>
      <div ref={content} className={css.guideLayout} role="presentation" onKeyDownCapture={onKeyDown}>
        <div className={css.guideHeader}>
          <div className={css.guideTitleRow}>
            {mobileFullscreen && (
              <Button variant="ghost" className={css.guideBack} aria-label={t('close')} onClick={onClose}>
                <IconChevronLeftOutlineRegular size={18} />
              </Button>
            )}
            <span className={css.guideIcon} aria-hidden="true"><PresetIcon id={guide.id} size={20} /></span>
            <h2 className={css.guideTitle}>{t(guide.name)}</h2>
            {!mobileFullscreen && (
              <Button variant="ghost" className={css.guideClose} aria-label={t('close')} onClick={onClose}>
                <IconCloseOutlineRegular size={18} />
              </Button>
            )}
          </div>
          <p className={css.guideIntro}>{t(guide.intro)}</p>
        </div>
        <SegmentedTabs<typeof page>
          size="sm"
          className={guide.id === 'security' ? css.securityTabs : css.guideTabs}
          label={t('guideSections')}
          value={page}
          onChange={setPage}
          items={pages}
        />
        {pages.map(({ value: section }) => (
          <div
            key={section}
            id={`${guideId}-${section}-panel`}
            role="tabpanel"
            aria-labelledby={`${guideId}-${section}-tab`}
            className={css.guidePanel}
            data-guide-page={section}
            hidden={page !== section}
            tabIndex={0}
          >
            {section === 'usage'
              ? <GuideUsage text={t(guide.usage)} t={t} />
              : section === 'library' ? <SecurityLibrary t={t} /> : (
                <MarkdownText
                  text={t(section === 'review' ? 'guideSecurityChecks' : guide.explanation)}
                  labels={{
                    code: { copyLabel: t('guideCopy'), copiedLabel: t('guideCopied'), toolbarLabels: { codeLabel: t('codeBlock.title'), wrapLabel: t('codeBlock.wrap'), unwrapLabel: t('codeBlock.unwrap') } },
                    footnotes: t('guideFootnotes'),
                  }}
                />
              )}
          </div>
        ))}
      </div>
    </Modal>
  )
}
