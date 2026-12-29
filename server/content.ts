import { getSchema, type JSONContent } from '@tiptap/core'
import { Node as DocumentNode } from '@tiptap/pm/model'
import { editorExtensions } from '../shared/editor-schema.ts'
import { HttpError } from './errors.ts'

const schema = getSchema(editorExtensions)

export const EMPTY_DOCUMENT: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] }

/** Rejects anything the editor itself could not have produced. */
export function parseContent(input: unknown): JSONContent {
  try {
    const node = DocumentNode.fromJSON(schema, input as JSONContent)
    node.check()
    if (node.type !== schema.topNodeType) throw new Error('Root node must be a document')
    // Postgres cannot store NUL characters in JSONB.
    if (node.textContent.includes('\0')) throw new Error('NUL character in text')
    return node.toJSON()
  } catch {
    throw new HttpError(400, 'invalid_content', 'This document contains content we cannot save.')
  }
}
