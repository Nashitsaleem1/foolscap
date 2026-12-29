import type { JSONContent } from '@tiptap/core'
import type {
  Collaborator,
  DocumentDetail,
  DocumentSummary,
  ShareRole,
  User,
} from '../../shared/types.ts'

export class ApiError extends Error {
  constructor(
    /** 0 when the server could not be reached. */
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export const SIGNED_OUT_EVENT = 'foolscap:signed-out'

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(body instanceof FormData
        ? { body }
        : body !== undefined && {
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
          }),
    })
  } catch {
    throw new ApiError(0, 'offline', 'Could not reach the server. Check your connection.')
  }
  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const { code = 'server_error', message = 'Something went wrong. Try again.' } = data?.error ?? {}
    if (code === 'signed_out') window.dispatchEvent(new Event(SIGNED_OUT_EVENT))
    throw new ApiError(response.status, code, message)
  }
  return data as T
}

export const errorMessage = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Something went wrong. Try again.'

export const api = {
  me: () => call<User>('GET', '/me'),
  demoUsers: () => call<User[]>('GET', '/demo-users'),
  signIn: (userId: string) => call<User>('POST', '/session', { userId }),
  signOut: () => call<void>('DELETE', '/session'),

  listDocuments: () => call<DocumentSummary[]>('GET', '/documents'),
  createDocument: () => call<{ id: string }>('POST', '/documents'),
  importDocument: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return call<{ id: string }>('POST', '/documents/import', form)
  },
  getDocument: (id: string) => call<DocumentDetail>('GET', `/documents/${id}`),
  deleteDocument: (id: string) => call<void>('DELETE', `/documents/${id}`),
  rename: (id: string, title: string) =>
    call<{ title: string }>('PUT', `/documents/${id}/title`, { title }),
  saveContent: (id: string, content: JSONContent, baseVersion: number) =>
    call<{ version: number }>('PUT', `/documents/${id}/content`, { content, baseVersion }),
  share: (id: string, email: string, role: ShareRole) =>
    call<Collaborator[]>('PUT', `/documents/${id}/shares`, { email, role }),
  unshare: (id: string, userId: string) =>
    call<Collaborator[]>('DELETE', `/documents/${id}/shares/${userId}`),
}
