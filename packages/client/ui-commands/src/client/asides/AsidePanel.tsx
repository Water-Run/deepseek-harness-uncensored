/** Native inline and sidebar hosts for the shared Conversation factory. */
import { useEffect, useState } from 'react'
import type { PropsRuntime, PropsRenderFactories, PropsRenderSlots, PropsLocale, InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, IconCloseOutlineRegular, IconNewChatOutlineRegular, IconLoadingOutlineRegular, Modal, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ConversationViewsProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { InlineAsideController } from './controller.ts'
import { AsideIcon } from './AsideIcon.tsx'
import { canClearSide, newestSide, sideMetadata, sideRunning, type AsideReads } from './read-status.ts'
import { asideAddress, asideParent } from './address.ts'
import css from './AsidePanel.module.css'

/** Session-scoped callbacks and observable inline window state. */
export interface InlineAsideInjected {
  hooks: { inlineAside: InlineAsideController['state'] }
  close(): void
}

type InlineProps = PropsRuntime<'conversation.input.dock'> & PropsLocale<'command'>
  & PropsRenderSlots<'conversation.input.aside'> & InjectFace<InlineAsideInjected>

/** Render one independent quick-question window above the parent's composer. */
export function InlineAsidePanel({ sessionId, useInlineAside, SessionProvider, renderSlot, close, t }: InlineProps) {
  const state = useInlineAside(value => value.get(sessionId))
  if (state === undefined) return null
  return <section className={css.inline} aria-label={t('aside.btw')} data-aside="btw">
    <header className={css.header}>
      <IconNewChatOutlineRegular />
      <span>{t('aside.btw')}</span>
      <Tooltip label={t('aside.close')} side="top" portal>
        <button type="button" onClick={close} aria-label={t('aside.close')} className={css.close}><IconCloseOutlineRegular /></button>
      </Tooltip>
    </header>
    {state.status === 'ready' && state.submitFailed && <p role="alert" className={css.notice}>{t('aside.submitFailed')}</p>}
    <div className={css.content}>
      {state.status === 'ready'
        ? <SessionProvider session={state.reference}>{renderSlot('conversation.input.aside', {})}</SessionProvider>
        : state.status === 'failed'
          ? <div className={css.state} role="alert">{t('aside.inlineFailed')}</div>
          : <div className={css.state} role="status" aria-label={t('aside.loading')}><IconLoadingOutlineRegular size={20} className={css.spinner} /></div>}
    </div>
  </section>
}

function ChatView({ renderSlot, fromSeq }: ConversationViewsProps) {
  return <>{renderSlot('conversation.session', { view: 'chat', fromSeq })}</>
}

function QuickAnswerView({ renderSlot }: ConversationViewsProps) {
  return renderSlot('conversation.session', { view: 'chat', compact: true })
}

/** Render a compact child Conversation without the new-task hero or workspace picker. */
export function AsideConversation({ renderFactorySlot, t, kind, fromSeq }: PropsRuntime<'conversation.input.aside'> & PropsRenderFactories & PropsLocale<'command'> & { kind: 'side' | 'btw'; fromSeq?: number }) {
  return renderFactorySlot('conversation.content', {
    variant: 'embedded', phase: 'active', hero: false, composer: kind === 'side', placeholder: t('aside.placeholder'), fromSeq,
    footer: kind === 'side',
  }, { slots: { views: kind === 'btw' ? QuickAnswerView : ChatView } })
}

/**
 * Bind a sidebar resource to the child session; resource failures stay visible in the panel.
 * Clearing a working side conversation asks first, because it has to interrupt that turn.
 */
export function SidebarAsidePanel({
  sessionId, useSessions, useSessionStatus, useTabInfo, useResource, SessionProvider, renderSlot, t, markRead, clear, interrupt,
}: PropsRuntime<'sidebar.right.pane.tab'> & PropsRenderSlots<'sidebar.aside.conversation'> & PropsLocale<'command'>
  & {
    markRead: (child: SessionId, seq: number) => void
    clear: (child: SessionId) => void
    /** Stop the side conversation's turn and resolve once it settled; a failure message keeps the history. */
    interrupt: (child: SessionId) => Promise<string | null>
  }) {
  const { tab } = useTabInfo()
  const resource = useResource<'aside'>(asideParent(tab.contentId) === undefined ? asideAddress(sessionId) : tab.contentId)
  const child = resource.value?.reference.sessionId
  const seq = useSessions(list => sideMetadata(list, child)?.result?.seq)
  const asked = useSessions(list => sideMetadata(list, child)?.asked === true)
  const statusRunning = useSessionStatus(statuses => child === undefined ? undefined : statuses.get(child)?.running)
  const listedRunning = useSessions(list => child === undefined ? undefined : list.byId[child]?.running)
  const clearable = canClearSide(child, asked)
  const [confirmation, setConfirmation] = useState<{ readonly child: SessionId; readonly stopping: boolean } | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!tab.visible || resource.status !== 'live' || child === undefined || seq === undefined) return
    const acknowledge = () => { if (document.visibilityState === 'visible') markRead(child, seq) }
    acknowledge()
    document.addEventListener('visibilitychange', acknowledge)
    return () => { document.removeEventListener('visibilitychange', acknowledge) }
  }, [child, seq, tab.visible, resource.status, markRead])
  const requestClear = (): void => {
    if (child === undefined || !clearable) return
    if (!sideRunning(statusRunning, listedRunning)) { clear(child); return }
    setFailed(false)
    setConfirmation({ child, stopping: false })
  }
  const cancelClear = (): void => {
    if (confirmation?.stopping === true) return
    setConfirmation(null)
    setFailed(false)
  }
  const confirmClear = (): void => {
    if (confirmation === null || confirmation.stopping) return
    const target = confirmation.child
    setConfirmation({ child: target, stopping: true })
    void interrupt(target).then((failure) => {
      if (failure !== null) {
        setFailed(true)
        setConfirmation({ child: target, stopping: false })
        return
      }
      setConfirmation(null)
      setFailed(false)
      clear(target)
    })
  }
  return <section className={css.sidebar} aria-label={t('aside.side')} data-aside="side">
    <div className={css.context}>
      <span>{t('aside.inherited')}</span>
      <button type="button" className={css.clearHistory} disabled={!clearable}
        onClick={requestClear}>{t('aside.clearHistory')}</button>
    </div>
    {resource.status === 'failed' && resource.value !== undefined && <p role="alert" className={css.notice}>{t('aside.failed')}</p>}
    {resource.value === undefined
      ? resource.status === 'failed'
        ? <div className={css.state} role="alert">{t('aside.failed')}</div>
        : <div className={css.state} role="status" aria-label={t('aside.loading')}><IconLoadingOutlineRegular size={20} className={css.spinner} /></div>
      : <SessionProvider session={resource.value.reference}>{renderSlot('sidebar.aside.conversation', { fromSeq: resource.value.fromSeq })}</SessionProvider>}
    <Modal open={confirmation !== null} mobileSheet tone="warning" title={t('aside.clearRunningTitle')}
      closeLabel={t('aside.clearRunningCancel')} description={t('aside.clearRunningDescription')} onClose={cancelClear}
      footer={<>
        <Button variant="outline" disabled={confirmation?.stopping === true} data-modal-autofocus onClick={cancelClear}>{t('aside.clearRunningCancel')}</Button>
        <Button variant="primary" disabled={confirmation?.stopping === true} onClick={confirmClear}>{t('aside.clearRunningConfirm')}</Button>
      </>}>
      {confirmation?.stopping === true && <p role="status" className={css.confirmNote}>{t('aside.clearRunningPending')}</p>}
      {failed && <p role="alert" className={css.confirmError}>{t('aside.interruptFailed')}</p>}
    </Modal>
  </section>
}

/**
 * Render the side-question title in the current locale.
 * @param props - Locale supplied by the title slot.
 * @returns Fork glyph and localized label.
 */
export function AsideTitle({ t }: PropsRuntime<'sidebar.right.pane.tab.title'> & PropsLocale<'command'>) {
  return <><AsideIcon size={16} />{t('aside.side')}</>
}

/**
 * Render the side-question shortcut and the state of the Session's side conversation.
 * @param props - the current Session, read position, open action and localized titles.
 * @returns the launcher with a status light after its side conversation receives a prompt.
 */
export function AsideHeaderAction({ sessionId, useSessions, useSessionStatus, useAsideRead, open, t }:
  PropsRuntime<'conversation.session.header.utilities'> & PropsLocale<'command'>
  & InjectFace<{ hooks: { asideRead: ReturnType<AsideReads['for']> }; open: () => void }>) {
  const child = useSessions(list => newestSide(list, sessionId))
  const side = useSessions(list => sideMetadata(list, child))
  const running = useSessionStatus(statuses => child !== undefined && statuses.get(child)?.running)
  const listedRunning = useSessions(list => child !== undefined && list.byId[child]?.running)
  const read = useAsideRead(value => value)
  const state = !side?.asked ? undefined : sideRunning(running, listedRunning) ? 'running' : side.result?.interrupted ? 'interrupted'
    : side.result && !(read && read.child === child && read.seq >= side.result.seq) ? 'unread' : 'read'
  const label = state ? t(`aside.status.${state}`) : t('aside.side')
  return <Tooltip label={label} side="bottom" portal>
    <button type="button" className={css.launcher} onClick={open} aria-label={t('aside.side')} aria-description={state && label}>
      <AsideIcon size={16} />
      {state && <span aria-hidden="true" className={css.light} data-aside-status={state} />}
    </button>
  </Tooltip>
}
