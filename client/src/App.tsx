import { useEffect, useState } from 'react'
import { Link, Route, Routes, useParams } from 'react-router'
import type { User } from '../../shared/types.ts'
import { ApiError, api, errorMessage, SIGNED_OUT_EVENT } from './api.ts'
import { Notice } from './components/Notice.tsx'
import { DashboardPage } from './pages/DashboardPage.tsx'
import { DocumentPage } from './pages/DocumentPage.tsx'
import { SignInPage } from './pages/SignInPage.tsx'

export function App() {
  const [user, setUser] = useState<User | null>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    api.me().then(setUser, (cause) => {
      if (cause instanceof ApiError && cause.status === 401) setUser(null)
      else setError(errorMessage(cause))
    })
    const onSignedOut = () => setUser(null)
    window.addEventListener(SIGNED_OUT_EVENT, onSignedOut)
    return () => window.removeEventListener(SIGNED_OUT_EVENT, onSignedOut)
  }, [])

  if (error) {
    return (
      <Notice title="Foolscap could not load" detail={error}>
        <button className="button primary" onClick={() => window.location.reload()}>
          Try again
        </button>
      </Notice>
    )
  }
  if (user === undefined) return <p className="loading">Loading…</p>
  if (user === null) return <SignInPage onSignedIn={setUser} />

  const signOut = () => api.signOut().then(() => setUser(null))
  return (
    <Routes>
      <Route path="/" element={<DashboardPage user={user} onSignOut={signOut} />} />
      <Route path="/d/:id" element={<DocumentRoute user={user} onSignOut={signOut} />} />
      <Route
        path="*"
        element={
          <Notice title="Page not found" detail="Check the address, or go back to your documents.">
            <Link className="button primary" to="/">
              Go to documents
            </Link>
          </Notice>
        }
      />
    </Routes>
  )
}

/** Remounts the page for each document so no editor state carries over. */
function DocumentRoute(props: { user: User; onSignOut: () => Promise<void> }) {
  const { id = '' } = useParams()
  return <DocumentPage key={id} id={id} {...props} />
}
