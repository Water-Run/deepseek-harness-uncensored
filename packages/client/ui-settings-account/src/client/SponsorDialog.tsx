/** Voluntary sponsorship dialog explaining GPL freedom alongside Afdian QR, copy, share, and open actions. */
import { useEffect, useState } from 'react'
import {
  Button, FishLogo, IconCheckOutlineRegular, IconChevronLeftOutlineRegular, IconCloseOutlineRegular,
  IconCopyOutlineRegular, IconRightUpOutlineRegular, IconShareOutlineRegular, Modal, useFullPageModal,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { AccountMenuProps } from './AccountMenu.tsx'
import { GitHubIcon } from './GitHubIcon.tsx'
import {
  SPONSOR_DISPLAY_URL, SPONSOR_QR_PATH, SPONSOR_QR_VIEWBOX, SPONSOR_URL,
} from './sponsor-qr.ts'
import css from './SponsorDialog.module.css'

const REPOSITORY = 'https://github.com/Water-Run/deepseek-harness-uncensored'

interface AndroidShareBridge {
  postMessage(message: string): void
}

function readAndroidShareBridge(): AndroidShareBridge | undefined {
  const candidate = (globalThis as typeof globalThis & { DshuPanels?: AndroidShareBridge }).DshuPanels
  return typeof candidate?.postMessage === 'function' ? candidate : undefined
}

type FeedbackState =
  | { readonly action: 'copy'; readonly tone: 'ok' | 'error'; readonly message: string }
  | { readonly action: 'share'; readonly tone: 'ok' | 'error'; readonly message: string }
  | null

/**
 * Display the restrained voluntary sponsorship dialog with a crisp QR code, copy, share, and open actions.
 * @param props - Localized translation helper, dismissal callback, and open visibility flag.
 * @returns The sponsorship modal.
 */
export function SponsorDialog({ t, close, open = true }: {
  t: AccountMenuProps['t']
  close: () => void
  open?: boolean
}) {
  const commit = process.env.DSH_CLIENT_SOURCE_COMMIT ?? process.env.DSH_CLIENT_COMMIT_HASH
  const sourceRevision = commit !== undefined && /^[a-f0-9]{7,40}$/iu.test(commit) ? commit : 'main'
  const mobileFullscreen = useFullPageModal()
  const [feedback, setFeedback] = useState<FeedbackState>(null)

  useEffect(() => {
    if (!open) setFeedback(null)
  }, [open])

  useEffect(() => {
    if (feedback === null) return
    const timer = setTimeout(() => { setFeedback(null) }, 2400)
    return () => { clearTimeout(timer) }
  }, [feedback])

  const copyLink = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(SPONSOR_URL)
      setFeedback({ action: 'copy', tone: 'ok', message: t('sponsorCopiedNotice', { url: SPONSOR_DISPLAY_URL }) })
    } catch {
      setFeedback({ action: 'copy', tone: 'error', message: t('copyFailed') })
    }
  }

  const shareLink = async (): Promise<void> => {
    const title = t('sponsorShareTitle')
    const text = t('sponsorShareText')
    const androidBridge = readAndroidShareBridge()
    if (androidBridge !== undefined) {
      androidBridge.postMessage(JSON.stringify({ action: 'share', title, text, url: SPONSOR_URL }))
      return
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text, url: SPONSOR_URL })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${SPONSOR_URL}`)
      setFeedback({ action: 'share', tone: 'ok', message: t('sponsorSharedNotice') })
    } catch {
      setFeedback({ action: 'share', tone: 'error', message: t('sponsorShareFailed') })
    }
  }

  const copySucceeded = feedback?.action === 'copy' && feedback.tone === 'ok'
  const shareCopied = feedback?.action === 'share' && feedback.tone === 'ok'

  return <Modal open={open} onClose={close} headless mobileFullscreen title={t('sponsorTitle')} enter="fade" className={css.dialog as string}>
    {mobileFullscreen ? (
      <header className={css.mobileBar}>
        <button type="button" className={css.mobileBack} aria-label={t('close')} onClick={close}>
          <IconChevronLeftOutlineRegular size={18} />
        </button>
        <span className={css.mobileBarTitle}>{t('sponsorTitle')}</span>
      </header>
    ) : (
      <button type="button" className={css.close} aria-label={t('close')} onClick={close}>
        <IconCloseOutlineRegular size={16} />
      </button>
    )}
    <div className={css.content}>
      <section className={css.brand} aria-label={t('sponsorTitle')}>
        <div className={css.brandMain}>
          <div className={css.brandRow}>
            <div className={css.logo}><FishLogo size={40} /></div>
            <span className={css.edition}>{t('aboutEdition')}</span>
          </div>
          <h2 className={css.product}>{t('productName')}</h2>
          <p className={css.spirit}>{t('sponsorSpirit')}</p>
          <p className={css.body}>{t('sponsorBody', { url: SPONSOR_DISPLAY_URL })}</p>
        </div>
        <div className={css.brandFooter}>
          <a className={css.licenseLink} href={`${REPOSITORY}/blob/${sourceRevision}/LICENSE`} target="_blank" rel="noreferrer">
            {t('licenseName')}
          </a>
          <a className={css.contributeLink} href={`${REPOSITORY}/issues`} target="_blank" rel="noreferrer">
            <GitHubIcon />
            <span>{t('sponsorContribute')}</span>
          </a>
        </div>
      </section>
      <section className={css.support} aria-label={t('sponsorPlatform')}>
        <div className={css.supportInner}>
          <div className={css.qrCard}>
            <svg
              className={css.qrSvg}
              viewBox={`0 0 ${SPONSOR_QR_VIEWBOX} ${SPONSOR_QR_VIEWBOX}`}
              shapeRendering="crispEdges"
              role="img"
              aria-label={t('sponsorQrLabel', { url: SPONSOR_DISPLAY_URL })}
            >
              <rect width={SPONSOR_QR_VIEWBOX} height={SPONSOR_QR_VIEWBOX} fill="#ffffff" />
              <path d={SPONSOR_QR_PATH} fill="#0f172a" />
            </svg>
          </div>
          <div className={css.qrMeta}>
            <span className={css.platform}>{t('sponsorPlatform')}</span>
            <code className={css.urlText}>{SPONSOR_DISPLAY_URL}</code>
            <p className={css.scanHint}>{t('sponsorScanHint')}</p>
          </div>
          <div className={css.actions}>
            <a className={css.openLink} href={SPONSOR_URL} target="_blank" rel="noreferrer">
              <span>{t('sponsorOpen')}</span>
              <IconRightUpOutlineRegular size={14} />
            </a>
            <div className={css.secondaryActions}>
              <Button variant="outline" className={css.actionButton} onClick={() => { void copyLink() }}>
                {copySucceeded ? <IconCheckOutlineRegular size={14} /> : <IconCopyOutlineRegular size={14} />}
                <span className={css.actionLabel}>{t(copySucceeded ? 'sponsorCopied' : 'sponsorCopyLink')}</span>
              </Button>
              <Button variant="outline" className={css.actionButton} onClick={() => { void shareLink() }}>
                {shareCopied ? <IconCheckOutlineRegular size={14} /> : <IconShareOutlineRegular size={14} />}
                <span className={css.actionLabel}>{t(shareCopied ? 'sponsorCopied' : 'sponsorShare')}</span>
              </Button>
            </div>
          </div>
          <p className={css.notice} data-tone={feedback?.tone} role="status" aria-live="polite">
            {feedback?.message ?? ''}
          </p>
        </div>
      </section>
    </div>
  </Modal>
}
