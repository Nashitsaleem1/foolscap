# Architecture note

## Shape

One Node process serves a React app and a JSON API, backed by Postgres.

- `client/`: React, with TipTap for editing
- `server/`: Express API. `documents.ts` holds all document queries and access rules.
- `shared/`: the document schema and types used by both sides

One deployable unit keeps setup to a single command and avoids cross-origin configuration.

## What was prioritized

**1. Not losing text.** Autosave is the riskiest part of an editor. Each document has a version number, and a save succeeds only if the version has not moved since the client loaded it. The check sits inside the `UPDATE`, so two simultaneous saves cannot both win. The client never overlaps its own saves, retries after connection failures, and on a conflict offers to keep the text as a copy.

**2. Access rules in one place.** Every read uses the same SQL query, which returns a document only with the caller's role. Someone without access gets the same 404 as for a document that does not exist. Editors and viewers get a 403 for actions above their role. The interface hides those actions too, but the server enforces them.

**3. One definition of a document.** Content is stored as TipTap JSON, not HTML. The editor, the server's validation and the importer share one schema. Formatting survives saving exactly, and scripts or unknown markup in an import or API call cannot be stored.

## Main decisions

| Decision | Reason | Cost |
| --- | --- | --- |
| Refuse conflicting saves rather than merge | Reliable and testable in the time available | No simultaneous typing |
| Poll every five seconds rather than use WebSockets | Shows others' edits with little code | Short delay, extra requests |
| Embedded Postgres (PGlite) locally, Postgres when deployed | No database setup, and the same SQL in both | Two small connection adapters |
| Demo accounts without passwords | Reviewers can test sharing right away | Not real authentication |
| Import creates a new document | Clear result, never overwrites a draft | No insert into an existing document |

## Left out on purpose

Live cursors, comments, version history, export, images, tables, folders and search. Each adds breadth without improving the core flow of writing, importing and sharing.

The one stretch item is viewer and editor roles, because it deepens sharing.

## Next 2 to 4 hours

1. Version history. Saves already have version numbers, and history makes shared editing safer.
2. Real sign-in with email links, and invitations for people without an account.
3. Simultaneous editing with Yjs, which has a TipTap integration, replacing the conflict step.
