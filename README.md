# Tejas

Make slides together and present them live to every phone in the room. By AkashaVyom Labs.

Everything runs in **one Cloudflare Worker**: the website, the API, the database, the pictures and live editing. There is no other server, no database to create and no secret to set.

## Run it on your computer

You need Node 20 or newer.

```powershell
npm.cmd install
npm.cmd run dev
```

Open http://localhost:5173. The local data is kept in `.wrangler/state`; delete that folder to start fresh.

| Command | What it does |
| --- | --- |
| `npm.cmd run dev` | Website and Worker with instant reload |
| `npm.cmd run build` | Checks the types and builds the website into `dist` |
| `npm.cmd test` | Runs the API tests against a real local Worker |
| `npm.cmd run deploy` | Builds and puts it on Cloudflare |

## Put it on Cloudflare

**From your computer:** `npx.cmd wrangler login`, then `npm.cmd run deploy`.

**From GitHub (deploys by itself after every push):** Workers & Pages, Create, import this repository, and set

- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`

The first deploy creates the storage (three Durable Object classes) because `wrangler.jsonc` asks for it. Keep the Worker name in the dashboard and `name` in `wrangler.jsonc` the same.

### Settings you can change

Variables in `wrangler.jsonc`, or in the dashboard under Settings, Variables and Secrets.

| Name | Meaning |
| --- | --- |
| `SIGNUPS` | `open`, or `closed` to stop new accounts |
| `AI_DAILY` | How often one person may ask AI per day |
| `AI_MODEL` | Another Workers AI model |
| `AI_URL`, `AI_KEY`, `AI_MODEL` | Use any OpenAI-style service instead of Workers AI. Set `AI_KEY` as a secret |

AI uses Workers AI, which has a free daily amount. On your own computer it is off; to try it there, put `AI_URL`, `AI_KEY` and `AI_MODEL` into a file named `.dev.vars`.

## How it is built

```
shared/   the deck model, the operations, the checks, themes, layouts, templates
worker/   index.ts (API), directory.ts (accounts, deck list, sharing), deck.ts (one room per deck), hasher.ts, ai.ts
src/      the website: editor/, render/ (draws slides), show/ (presenting), pages/, lib/
tests/    API tests
```

- Every change is a small operation. The browser applies it at once, the deck's room puts all operations in order and passes them on. Undo is the opposite operation, so it only takes back your own work.
- Changes that are not confirmed yet are kept in the browser and sent later, also after the tab was closed.
- `src/render/SlideView.tsx` draws a slide everywhere: editor, small pictures, presenting, PDF and PNG.

More: [docs/API.md](docs/API.md), [docs/SECURITY.md](docs/SECURITY.md).
