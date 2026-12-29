import { X } from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import type { Collaborator, DocumentDetail, ShareRole, User } from '../../../shared/types.ts'
import { api, errorMessage } from '../api.ts'
import { Avatar } from './Avatar.tsx'

interface Props {
  document: DocumentDetail
  onChange: (collaborators: Collaborator[]) => void
  onClose: () => void
}

export function ShareDialog({ document, onChange, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const emailInput = useRef<HTMLInputElement>(null)
  const [people, setPeople] = useState<User[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<ShareRole>('editor')
  const [error, setError] = useState<string>()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    dialog.current?.showModal()
    // showModal() would otherwise focus the Close button.
    emailInput.current?.focus()
    // Suggestions only; sharing works without them.
    api.demoUsers().then(setPeople, () => {})
  }, [])

  const hasAccess = new Set([document.owner.id, ...document.collaborators.map(({ id }) => id)])
  const suggestions = people.filter(({ id }) => !hasAccess.has(id))

  async function apply(change: Promise<Collaborator[]>) {
    setError(undefined)
    try {
      onChange(await change)
      return true
    } catch (cause) {
      setError(errorMessage(cause))
      return false
    }
  }

  async function invite(event: FormEvent) {
    event.preventDefault()
    if (await apply(api.share(document.id, email, role))) setEmail('')
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
    } catch {
      setError('Could not copy the link. Copy it from the address bar instead.')
    }
  }

  return (
    <dialog ref={dialog} className="share-dialog" aria-labelledby="share-title" onClose={onClose}>
      <header>
        <h2 id="share-title">Share “{document.title}”</h2>
        <button className="icon-button" aria-label="Close" onClick={() => dialog.current?.close()}>
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <form onSubmit={invite}>
        <label className="grow">
          Email address
          <input
            ref={emailInput}
            type="email"
            required
            list="people"
            autoComplete="off"
            placeholder={suggestions[0]?.email}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <datalist id="people">
          {suggestions.map((person) => (
            <option key={person.id} value={person.email}>
              {person.name}
            </option>
          ))}
        </datalist>
        <label>
          Access
          <RoleSelect value={role} onChange={setRole} />
        </label>
        <button className="button primary">Share</button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <h3>People with access</h3>
      <ul className="people">
        <li>
          <Avatar user={document.owner} />
          <PersonName user={document.owner} />
          <span className="badge">Owner</span>
        </li>
        {document.collaborators.map((person) => (
          <li key={person.id}>
            <Avatar user={person} />
            <PersonName user={person} />
            <RoleSelect
              label={`Access for ${person.name}`}
              value={person.role}
              onChange={(next) => void apply(api.share(document.id, person.email, next))}
            />
            <button
              className="icon-button"
              aria-label={`Remove ${person.name}`}
              title="Remove access"
              onClick={() => void apply(api.unshare(document.id, person.id))}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <footer>
        <p className="hint">The link only opens for people listed here.</p>
        <button className="button" onClick={copyLink}>
          {copied ? 'Link copied' : 'Copy link'}
        </button>
      </footer>
    </dialog>
  )
}

const PersonName = ({ user }: { user: User }) => (
  <span className="person">
    <strong>{user.name}</strong>
    <small>{user.email}</small>
  </span>
)

function RoleSelect(props: {
  label?: string
  value: ShareRole
  onChange: (role: ShareRole) => void
}) {
  return (
    <select
      aria-label={props.label}
      value={props.value}
      onChange={(event) => props.onChange(event.target.value as ShareRole)}
    >
      <option value="editor">Can edit</option>
      <option value="viewer">Can view</option>
    </select>
  )
}
