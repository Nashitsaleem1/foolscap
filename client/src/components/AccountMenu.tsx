import { LogOut } from 'lucide-react'
import type { User } from '../../../shared/types.ts'
import { Avatar } from './Avatar.tsx'

export function AccountMenu({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  return (
    <div className="account">
      <Avatar user={user} />
      <span className="account-name">{user.name}</span>
      <button className="button quiet" onClick={onSignOut}>
        <LogOut size={16} aria-hidden="true" />
        <span className="wide-only">Switch account</span>
        <span className="narrow-only sr-only">Switch account</span>
      </button>
    </div>
  )
}
