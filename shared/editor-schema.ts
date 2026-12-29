import type { Extensions } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'

/**
 * The one definition of what a document may contain. The browser editor, the
 * server's validation and the file importer all use it, so they cannot drift.
 */
export const editorExtensions: Extensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false },
    // Would edit the document just by opening it, which would trigger a save.
    trailingNode: false,
  }),
]
