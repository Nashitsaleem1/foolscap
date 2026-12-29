import { useEffect, useState } from 'react'
import type { User } from '../../../shared/types.ts'
import { api, errorMessage } from '../api.ts'
import { Avatar } from '../components/Avatar.tsx'

export function SignInPage({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const [users, setUsers] = useState<User[]>([])
  const [error, setError] = useState<string>()

  useEffect(() => {
    api.demoUsers().then(setUsers, (cause) => setError(errorMessage(cause)))
  }, [])

  return (
    <main className="sign-in">
      <p className="wordmark">
        <img src="/icon.svg" alt="" /> Foolscap
      </p>
      <h1>Choose a demo account</h1>
      <p>No password needed. Share a document from one account, then open it from another.</p>
      <ul className="persona-list">
        {users.map((user) => (
          <li key={user.id}>
            <button
              onClick={() =>
                api.signIn(user.id).then(onSignedIn, (cause) => setError(errorMessage(cause)))
              }
            >
              <Avatar user={user} />
              <span>
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="hint">
        To use two accounts at the same time, open the second one in a private window.
      </p>
    </main>
  )
}
