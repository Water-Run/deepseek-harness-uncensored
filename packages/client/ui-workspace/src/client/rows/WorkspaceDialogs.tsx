/** Workspace archive and removal dialogs, keyed by their captured request. */
import { useEffect, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { WorkspaceId, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { WorkspaceActionRequest, WorkspaceBrowserProps } from '../contract/slots.ts'
import css from '../WorkspaceDialogs.module.css'

type Props = Pick<WorkspaceBrowserProps, 'deleteWorkspace' | 'settleWorkspaceAction' | 't'> & {
  open?: boolean
  request: WorkspaceActionRequest
  workspaces: readonly WorkspaceView[]
}

/** @param props - captured request, current Workspace list, and existing mutations. @returns the active dialog. */
export function WorkspaceDialogs({ open = true, request, workspaces, deleteWorkspace, settleWorkspaceAction, t }: Props) {
  const [deleting, setDeleting] = useState(false)
  const [deleteCommittedId, setDeleteCommittedId] = useState<WorkspaceId | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  useEffect(() => {
    if (deleteCommittedId === null
      || workspaces.some(workspace => workspace.workspaceId === deleteCommittedId)) return
    setDeleting(false)
    setDeleteCommittedId(null)
    settleWorkspaceAction()
  }, [deleteCommittedId, workspaces, settleWorkspaceAction])
  const closeDelete = () => {
    if (deleting) return
    settleWorkspaceAction()
    setDeleteError(null)
  }
  const confirmDelete = () => {
    setDeleting(true)
    setDeleteCommittedId(null)
    setDeleteError(null)
    deleteWorkspace(request.workspaceId).then(() => {
      // Keep the confirmation pending until this component has rendered the
      // committed list projection without the deleted id. Closing earlier
      // exposes one stale React frame to the next Create Workspace gesture.
      setDeleteCommittedId(request.workspaceId)
    }).catch((reason: unknown) => {
      setDeleting(false)
      setDeleteError(reason instanceof Error ? reason.message : String(reason))
    })
  }

  if (request.action === 'archive') {
    const confirm = () => {
      settleWorkspaceAction()
      request.confirm()
    }
    return (
      <Modal open={open} mobileSheet onClose={settleWorkspaceAction} closeLabel={t('close')} title={t('menu.archiveAllSessions')}
        description={t('archive.confirmAll', { name: request.displayTitle, count: request.count })}
        footer={(
          <>
            <Button variant="outline" onClick={settleWorkspaceAction}>{t('cancel')}</Button>
            <Button variant="primary" onClick={confirm}>{t('menu.archiveAllSessions')}</Button>
          </>
        )} />
    )
  }

  return (
    <Modal
      open={open}
      mobileSheet
      tone="warning"
      onClose={closeDelete}
      closeLabel={t('close')}
      title={t('delete.workspace')}
      description={t('delete.desc', { name: request.displayTitle })}
      footer={(
        <>
          <Button variant="outline" disabled={deleting} onClick={closeDelete}>{t('cancel')}</Button>
          <Button
            variant="outline"
            className={css.deleteAction}
            disabled={deleting}
            onClick={confirmDelete}
          >
            {t('delete.workspace')}
          </Button>
        </>
      )}
    >
      {deleting && <div className={css.deleteStatus} role="status">{t('delete.pending')}</div>}
      {deleteError !== null && <div className={css.renameError} role="alert">{deleteError}</div>}
    </Modal>
  )
}
