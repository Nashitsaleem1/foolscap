import express, { type ErrorRequestHandler, type Request, type Response } from 'express'
import multer from 'multer'
import { z } from 'zod'
import { MAX_IMPORT_BYTES, MAX_TITLE_LENGTH, type User } from '../shared/types.ts'
import { EMPTY_DOCUMENT, parseContent } from './content.ts'
import type { Db } from './db.ts'
import { createDocumentStore } from './documents.ts'
import { HttpError } from './errors.ts'
import { importFile } from './import.ts'
import {
  createSessionToken,
  readCookie,
  readSessionToken,
  SESSION_COOKIE,
  SESSION_TTL_MS,
} from './session.ts'

const Title = z
  .string()
  .trim()
  .min(1, 'Enter a title.')
  .max(MAX_TITLE_LENGTH, `Titles can have up to ${MAX_TITLE_LENGTH} characters.`)
  .refine((value) => !value.includes('\0'), 'This title contains an invalid character.')
const SaveContent = z.object({ content: z.unknown(), baseVersion: z.number().int().positive() })
const Share = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.')),
  role: z.enum(['viewer', 'editor'], 'Choose viewer or editor.'),
})
const Login = z.object({ userId: z.string().min(1).max(100) })

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input)
  if (!result.success) {
    throw new HttpError(400, 'invalid_request', result.error.issues[0]?.message ?? 'Invalid request.')
  }
  return result.data
}

export interface AppOptions {
  db: Db
  sessionSecret: string
  secureCookies?: boolean
}

export function createApp({ db, sessionSecret, secureCookies = false }: AppOptions) {
  const app = express()
  app.disable('x-powered-by')

  const documents = createDocumentStore(db)
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMPORT_BYTES, files: 1 },
    defParamCharset: 'utf8',
  })
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: secureCookies } as const
  const currentUser = (res: Response) => res.locals.user as User
  const documentId = (req: Request) => String(req.params.id)

  const api = express.Router()
  api.use(express.json({ limit: '2mb' }))

  api.get('/health', async (_req, res) => {
    await db.query('SELECT 1')
    res.json({ ok: true })
  })

  // Demo sign-in: pick a seeded account, no password.
  api.get('/demo-users', async (_req, res) => {
    res.json(await db.query<User>('SELECT id, name, email FROM users ORDER BY name'))
  })
  api.post('/session', async (req, res) => {
    const { userId } = parse(Login, req.body)
    const [user] = await db.query<User>('SELECT id, name, email FROM users WHERE id = $1', [userId])
    if (!user) throw new HttpError(404, 'unknown_user', 'That account does not exist.')
    res.cookie(SESSION_COOKIE, createSessionToken(user.id, sessionSecret), {
      ...cookieOptions,
      maxAge: SESSION_TTL_MS,
    })
    res.json(user)
  })
  api.delete('/session', (_req, res) => {
    res.clearCookie(SESSION_COOKIE, cookieOptions)
    res.status(204).end()
  })

  // Everything below requires a signed-in user.
  api.use(async (req, res, next) => {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE)
    const userId = token && readSessionToken(token, sessionSecret)
    const [user] = userId
      ? await db.query<User>('SELECT id, name, email FROM users WHERE id = $1', [userId])
      : []
    if (!user) throw new HttpError(401, 'signed_out', 'Sign in to continue.')
    res.locals.user = user
    next()
  })

  api.get('/me', (_req, res) => void res.json(currentUser(res)))

  api.get('/documents', async (_req, res) => {
    res.json(await documents.list(currentUser(res).id))
  })
  api.post('/documents', async (_req, res) => {
    res
      .status(201)
      .json(await documents.create(currentUser(res).id, 'Untitled document', EMPTY_DOCUMENT))
  })
  api.post('/documents/import', upload.single('file'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'no_file', 'Choose a file to import.')
    const { title, content } = await importFile(req.file.originalname, req.file.buffer)
    res.status(201).json(await documents.create(currentUser(res).id, title, content))
  })
  api.get('/documents/:id', async (req, res) => {
    res.json(await documents.get(currentUser(res).id, documentId(req)))
  })
  api.delete('/documents/:id', async (req, res) => {
    await documents.remove(currentUser(res).id, documentId(req))
    res.status(204).end()
  })
  api.put('/documents/:id/title', async (req, res) => {
    const { title } = parse(z.object({ title: Title }), req.body)
    await documents.rename(currentUser(res).id, documentId(req), title)
    res.json({ title })
  })
  api.put('/documents/:id/content', async (req, res) => {
    const { content, baseVersion } = parse(SaveContent, req.body)
    res.json(
      await documents.saveContent(
        currentUser(res).id,
        documentId(req),
        parseContent(content),
        baseVersion,
      ),
    )
  })
  api.put('/documents/:id/shares', async (req, res) => {
    const { email, role } = parse(Share, req.body)
    res.json(await documents.share(currentUser(res).id, documentId(req), email, role))
  })
  api.delete('/documents/:id/shares/:userId', async (req, res) => {
    res.json(
      await documents.unshare(currentUser(res).id, documentId(req), String(req.params.userId)),
    )
  })

  api.use(() => {
    throw new HttpError(404, 'not_found', 'Unknown API route.')
  })

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    const known = toHttpError(error)
    if (!known) console.error(error)
    const { status, code, message } =
      known ?? new HttpError(500, 'server_error', 'Something went wrong on our side. Try again.')
    res.status(status).json({ error: { code, message } })
  }
  api.use(handleError)

  app.use('/api', api)
  return app
}

function toHttpError(error: unknown): HttpError | null {
  if (error instanceof HttpError) return error
  if (error instanceof multer.MulterError) {
    return error.code === 'LIMIT_FILE_SIZE'
      ? new HttpError(413, 'file_too_large', 'Files can be up to 2 MB.')
      : new HttpError(400, 'invalid_upload', 'Upload one file at a time.')
  }
  // Errors from express.json(), such as malformed or oversized bodies.
  const status = (error as { status?: unknown } | null)?.status
  if (status === 413) return new HttpError(413, 'too_large', 'This document is too large to save.')
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new HttpError(status, 'invalid_request', 'The request could not be read.')
  }
  return null
}
