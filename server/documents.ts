import { randomUUID } from 'node:crypto'
import type { JSONContent } from '@tiptap/core'
import type {
  Collaborator,
  DocumentDetail,
  DocumentSummary,
  Role,
  ShareRole,
  User,
} from '../shared/types.ts'
import type { Db } from './db.ts'
import { HttpError } from './errors.ts'

interface DocumentRow {
  id: string
  title: string
  updated_at: Date
  owner_id: string
  owner_name: string
  owner_email: string
  role: Role
}

const toSummary = (row: DocumentRow): DocumentSummary => ({
  id: row.id,
  title: row.title,
  updatedAt: row.updated_at.toISOString(),
  owner: { id: row.owner_id, name: row.owner_name, email: row.owner_email },
  role: row.role,
})

/**
 * Every read goes through this query, so a document the user has no access to
 * is indistinguishable from one that does not exist. $1 is the user id.
 */
const accessible = (extraColumns = '') => `
  SELECT d.id, d.title, d.updated_at, ${extraColumns}
         o.id AS owner_id, o.name AS owner_name, o.email AS owner_email,
         CASE WHEN d.owner_id = $1 THEN 'owner' ELSE s.role END AS role
  FROM documents d
  JOIN users o ON o.id = d.owner_id
  LEFT JOIN shares s ON s.document_id = d.id AND s.user_id = $1
  WHERE (d.owner_id = $1 OR s.user_id IS NOT NULL)`

const notFound = () =>
  new HttpError(404, 'not_found', 'This document does not exist or is not shared with you.')

export function createDocumentStore(db: Db) {
  async function requireRole(userId: string, documentId: string, allowed: Role[]) {
    const [row] = await db.query<DocumentRow>(`${accessible()} AND d.id = $2`, [userId, documentId])
    if (!row) throw notFound()
    if (!allowed.includes(row.role)) {
      throw new HttpError(
        403,
        'forbidden',
        allowed.includes('editor')
          ? 'You have view-only access to this document.'
          : 'Only the owner can do this.',
      )
    }
  }

  const listCollaborators = (documentId: string) =>
    db.query<Collaborator>(
      `SELECT u.id, u.name, u.email, s.role
       FROM shares s JOIN users u ON u.id = s.user_id
       WHERE s.document_id = $1 ORDER BY u.name`,
      [documentId],
    )

  return {
    async list(userId: string): Promise<DocumentSummary[]> {
      const rows = await db.query<DocumentRow>(`${accessible()} ORDER BY d.updated_at DESC`, [
        userId,
      ])
      return rows.map(toSummary)
    },

    async get(userId: string, documentId: string): Promise<DocumentDetail> {
      const [row] = await db.query<DocumentRow & { content: JSONContent; version: number }>(
        `${accessible('d.content, d.version,')} AND d.id = $2`,
        [userId, documentId],
      )
      if (!row) throw notFound()
      return {
        ...toSummary(row),
        content: row.content,
        version: row.version,
        collaborators: await listCollaborators(documentId),
      }
    },

    async create(userId: string, title: string, content: JSONContent): Promise<{ id: string }> {
      const id = randomUUID()
      await db.query(
        'INSERT INTO documents (id, owner_id, title, content) VALUES ($1, $2, $3, $4)',
        [id, userId, title, JSON.stringify(content)],
      )
      return { id }
    },

    async rename(userId: string, documentId: string, title: string) {
      await requireRole(userId, documentId, ['owner', 'editor'])
      await db.query('UPDATE documents SET title = $2, updated_at = now() WHERE id = $1', [
        documentId,
        title,
      ])
    },

    /**
     * Saves only if nobody else has saved since `baseVersion`. The check is part
     * of the UPDATE itself, so two simultaneous saves cannot both succeed.
     */
    async saveContent(
      userId: string,
      documentId: string,
      content: JSONContent,
      baseVersion: number,
    ): Promise<{ version: number }> {
      await requireRole(userId, documentId, ['owner', 'editor'])
      const [saved] = await db.query<{ version: number }>(
        `UPDATE documents SET content = $2, version = version + 1, updated_at = now()
         WHERE id = $1 AND version = $3 RETURNING version`,
        [documentId, JSON.stringify(content), baseVersion],
      )
      if (!saved) {
        throw new HttpError(409, 'conflict', 'Someone else changed this document while you were editing.')
      }
      return saved
    },

    async remove(userId: string, documentId: string) {
      await requireRole(userId, documentId, ['owner'])
      await db.query('DELETE FROM documents WHERE id = $1', [documentId])
    },

    /** Grants access, or changes the role of someone who already has it. */
    async share(userId: string, documentId: string, email: string, role: ShareRole) {
      await requireRole(userId, documentId, ['owner'])
      const [target] = await db.query<User>('SELECT id, name, email FROM users WHERE email = $1', [
        email,
      ])
      if (!target) throw new HttpError(404, 'unknown_user', `No account uses ${email}.`)
      if (target.id === userId) {
        throw new HttpError(400, 'already_owner', 'You already own this document.')
      }
      await db.query(
        `INSERT INTO shares (document_id, user_id, role) VALUES ($1, $2, $3)
         ON CONFLICT (document_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
        [documentId, target.id, role],
      )
      return listCollaborators(documentId)
    },

    async unshare(userId: string, documentId: string, targetId: string) {
      await requireRole(userId, documentId, ['owner'])
      await db.query('DELETE FROM shares WHERE document_id = $1 AND user_id = $2', [
        documentId,
        targetId,
      ])
      return listCollaborators(documentId)
    },
  }
}
