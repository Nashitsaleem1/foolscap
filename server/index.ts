import path from 'node:path'
import express from 'express'
import helmet from 'helmet'
import { createApp } from './app.ts'
import { openDb } from './db.ts'
import { seed } from './seed.ts'

const production = process.env.NODE_ENV === 'production'
const port = Number(process.env.PORT ?? 3000)
const sessionSecret = process.env.SESSION_SECRET ?? (production ? '' : 'local-development-only')
if (!sessionSecret) throw new Error('Set SESSION_SECRET when NODE_ENV is production.')

const db = await openDb({
  url: process.env.DATABASE_URL,
  dataDir: process.env.DATA_DIR ?? '.data/postgres',
})
await seed(db)

const server = express()
if (production) server.use(helmet())
server.use(createApp({ db, sessionSecret, secureCookies: production }))

if (production) {
  const clientDir = path.resolve(import.meta.dirname, 'client')
  server.use(express.static(clientDir))
  // Client-side routes such as /d/:id all load the app shell.
  server.use((_req, res) => res.sendFile(path.join(clientDir, 'index.html')))
} else {
  const { createServer } = await import('vite')
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' })
  server.use(vite.middlewares)
}

const listener = server.listen(port, () => {
  console.log(`Foolscap is running at http://localhost:${port}`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    listener.close(() => void db.close().finally(() => process.exit(0)))
    listener.closeIdleConnections()
    setTimeout(() => process.exit(0), 5000).unref()
  })
}
