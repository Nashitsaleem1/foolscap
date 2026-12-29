import type { JSONContent } from '@tiptap/core'
import JSZip from 'jszip'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../server/app.ts'
import { openDb, type Db } from '../server/db.ts'
import { DEMO_USERS, seed } from '../server/seed.ts'
import { createSessionToken, readSessionToken } from '../server/session.ts'
import type { DocumentDetail, DocumentSummary } from '../shared/types.ts'

let db: Db
let app: ReturnType<typeof createApp>
type Agent = ReturnType<typeof request.agent>
let maya: Agent
let omar: Agent
let lena: Agent

async function signIn(userId: string) {
  const agent = request.agent(app)
  await agent.post('/api/session').send({ userId }).expect(200)
  return agent
}

beforeAll(async () => {
  db = await openDb()
  await seed(db)
  app = createApp({ db, sessionSecret: 'test' })
  ;[maya, omar, lena] = await Promise.all([signIn('maya'), signIn('omar'), signIn('lena')])
})
afterAll(() => db.close())

const formatted: JSONContent = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Agenda' }] },
    {
      type: 'paragraph',
      content: [
        { type: 'text', marks: [{ type: 'bold' }], text: 'bold' },
        { type: 'text', marks: [{ type: 'italic' }], text: 'italic' },
        { type: 'text', marks: [{ type: 'underline' }], text: 'underline' },
      ],
    },
    {
      type: 'orderedList',
      attrs: { start: 1, type: null },
      content: [
        {
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'first' }] }],
        },
      ],
    },
  ],
}

async function createDocument(agent: Agent): Promise<string> {
  return (await agent.post('/api/documents').expect(201)).body.id
}
const read = async (agent: Agent, id: string): Promise<DocumentDetail> =>
  (await agent.get(`/api/documents/${id}`).expect(200)).body
const list = async (agent: Agent): Promise<DocumentSummary[]> =>
  (await agent.get('/api/documents').expect(200)).body
const save = (agent: Agent, id: string, content: unknown, baseVersion: number) =>
  agent.put(`/api/documents/${id}/content`).send({ content, baseVersion })
const share = (agent: Agent, id: string, email: string, role: string) =>
  agent.put(`/api/documents/${id}/shares`).send({ email, role })

describe('sessions', () => {
  it('requires sign-in and rejects forged or expired tokens', async () => {
    await request(app).get('/api/documents').expect(401)
    const token = createSessionToken('omar', 'test')
    await request(app)
      .get('/api/documents')
      .set('Cookie', `foolscap_session=${token.replace('omar', 'maya')}`)
      .expect(401)
    expect(readSessionToken(token, 'test')).toBe('omar')
    expect(readSessionToken(createSessionToken('omar', 'test', 0), 'test')).toBeNull()
  })
})

describe('documents', () => {
  it('keeps the title and all formatting when saved and reopened', async () => {
    const id = await createDocument(maya)
    await maya.put(`/api/documents/${id}/title`).send({ title: '  Weekly sync ' }).expect(200)
    const saved = await save(maya, id, formatted, 1).expect(200)
    expect(saved.body.version).toBe(2)

    const reopened = await read(maya, id)
    expect(reopened.title).toBe('Weekly sync')
    expect(reopened.content).toEqual(formatted)
  })

  it('rejects empty titles and content the editor could not produce', async () => {
    const id = await createDocument(maya)
    await maya.put(`/api/documents/${id}/title`).send({ title: '   ' }).expect(400)
    for (const content of [
      undefined,
      'text',
      { type: 'paragraph' },
      { type: 'doc', content: [{ type: 'script' }] },
      { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a\0' }] }] },
    ]) {
      await save(maya, id, content, 1).expect(400)
    }
    expect((await read(maya, id)).version).toBe(1)
  })

  it('refuses a save based on an outdated version instead of overwriting', async () => {
    const id = await createDocument(maya)
    await share(maya, id, 'omar@foolscap.test', 'editor').expect(200)
    const results = await Promise.all([save(maya, id, formatted, 1), save(omar, id, formatted, 1)])
    expect(results.map((result) => result.status).sort()).toEqual([200, 409])
    expect((await read(maya, id)).version).toBe(2)
  })
})

describe('sharing', () => {
  it('hides a document from everyone but its owner until it is shared', async () => {
    const id = await createDocument(maya)
    await omar.get(`/api/documents/${id}`).expect(404)
    await save(omar, id, formatted, 1).expect(404)
    await omar.delete(`/api/documents/${id}`).expect(404)
    await share(omar, id, 'omar@foolscap.test', 'editor').expect(404)
    expect((await list(omar)).some((document) => document.id === id)).toBe(false)
  })

  it('enforces what owners, editors and viewers may do', async () => {
    const id = await createDocument(maya)
    await share(maya, id, 'OMAR@foolscap.test', 'editor').expect(200)
    await share(maya, id, 'lena@foolscap.test', 'viewer').expect(200)

    const roleIn = async (agent: Agent) =>
      (await list(agent)).find((document) => document.id === id)?.role
    expect(await Promise.all([maya, omar, lena].map(roleIn))).toEqual(['owner', 'editor', 'viewer'])

    await save(omar, id, formatted, 1).expect(200)
    expect((await read(lena, id)).content).toEqual(formatted)
    await save(lena, id, formatted, 2).expect(403)
    await lena.put(`/api/documents/${id}/title`).send({ title: 'Mine' }).expect(403)

    for (const agent of [omar, lena]) {
      await agent.delete(`/api/documents/${id}`).expect(403)
      await share(agent, id, 'lena@foolscap.test', 'editor').expect(403)
      await agent.delete(`/api/documents/${id}/shares/lena`).expect(403)
    }
  })

  it('changes a role in place and removes access immediately', async () => {
    const id = await createDocument(maya)
    await share(maya, id, 'omar@foolscap.test', 'editor').expect(200)
    const changed = await share(maya, id, 'omar@foolscap.test', 'viewer').expect(200)
    expect(changed.body).toEqual([{ ...DEMO_USERS[1], role: 'viewer' }])
    await save(omar, id, formatted, 1).expect(403)

    await maya.delete(`/api/documents/${id}/shares/omar`).expect(200)
    await omar.get(`/api/documents/${id}`).expect(404)
  })

  it('explains invalid invitations', async () => {
    const id = await createDocument(maya)
    await share(maya, id, 'nobody@foolscap.test', 'editor').expect(404)
    await share(maya, id, 'maya@foolscap.test', 'editor').expect(400)
    await share(maya, id, 'not-an-email', 'editor').expect(400)
    await share(maya, id, 'omar@foolscap.test', 'owner').expect(400)
  })

  it('lets the owner delete a shared document for everyone', async () => {
    const id = await createDocument(maya)
    await share(maya, id, 'omar@foolscap.test', 'editor').expect(200)
    await maya.delete(`/api/documents/${id}`).expect(204)
    await omar.get(`/api/documents/${id}`).expect(404)
  })
})

describe('import', () => {
  const upload = (name: string, body: Buffer | string) =>
    omar.post('/api/documents/import').attach('file', Buffer.from(body), name)
  const importAndRead = async (name: string, body: Buffer | string) =>
    read(omar, (await upload(name, body).expect(201)).body.id)

  it('turns Markdown into formatted content and drops unsafe markup', async () => {
    const document = await importAndRead(
      'Résumé notes.md',
      '# Plan\n\nSome **bold** text [x](javascript:alert(1))\n\n- one\n- two\n\n<script>alert(1)</script>',
    )
    expect(document.title).toBe('Résumé notes')
    expect(document.role).toBe('owner')
    expect(document.content.content?.map((node) => node.type)).toEqual(
      expect.arrayContaining(['heading', 'paragraph', 'bulletList']),
    )
    const json = JSON.stringify(document.content)
    expect(json).toContain('"bold"')
    expect(json).not.toContain('javascript:')
    expect(json).not.toContain('alert')
  })

  it('keeps the lines of a text file', async () => {
    const document = await importAndRead('notes.txt', 'one\r\n\r\n<b>two</b>\n')
    expect(document.content.content).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'one' }] },
      { type: 'paragraph' },
      { type: 'paragraph', content: [{ type: 'text', text: '<b>two</b>' }] },
    ])
  })

  it('keeps bold and underline from a Word file', async () => {
    const run = (properties: string, value: string) =>
      `<w:r><w:rPr>${properties}</w:rPr><w:t>${value}</w:t></w:r>`
    const zip = new JSZip()
    zip.file(
      '[Content_Types].xml',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    )
    zip.file(
      '_rels/.rels',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    )
    zip.file(
      'word/document.xml',
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p>${run('<w:b/>', 'strong')}${run('<w:u w:val="single"/>', 'lined')}</w:p></w:body></w:document>`,
    )
    const document = await importAndRead('Brief.docx', await zip.generateAsync({ type: 'nodebuffer' }))
    expect(document.content.content?.[0]?.content).toEqual([
      { type: 'text', marks: [{ type: 'bold' }], text: 'strong' },
      { type: 'text', marks: [{ type: 'underline' }], text: 'lined' },
    ])
  })

  it('rejects files it cannot import', async () => {
    await upload('photo.png', 'x').expect(415)
    await upload('empty.txt', '').expect(422)
    await upload('fake.docx', 'not a zip').expect(422)
    await upload('binary.txt', Buffer.from([0xff, 0xfe, 0x00])).expect(422)
    await upload('large.txt', 'x'.repeat(2 * 1024 * 1024 + 1)).expect(413)
    await omar.post('/api/documents/import').expect(400)
  })
})
