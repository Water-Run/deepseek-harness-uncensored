/** Toolbar warning and non-modal details for PDF pages that could not be displayed. */
import type { ReactNode } from 'react'
import type { FactoryComponentPropsOf, PropsRenderFactories } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { PdfReaderInputProps } from './contract.ts'
import { WarningNotice } from '../WarningNotice.tsx'

/** PDF toolbar inputs share the body's tab-local view store. */
export type PdfPageNoticeActionProps = Pick<
  FactoryComponentPropsOf<'sidebar.document.pdf.notice'>, 'tabId' | 'useStore' | 'useDocumentPortal' | 't'
>

/**
 * Bind the current tab to the warning in the same store as its PDF reader.
 * @param props - document tab reader and factory rendering capability.
 * @returns the toolbar notice for this tab.
 */
export function PdfPageNoticeSeat({
  useTabInfo, renderFactorySlot,
}: Pick<PdfReaderInputProps, 'useTabInfo'> & PropsRenderFactories): ReactNode {
  return renderFactorySlot('sidebar.document.pdf.notice', { tabId: useTabInfo().tab.id })
}

/**
 * Show a warning while any page of the current PDF preview could not be rendered.
 * @param props - tab id, PDF store, document portal, and localized copy.
 * @returns a warning button and its anchored page list, or nothing when every page rendered.
 */
export function PdfPageNoticeAction({ tabId, useStore, useDocumentPortal, t }: PdfPageNoticeActionProps): ReactNode {
  const failedPages = useStore(state => state.byTab[tabId]?.failedPages)
  const Portal = useDocumentPortal()
  if (failedPages === undefined || failedPages.length === 0) return null
  return <WarningNotice
    items={failedPages.map(page => t('pageImage', { page }))}
    triggerLabel={t('viewFailedPages', { count: failedPages.length })}
    title={t('failedPagesTitle')}
    description={t('failedPagesDescription')}
    countLabel={t('failedPagesCount', { count: failedPages.length })}
    closeLabel={t('closeDetails')}
    marker="pdf-page"
    Portal={Portal}
  />
}
