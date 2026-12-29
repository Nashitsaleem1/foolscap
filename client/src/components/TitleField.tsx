import { useState } from 'react'
import { MAX_TITLE_LENGTH } from '../../../shared/types.ts'

/** Commits on Enter or blur. Escape or an empty title restores the current one. */
export function TitleField(props: {
  title: string
  readOnly: boolean
  onRename: (title: string) => void
}) {
  // Null while not being edited, so renames by other people show up.
  const [draft, setDraft] = useState<string | null>(null)

  function commit() {
    const next = draft?.trim()
    setDraft(null)
    if (next && next !== props.title) props.onRename(next)
  }

  return (
    <input
      className="title-field"
      aria-label="Document title"
      maxLength={MAX_TITLE_LENGTH}
      readOnly={props.readOnly}
      value={draft ?? props.title}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={(event) => !props.readOnly && event.target.select()}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') setDraft(null)
      }}
    />
  )
}
