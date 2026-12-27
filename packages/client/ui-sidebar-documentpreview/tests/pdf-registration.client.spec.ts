// @vitest-environment jsdom
/** PDF metadata, keyed slot, dictionary, and tab-view lifetime registration. */
import { createElement } from 'react'
import { Context } from '@deepseek-ai/cordis'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TabId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { DocumentPreviewRegistry } from '../src/client/registry.ts'
import { createPdfStore } from '../src/client/pdf/store.ts'
import type { PdfBodyInjected } from '../src/client/pdf/contract.ts'

vi.mock('../src/client/pdf/runtime.ts', () => ({ openPdf: vi.fn() }))
const renderedPdf = vi.hoisted(() => vi.fn(() => null))
vi.mock('../src/client/pdf/pdf.tsx', () => ({ PdfBody: renderedPdf }))
import { apply, PDF_BODY_ID } from '../src/client/pdf/index.ts'
import { LazyPdfBody } from '../src/client/pdf/LazyPdfBody.tsx'
import { PdfReaderSeat } from '../src/client/pdf/PdfReaderSeat.tsx'
import { PdfPageNoticeAction, PdfPageNoticeSeat } from '../src/client/pdf/PageNotice.tsx'
import { en, ja, zh, es, fr, de, ru, pt } from '../src/client/pdf/locales.ts'

afterEach(() => { cleanup(); renderedPdf.mockClear() })

describe('PDF registration', () => {
  it('shows localized loading feedback while the PDF chunk resolves', async () => {
    render(createElement(LazyPdfBody, { t: makeTranslate(en) } as never))
    expect(screen.getByRole('status', { name: en.loading })).toBeDefined()
    await waitFor(() => { expect(renderedPdf).toHaveBeenCalledOnce() })
  })

  it('registers a builtin complete-bytes body and removes all contributions and retained view state on dispose', async () => {
    const ctx = new Context()
    const previews = new DocumentPreviewRegistry()
    const dictionaries = new Map<string, unknown>()
    const entries: Array<{
      name: string
      scope: string
      locale: string
      store: ReturnType<typeof createPdfStore>
      inject: (actions: ReturnType<ReturnType<typeof createPdfStore>['create']>['actions']) => PdfBodyInjected
    }> = []
    const registerFactory = vi.fn((options: typeof entries[number], component: unknown) => {
      expect(component).toBe(options.name === 'sidebar.document.pdf.notice' ? PdfPageNoticeAction : LazyPdfBody)
      entries.push(options)
      return () => { entries.splice(entries.indexOf(options), 1) }
    })
    const register = vi.fn((_options: object, _component: unknown) => () => {})
    ctx.provide('documentPreviews', previews)
    ctx.provide('locale', {
      register: (name: string, value: unknown) => { dictionaries.set(name, value); return () => { dictionaries.delete(name) } },
      bind: () => makeTranslate(en),
    } as never)
    ctx.provide('slots', {
      inject: (_name: string, callback: () => () => void) => callback(), register, registerFactory,
    } as never)
    const fiber = ctx.plugin({ apply })
    try {
      await fiber.await()
      expect(previews.candidates('REPORT.PDF')).toMatchObject([
        { id: PDF_BODY_ID, extensions: ['pdf'], priority: 'builtin', loading: 'bytes-complete', wrap: false },
      ])
      expect(previews.candidates('report.pdf')[0]!.title()).toBe('PDF')
      expect(dictionaries.get('sidebarPdf')).toEqual({ zh, en, ja, es, fr, de, ru, pt })
      expect(entries[0]).toMatchObject({ name: 'sidebar.document.pdf.reader', scope: 'root', locale: 'sidebarPdf' })
      expect(register).toHaveBeenCalledWith({ name: 'sidebar.right.tab.document', key: PDF_BODY_ID }, PdfReaderSeat)
      expect(entries[1]).toMatchObject({ name: 'sidebar.document.pdf.notice', scope: 'root', locale: 'sidebarPdf' })
      expect(entries[1]?.store).toBe(entries[0]?.store)
      expect(register).toHaveBeenCalledWith({ name: 'sidebar.right.tab.document.action', key: PDF_BODY_ID }, PdfPageNoticeSeat)
      const instance = entries[0]!.store.create()
      const face = entries[0]!.inject(instance.actions)
      expect(Object.keys(face).sort()).toEqual(['retainTab', 'zoomSurfaceClass'])
      const controller = new AbortController()
      face.retainTab('one' as TabId, controller.signal)
      face.retainTab('one' as TabId, controller.signal)
      instance.actions.position('one' as TabId, { page: 2 })
      instance.actions.zoom('one' as TabId, { kind: 'fixed', scale: 1.5 })
      expect(instance.getSnapshot().byTab['one' as TabId]).toEqual({ position: { page: 2 }, zoom: { kind: 'fixed', scale: 1.5 } })
      const kept = new AbortController()
      face.retainTab('kept' as TabId, kept.signal)
      instance.actions.position('kept' as TabId, { page: 3 })
      controller.abort()
      expect(instance.getSnapshot().byTab).toEqual({ kept: { position: { page: 3 } } })
      kept.abort()
      instance.actions.position('ended' as TabId, { page: 3 })
      face.retainTab('ended' as TabId, controller.signal)
      expect(instance.getSnapshot().byTab).toEqual({})
      const other = new AbortController()
      face.retainTab('two' as TabId, other.signal)
      instance.actions.position('two' as TabId, { page: 2 })
      await fiber.dispose()
      expect(instance.getSnapshot().byTab).toEqual({})
      expect(previews.getSnapshot()).toEqual([])
      expect(entries).toEqual([])
      expect(dictionaries.size).toBe(0)
    } finally {
      await fiber.dispose()
    }
  })
})
