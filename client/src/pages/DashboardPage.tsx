import { FilePlus2, Trash2, Upload } from 'lucide-react'
import { type ChangeEvent, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  type DocumentSummary,
  IMPORT_EXTENSIONS,
  MAX_IMPORT_BYTES,
  type User,
} from '../../../shared/types.ts'
import { api, errorMessage } from '../api.ts'
import { AccountMenu } from '../components/AccountMenu.tsx'

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  )

export function DashboardPage({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [documents, setDocuments] = useState<DocumentSummary[]>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState<'creating' | 'importing'>()
  const fileInput = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  const refresh = useCallback(
    () => api.listDocuments().then(setDocuments, (cause) => setError(errorMessage(cause))),
    [],
  )
  useEffect(() => {
    document.title = 'Documents · Foolscap'
    void refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])

  async function open(kind: 'creating' | 'importing', create: () => Promise<{ id: string }>) {
    setBusy(kind)
    setError(undefined)
    try {
      navigate(`/d/${(await create()).id}`)
    } catch (cause) {
      setError(errorMessage(cause))
      setBusy(undefined)
    }
  }

  function onFileChosen(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Allows choosing the same file again after an error.
    event.target.value = ''
    if (!file) return
    if (file.size > MAX_IMPORT_BYTES) {
      setError(`${file.name} is larger than 2 MB.`)
      return
    }
    void open('importing', () => api.importDocument(file))
  }

  async function remove(target: DocumentSummary) {
    if (!window.confirm(`Delete “${target.title}” for everyone? This cannot be undone.`)) return
    setError(undefined)
    try {
      await api.deleteDocument(target.id)
    } catch (cause) {
      setError(errorMessage(cause))
    }
    await refresh()
  }

  const owned = documents?.filter((item) => item.role === 'owner') ?? []
  const shared = documents?.filter((item) => item.role !== 'owner') ?? []

  return (
    <>
      <header className="topbar">
        <p className="wordmark">
          <img src="/icon.svg" alt="" /> Foolscap
        </p>
        <AccountMenu user={user} onSignOut={onSignOut} />
      </header>
      <main className="dashboard">
        <div className="dashboard-head">
          <h1>Documents</h1>
          <div className="actions">
            <button
              className="button"
              disabled={!!busy}
              onClick={() => fileInput.current?.click()}
              aria-describedby="import-help"
            >
              <Upload size={16} aria-hidden="true" />
              {busy === 'importing' ? 'Importing…' : 'Import file'}
            </button>
            <button
              className="button primary"
              disabled={!!busy}
              onClick={() => open('creating', api.createDocument)}
            >
              <FilePlus2 size={16} aria-hidden="true" />
              New document
            </button>
            <input
              ref={fileInput}
              type="file"
              hidden
              accept={IMPORT_EXTENSIONS.join(',')}
              onChange={onFileChosen}
            />
          </div>
          <p id="import-help" className="hint">
            Import .txt, .md or .docx files up to 2 MB. Each becomes a new document; images are left
            out.
          </p>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {documents ? (
          <>
            <DocumentList
              title="Owned by me"
              empty="You have no documents yet. Create one or import a file."
              items={owned}
              onDelete={remove}
            />
            <DocumentList
              title="Shared with me"
              empty="Documents that other people share with you appear here."
              items={shared}
            />
          </>
        ) : (
          !error && <p className="loading">Loading…</p>
        )}
      </main>
    </>
  )
}

function DocumentList(props: {
  title: string
  empty: string
  items: DocumentSummary[]
  onDelete?: (item: DocumentSummary) => void
}) {
  return (
    <section className="document-list">
      <h2>{props.title}</h2>
      {props.items.length === 0 && <p className="empty">{props.empty}</p>}
      <ul>
        {props.items.map((item) => (
          <li key={item.id}>
            <Link to={`/d/${item.id}`}>
              <strong>{item.title}</strong>
              <small>
                {item.role !== 'owner' && <>{item.owner.name} · </>}
                Updated {formatDate(item.updatedAt)}
              </small>
            </Link>
            {item.role !== 'owner' && (
              <span className={`badge ${item.role}`}>
                {item.role === 'editor' ? 'Can edit' : 'View only'}
              </span>
            )}
            {props.onDelete && (
              <button
                className="icon-button"
                aria-label={`Delete ${item.title}`}
                title="Delete"
                onClick={() => props.onDelete?.(item)}
              >
                <Trash2 size={17} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
