import type { JSONContent } from '@tiptap/core'

export type ShareRole = 'viewer' | 'editor'
export type Role = 'owner' | ShareRole

export interface User {
  id: string
  name: string
  email: string
}

export interface DocumentSummary {
  id: string
  title: string
  updatedAt: string
  owner: User
  role: Role
}

export interface Collaborator extends User {
  role: ShareRole
}

export interface DocumentDetail extends DocumentSummary {
  content: JSONContent
  /** Increases by one on every content save; used to detect conflicting edits. */
  version: number
  collaborators: Collaborator[]
}

export const MAX_TITLE_LENGTH = 200
export const IMPORT_EXTENSIONS = ['.txt', '.md', '.docx'] as const
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024
