import type { User } from '../../../shared/types.ts'

const COLORS = ['#7d2650', '#1f5f78', '#8a5410', '#3f6a35', '#4b4a8f']

export function Avatar({ user }: { user: User }) {
  const initials = user.name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
  const hash = [...user.id].reduce((sum, char) => (sum * 33 + char.charCodeAt(0)) >>> 0, 7)
  const color = COLORS[hash % COLORS.length]
  return (
    <span className="avatar" style={{ background: color }} title={user.name} aria-hidden="true">
      {initials}
    </span>
  )
}
