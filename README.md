# Foolscap

A small collaborative document editor: write formatted documents, import files, and share them with view or edit access.

## Run it locally

You need Node.js 22 or newer. No database or environment variables are required.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Data is kept in `.data/postgres`; delete that folder to start over.

| Command | Purpose |
| --- | --- |
| `npm run dev` | App and API on port 3000. Client changes reload; restart after server changes. |
| `npm test` | API and autosave tests |
| `npm run typecheck` | TypeScript check |
| `npm run build` and `npm start` | Production build. Requires `NODE_ENV=production` and `SESSION_SECRET`. |

## Demo accounts

Choose an account on the first screen. There are no passwords.

| Account | Access to "Spring launch plan" |
| --- | --- |
| Maya Rahman, `maya@foolscap.test` | Owner |
| Omar Siddiqui, `omar@foolscap.test` | Can edit |
| Lena Fischer, `lena@foolscap.test` | Can view |

**Try sharing:** sign in as Maya, create a document, choose **Share**, and enter `omar@foolscap.test`. Then use **Switch account** and open it as Omar under "Shared with me". To use both accounts at once, open the second in a private window, because one browser profile holds one session.

## What it does

- Create, rename, edit, reopen and delete documents.
- Bold, italic, underline, strikethrough, three heading levels, bulleted and numbered lists, quotes, undo and redo. Markdown shortcuts such as `# ` and `- ` also work.
- Autosave, with a visible status and automatic retry when the connection drops.
- Import **.txt, .md and .docx** files up to 2 MB. Each file becomes a new document. Images are left out, and tables lose their grid. Try `samples/meeting-notes.md`.
- Share by email with "Can edit" or "Can view", change the role, or remove access.
- Other people's saved edits appear within about five seconds. If two people edit at once, the second save is refused and that person can keep their text as a copy.

## Known limits

- Two people cannot type in the same document at the same moment and have their edits merged.
- Sign-in is a demo: anyone with the URL can use any demo account. Do not store private text in the deployed app.
- A very large compressed .docx could use a lot of server memory while it is unpacked.

## Deploy

`render.yaml` describes a free Render web service with a free Postgres database.

1. Push this folder to a Git repository.
2. In Render, choose **New > Blueprint** and select the repository.
3. Approve the two resources. Render sets `DATABASE_URL` and `SESSION_SECRET`.

The free service sleeps when idle, so the first visit can take about a minute. Render deletes free databases after a limited period; use a paid plan or another Postgres `DATABASE_URL` to keep data longer.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. Without it, embedded Postgres is used. |
| `DATA_DIR` | Folder for embedded Postgres. Default: `.data/postgres` |
| `SESSION_SECRET` | Signs session cookies. Required in production. |
| `PORT` | Default: 3000 |
