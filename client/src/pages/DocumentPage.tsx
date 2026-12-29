import type { JSONContent } from '@tiptap/core'
import { EditorContent, useEditor } from '@tiptap/react'
import { ArrowLeft, Users } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { editorExtensions } from '../../../shared/editor-schema.ts'
import type { DocumentDetail, User } from '../../../shared/types.ts'
import { ApiError, api, errorMessage } from '../api.ts'
import { Autosaver, type SaveStatus } from '../autosaver.ts'
import { AccountMenu } from '../components/AccountMenu.tsx'
import { Notice } from '../components/Notice.tsx'
import { ShareDialog } from '../components/ShareDialog.tsx'
import { TitleField } from '../components/TitleField.tsx'
import { Toolbar } from '../components/Toolbar.tsx'

const POLL_MS = 5000

const STATUS_LABEL: Record<SaveStatus, string> = {
  saved: 'Saved',
  unsaved: 'Unsaved changes',
  saving: 'Saving…',
  retrying: 'Not saved. Retrying…',
  conflict: 'Not saved',
  rejected: 'Not saved',
}

interface PageProps {
  id: string
  user: User
  onSignOut: () => Promise<void>
}

export function DocumentPage(props: PageProps) {
  const [initial, setInitial] = useState<DocumentDetail>()
  const [error, setError] = useState<unknown>()

  useEffect(() => {
    api.getDocument(props.id).then(setInitial, setError)
  }, [props.id])

  if (error) {
    const missing = error instanceof ApiError && error.status === 404
    return (
      <Notice
        title={missing ? 'You can’t open this document' : 'This document could not load'}
        detail={
          missing
            ? `It may have been deleted, or it isn’t shared with ${props.user.name}.`
            : errorMessage(error)
        }
      >
        <Link className="button primary" to="/">
          Go to documents
        </Link>
      </Notice>
    )
  }
  if (!initial) return <p className="loading">Loading…</p>
  return <DocumentEditor {...props} initial={initial} onLostAccess={setError} />
}

function classifySaveError(error: unknown) {
  if (!(error instanceof ApiError)) return 'retry'
  if (error.status === 409) return 'conflict'
  return error.status >= 400 && error.status < 500 ? 'rejected' : 'retry'
}

function DocumentEditor(
  props: PageProps & { initial: DocumentDetail; onLostAccess: (error: unknown) => void },
) {
  const { id, user, initial, onLostAccess } = props
  const [document, setDocument] = useState(initial)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [error, setError] = useState<string>()
  const [sharing, setSharing] = useState(false)
  const navigate = useNavigate()
  const canEdit = document.role !== 'viewer'

  const [saver] = useState(
    () =>
      new Autosaver<JSONContent>({
        version: initial.version,
        save: (content, baseVersion) => api.saveContent(id, content, baseVersion),
        classifyError: classifySaveError,
        onStatus: (next, cause) => {
          setStatus(next)
          setError(next === 'rejected' ? errorMessage(cause) : undefined)
        },
      }),
  )

  const editor = useEditor({
    extensions: editorExtensions,
    content: initial.content,
    editable: canEdit,
    autofocus: canEdit ? 'end' : false,
    editorProps: { attributes: { 'aria-label': 'Document text', class: 'sheet' } },
    onUpdate: ({ editor }) => saver.change(editor.getJSON()),
  })

  /** Shows the server's copy, keeping the cursor about where it was. */
  const showServerCopy = useCallback(
    (latest: DocumentDetail) => {
      setDocument(latest)
      saver.reset(latest.version)
      const { from } = editor.state.selection
      editor
        .chain()
        // Undo should only ever revert this user's own edits.
        .setMeta('addToHistory', false)
        .setContent(latest.content, { emitUpdate: false })
        .setTextSelection(Math.min(from, editor.state.doc.content.size))
        .run()
    },
    [editor, saver],
  )

  useEffect(() => {
    editor.setEditable(canEdit, false)
  }, [editor, canEdit])

  useEffect(() => {
    window.document.title = `${document.title} · Foolscap`
  }, [document.title])

  // Picks up other people's edits, renames and access changes.
  useEffect(() => {
    const poll = async () => {
      if (window.document.hidden) return
      try {
        const latest = await api.getDocument(id)
        // Never replace text that has not been saved, or go back in time.
        if (saver.isClean && latest.version > saver.version) showServerCopy(latest)
        else setDocument(latest)
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 404 && saver.isClean) onLostAccess(cause)
        // Other failures are temporary; the next poll tries again.
      }
    }
    const timer = setInterval(poll, POLL_MS)
    return () => clearInterval(timer)
  }, [id, saver, showServerCopy, onLostAccess])

  // Do not lose the last few keystrokes when leaving.
  useEffect(() => {
    const onHide = () => void (window.document.hidden && saver.flush())
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!saver.isClean) event.preventDefault()
    }
    window.document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onUnload)
      void saver.flush()
    }
  }, [saver])

  const renaming = useRef(0)
  async function rename(title: string) {
    const previous = document.title
    const attempt = ++renaming.current
    setDocument((current) => ({ ...current, title }))
    setError(undefined)
    try {
      await api.rename(id, title)
    } catch (cause) {
      if (attempt === renaming.current) {
        setDocument((current) => ({ ...current, title: previous }))
      }
      setError(errorMessage(cause))
    }
  }

  async function loadLatest() {
    try {
      showServerCopy(await api.getDocument(id))
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }

  async function saveAsCopy() {
    try {
      const copy = await api.createDocument()
      await api.saveContent(copy.id, editor.getJSON(), 1)
      await api.rename(copy.id, `${document.title.slice(0, 180)} (my copy)`)
      saver.reset(saver.version)
      navigate(`/d/${copy.id}`)
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }

  /** Tries to save first, and asks before dropping text that could not be saved. */
  async function leave(proceed: () => unknown) {
    await saver.flush()
    if (saver.isClean || window.confirm('Your latest changes are not saved. Leave anyway?')) {
      await proceed()
    }
  }

  return (
    <>
      <header className="topbar">
        <button
          className="icon-button"
          aria-label="Back to documents"
          title="Documents"
          onClick={() => leave(() => navigate('/'))}
        >
          <ArrowLeft size={19} aria-hidden="true" />
        </button>
        <div className="title-block">
          <TitleField title={document.title} readOnly={!canEdit} onRename={rename} />
          <p className="meta">
            {document.role !== 'owner' && <>Owned by {document.owner.name} · </>}
            <span role="status" className={canEdit ? `status ${status}` : undefined}>
              {canEdit ? STATUS_LABEL[status] : 'View only'}
            </span>
          </p>
        </div>
        {document.role === 'owner' && (
          <button className="button primary" onClick={() => setSharing(true)}>
            <Users size={16} aria-hidden="true" />
            Share
            {document.collaborators.length > 0 && (
              <span className="count" aria-label={`with ${document.collaborators.length}`}>
                {document.collaborators.length}
              </span>
            )}
          </button>
        )}
        <AccountMenu user={user} onSignOut={() => leave(props.onSignOut)} />
      </header>
      {canEdit && <Toolbar editor={editor} />}
      {(status === 'conflict' || status === 'rejected') && (
        <div className="banner" role="alert">
          <p>
            {status === 'conflict'
              ? 'Someone else saved this document while you were typing, so your latest changes are not saved.'
              : `Your latest changes are not saved. ${error ?? ''}`}
          </p>
          <button className="button" onClick={saveAsCopy}>
            Keep mine as a copy
          </button>
          <button className="button" onClick={loadLatest}>
            Discard mine and load latest
          </button>
        </div>
      )}
      {error && status !== 'rejected' && (
        <p className="error centered" role="alert">
          {error}
        </p>
      )}
      <main className="desk">
        <EditorContent editor={editor} />
      </main>
      {sharing && (
        <ShareDialog
          document={document}
          onChange={(collaborators) => setDocument((current) => ({ ...current, collaborators }))}
          onClose={() => setSharing(false)}
        />
      )}
    </>
  )
}
