import path from 'node:path'
import type { JSONContent } from '@tiptap/core'
import { generateJSON } from '@tiptap/html/server'
import mammoth from 'mammoth'
import { marked } from 'marked'
import { editorExtensions } from '../shared/editor-schema.ts'
import { IMPORT_EXTENSIONS, MAX_TITLE_LENGTH } from '../shared/types.ts'
import { EMPTY_DOCUMENT, parseContent } from './content.ts'
import { HttpError } from './errors.ts'

function decodeText(buffer: Buffer): string {
  try {
    const value = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
    if (value.includes('\0')) throw new Error('Binary data')
    return value
  } catch {
    throw new HttpError(422, 'unreadable_file', 'This file is not UTF-8 text.')
  }
}

function textToDocument(value: string): JSONContent {
  const lines = value.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  return {
    type: 'doc',
    content: lines.map((line) => ({
      type: 'paragraph',
      ...(line && { content: [{ type: 'text', text: line }] }),
    })),
  }
}

/** Parsing through the editor schema drops scripts, images and unknown markup. */
const htmlToDocument = (html: string) => generateJSON(html, editorExtensions) as JSONContent

async function docxToHtml(buffer: Buffer): Promise<string> {
  try {
    const { value } = await mammoth.convertToHtml(
      { buffer },
      {
        // Mammoth ignores underline unless it is mapped explicitly.
        styleMap: ['u => u'],
        // Images are not supported, so skip encoding them.
        convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
      },
    )
    return value
  } catch {
    throw new HttpError(422, 'unreadable_file', 'This .docx file is damaged or is not a Word file.')
  }
}

export async function importFile(filename: string, buffer: Buffer) {
  const extension = path.extname(filename).toLowerCase()
  if (buffer.length === 0) throw new HttpError(422, 'empty_file', 'This file is empty.')

  let content: JSONContent
  switch (extension) {
    case '.txt':
      content = textToDocument(decodeText(buffer))
      break
    case '.md':
      content = htmlToDocument(await marked.parse(decodeText(buffer)))
      break
    case '.docx':
      content = htmlToDocument(await docxToHtml(buffer))
      break
    default:
      throw new HttpError(
        415,
        'unsupported_file',
        `Unsupported file type. Choose a ${IMPORT_EXTENSIONS.join(', ')} file.`,
      )
  }

  const title = path.basename(filename, path.extname(filename)).trim().slice(0, MAX_TITLE_LENGTH)
  return {
    title: title || 'Imported document',
    content: parseContent(content.content?.length ? content : EMPTY_DOCUMENT),
  }
}
