# AI workflow note

## Tools

Claude Code (Claude Opus 5.6) in the Claude desktop app, including its built-in browser for testing. No AI features are part of the product.

## Where it sped up the work

Claude Code produced the plan, the application code, the tests and the first draft of these documents from the assignment brief. The largest savings were in the API and its tests, the file importers, and repeated checks in the browser.

## What was changed or rejected

- **File-watching dev command.** The first `npm run dev` used `tsx watch`. It hung on Windows when started by another program. Comparing several ways of starting the server isolated the cause, and the watcher was removed.
- **Share dialog focus.** The first version focused the Close button, so typing an email and pressing Enter closed the dialog. Browser testing found it; the API tests could not.
- **Leaving during a conflict.** The first version let the back link discard unsaved text without asking. It now asks.
- **TipTap's trailing paragraph.** This default can edit a document merely by opening it, which would trigger a save. It is turned off.
- **Wider scope.** Live collaboration, comments and export were left out in favor of reliable saving and access rules.

## How it was verified

- **Automated tests (17).** They cover formatting surviving a save, who can do what for each role, forged sessions, simultaneous saves, all three import types, rejected files, and autosave timing, retry and conflicts.
- **In the browser.** Formatting, rename, reload, sharing, a remote edit appearing, a forced conflict and recovery, import, the viewer's view, a blocked document, and a phone-sized screen.
- **Production build.** Run with production settings and the Postgres driver, against an embedded Postgres server.
- **Static checks.** TypeScript strict mode, and `npm audit` with no known vulnerabilities at install time.

Not tested: screen readers, Safari and Firefox, and load with many users.
