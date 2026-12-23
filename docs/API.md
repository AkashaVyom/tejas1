# API

All addresses start with `/api`. Answers are JSON; errors look like `{ "error": "text for people" }`. Logging in sets the cookie `tejas_session`. Changes are only accepted from the site itself (the `Origin` header is checked).

| Method and path | What it does |
| --- | --- |
| `GET /health` | Is it up, is AI on, are sign-ups open |
| `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/recover` | Accounts |
| `GET /me`, `PATCH /me`, `POST /me/password`, `/me/recovery`, `/me/delete` | Your account |
| `GET /decks`, `POST /decks` | List, create |
| `GET`, `PUT`, `PATCH`, `DELETE /decks/:id` | Read, replace everything, rename / star / folder / bin, delete for good |
| `POST /decks/:id/copy` | Copy with its pictures |
| `POST /decks/:id/files` | Upload a picture (the body is the file) |
| `GET /files/:deck/:file` | A picture |
| `GET`, `POST`, `PUT`, `PATCH /decks/:id/share` | People, invite, link, change a role |
| `GET`, `POST /decks/:id/versions`, `GET`, `POST /decks/:id/versions/:v` | List, save, look, go back |
| `GET /open/:token` | Open a share link |
| `POST /ai` | `task`: `deck`, `text`, `notes`, `poll` |
| `GET /decks/:id/ws?cid=…&k=…` | Live editing (WebSocket) |
| `GET /live/:code`, `/live/:code/ws?cid=…` | Audience of a live presentation |

## Live editing

The room greets with `hi` (deck, role, people, comments, live). The browser sends `{ t: "ops", n, ops }` with a rising `n`; the room answers `ok` or `no`. After a reconnect the room says which `n` it has seen, so nothing is applied twice. The operations are in `shared/ops.ts`, the checks in `shared/clean.ts`.
