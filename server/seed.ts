import type { JSONContent } from '@tiptap/core'
import type { User } from '../shared/types.ts'
import type { Db } from './db.ts'

export const DEMO_USERS: User[] = [
  { id: 'maya', name: 'Maya Rahman', email: 'maya@foolscap.test' },
  { id: 'omar', name: 'Omar Siddiqui', email: 'omar@foolscap.test' },
  { id: 'lena', name: 'Lena Fischer', email: 'lena@foolscap.test' },
]

const text = (value: string, ...marks: string[]): JSONContent => ({
  type: 'text',
  text: value,
  ...(marks.length && { marks: marks.map((type) => ({ type })) }),
})
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: 'paragraph', content })
const heading = (level: number, value: string): JSONContent => ({
  type: 'heading',
  attrs: { level },
  content: [text(value)],
})
const bullets = (...items: JSONContent[][]): JSONContent => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [paragraph(...item)] })),
})

const LAUNCH_PLAN: JSONContent = {
  type: 'doc',
  content: [
    heading(1, 'Spring launch plan'),
    paragraph(
      text('Maya owns this document. '),
      text('Omar can edit it', 'bold'),
      text(' and '),
      text('Lena can only view it', 'italic'),
      text('. Sign in as each of them to compare.'),
    ),
    heading(2, 'Before launch'),
    bullets(
      [text('Agree on the announcement date')],
      [text('Collect feedback from the pilot team')],
      [text('Write the help page')],
    ),
    heading(2, 'Open questions'),
    paragraph(text('Who approves the final copy?')),
  ],
}

/** Fills an empty database with the demo accounts and one shared document. */
export async function seed(db: Db) {
  if ((await db.query('SELECT 1 FROM users LIMIT 1')).length > 0) return
  for (const user of DEMO_USERS) {
    await db.query('INSERT INTO users (id, name, email) VALUES ($1, $2, $3)', [
      user.id,
      user.name,
      user.email,
    ])
  }
  await db.query(
    `INSERT INTO documents (id, owner_id, title, content) VALUES ('launch-plan', 'maya', $1, $2)`,
    ['Spring launch plan', JSON.stringify(LAUNCH_PLAN)],
  )
  await db.query(
    `INSERT INTO shares (document_id, user_id, role)
     VALUES ('launch-plan', 'omar', 'editor'), ('launch-plan', 'lena', 'viewer')`,
  )
}
