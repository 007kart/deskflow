# DeskFlow

[![CI](https://github.com/007kart/deskflow/actions/workflows/ci.yml/badge.svg)](https://github.com/007kart/deskflow/actions/workflows/ci.yml)

An IT helpdesk and ticketing system. Employees raise tickets, support agents work them against an SLA clock, and admins see how the queue is doing. Agents also get an AI summary of each ticket and a list of similar tickets. Built with Next.js (App Router), TypeScript, PostgreSQL (pgvector), Drizzle ORM and the OpenAI API.

![Ticket queue](docs/screenshots/tickets.png)

| Dashboard | Ticket detail |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Ticket detail](docs/screenshots/ticket-detail.png) |

## Highlights

- **Role-based access** for customers, agents and admins, enforced in one service layer that the UI, Server Actions and REST API all share.
- **Correct under concurrency**: ticket updates run in a transaction with a row lock, and a rejected change rolls back its activity log too.
- **Tested at every level**: unit and component tests, integration tests against real PostgreSQL with pgvector, and Playwright end-to-end tests, all run in CI.
- **Secure by default**: bcrypt, signed HttpOnly session cookies, Zod validation on every input, a database-backed sign-in lockout, and "not found" instead of "forbidden" so ids can't be probed.
- **Optional AI assist**: ticket summaries and similar-ticket search with OpenAI and pgvector. See [AI features](#ai-features).
- A short [architecture write-up](docs/ARCHITECTURE.md) with diagrams of the layers, the data model, a request and the trade-offs.

## Features

- **Three roles** with different views: customers see only their own tickets, agents work the whole queue, admins can also assign work to anyone and reopen closed tickets.
- **Ticket lifecycle** (`open → in progress → resolved → closed`) enforced by one workflow table, so the UI, server actions and REST API all follow the same rules. Customers can confirm a resolution (close) or reject it (reopen).
- **SLA tracking**: each priority has a response window (urgent 4h, high 8h, medium 24h, low 72h). Tickets show time left, "at risk" (25% or less of the window left), "breached", and "SLA met / missed" once finished. Changing priority recalculates the deadline from the creation time.
- **Internal notes** that only staff can see, filtered out of the comments, the activity log and the API for customers.
- **Activity log** for every status, priority, assignee and comment change, with the actor and a timestamp.
- **Search, filters, sorting and pagination** on the ticket list: free text, `DF-0012` ticket keys, status, priority, assignee (me / unassigned), and newest / oldest / due soonest. All state lives in the URL, so views are shareable.
- **Staff dashboard**: open / in progress / breached / unassigned counts, resolved this week, SLA compliance and average resolution time over the last 30 days, a 14-day created-vs-resolved chart, active tickets by priority, and recent activity.
- **AI summaries** (staff only): one click turns a ticket and its conversation into a short recap using the OpenAI chat API. The summary is stored and can be refreshed.
- **Similar tickets** (staff only): each ticket's title and description is embedded with the OpenAI embeddings API and stored in a pgvector column. The ticket page lists the closest matches by cosine similarity, so agents can reuse earlier fixes. See [AI features](#ai-features).
- **REST API** next to the UI (see below), using the same service layer and permission checks.

## Tech stack

| Area | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Components, Server Actions, `proxy.ts`), React 19 |
| Language | TypeScript (strict) |
| Database | PostgreSQL 16 with Drizzle ORM and SQL migrations, pgvector for embeddings (HNSW index, cosine distance) |
| AI | OpenAI API over plain `fetch`: chat completions for summaries, `text-embedding-3-small` for similarity |
| Validation | Zod 4, shared by forms and the REST API |
| Auth | Email + password (bcrypt), signed HttpOnly session cookie (JWT, HS256, 7 days) via `jose`, sign-in lockout after 5 failures |
| Styling | Tailwind CSS 4, system font stack |
| Tests | Vitest + React Testing Library, Vitest integration tests against real Postgres, Playwright end-to-end |
| Tooling | ESLint, GitHub Actions, Docker / Docker Compose |

## Architecture

```
src/
  app/                 Routes: (auth) login/register, (app) dashboard/tickets, api/ route handlers
  components/          Shared UI (badges, form helpers, filters, pagination)
  lib/                 Pure, framework-free rules: workflow, permissions, SLA, validation, formatting
  server/
    db/                Drizzle schema and connection
    services/          All business logic and database access (tickets, users)
    actions/           Server Actions used by the forms
    auth.ts, session.ts  Cookie session and current-user lookup
    api.ts             Helpers shared by the REST route handlers
drizzle/               Generated SQL migrations
scripts/               migrate, seed, screenshots
tests/                 unit, components, integration
e2e/                   Playwright specs
```

A few decisions worth knowing about:

- **Rules live in `lib/` as pure functions** (`workflow.ts`, `permissions.ts`, `sla.ts`). They have no imports from the framework or database, so they are cheap to unit test and are reused by the UI to decide which controls to show.
- **One service layer.** Pages, Server Actions and route handlers all call `server/services/tickets.ts`, which re-checks permissions on every call. The `proxy.ts` redirect is only an optimistic convenience; nothing relies on it for security.
- **Authorisation hides, it doesn't tell.** Asking for a ticket you may not see returns "not found", not "forbidden", so ticket ids can't be probed.
- **Concurrency-safe updates.** `updateTicket` runs in a transaction and locks the row (`SELECT … FOR UPDATE`), so two agents acting on the same ticket can't both record the same transition. A rejected change rolls back everything in the same request.
- **The session is checked against the database** on each request, so deleting a user or changing a role takes effect immediately instead of waiting for a token to expire.
- **Login doesn't reveal which emails exist**: a password comparison runs even for unknown users, and the error message is the same. After 5 failed attempts in 15 minutes an email is locked for the rest of the window, and that applies to unknown emails too.

### Roles

| Action | Customer | Agent | Admin |
| --- | :-: | :-: | :-: |
| Create tickets, comment | own tickets | all | all |
| See internal notes / add them | no | yes | yes |
| Confirm (close) or reject (reopen) a resolved ticket | own tickets | yes | yes |
| Move a ticket along the workflow | no | yes | yes |
| Change priority | no | yes | yes |
| Assign | no | to themselves, or drop their own | anyone |
| Reopen a closed ticket | no | no | yes |
| Dashboard | no | yes | yes |

## Getting started

You need Node.js 20.9+ and a PostgreSQL 14+ database with the [pgvector](https://github.com/pgvector/pgvector) extension available (the first migration runs `CREATE EXTENSION vector`; Neon, Supabase and RDS offer it, and Docker users can use the `pgvector/pgvector:pg16` image).

```bash
git clone https://github.com/007kart/deskflow.git
cd deskflow
npm install

cp .env.example .env          # then set DATABASE_URL and SESSION_SECRET (and OPENAI_API_KEY for AI)
npm run db:migrate            # create the tables
npm run db:seed               # optional: demo users and tickets
npm run ai:embed              # optional: index existing tickets for "similar tickets" (needs OPENAI_API_KEY)
npm run dev                   # http://localhost:3000
```

Generate a session secret with `openssl rand -base64 32`. It must be at least 32 characters.

### Demo accounts

Set `DEMO_MODE=true` to show one-click "Continue as Admin / Agent / Customer" buttons on the sign-in page (use it for a hosted demo only).

After `npm run db:seed`, every account uses the password `Demo@1234`.

| Role | Email |
| --- | --- |
| Admin | `admin@deskflow.dev` |
| Agent | `agent@deskflow.dev` (a second agent is `rahul.singh@deskflow.dev`) |
| Customer | `customer@deskflow.dev` |

`db:seed` wipes existing users and tickets first, so only run it against a development database.

### Docker

```bash
cp .env.example .env                                  # set SESSION_SECRET
docker compose up --build                             # app on http://localhost:3000
docker compose run --rm migrate npm run db:seed       # optional demo data
```

Compose starts PostgreSQL, applies the migrations in a one-off `migrate` container, then starts the app from a small standalone Next.js image running as a non-root user. CI builds the stack and calls `/api/health` on every push.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js development server, production build, production server |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generates Next.js route types, then `tsc --noEmit` |
| `npm test` | Unit and component tests (no database needed) |
| `npm run test:integration` | Service and API tests against a real PostgreSQL database |
| `npm run test:e2e` | Playwright browser tests against a production build |
| `npm run db:generate` | Generate a SQL migration after changing `schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Load demo data |
| `npm run ai:embed` | Embed every ticket that has no embedding yet (needs `OPENAI_API_KEY`) |

### Running the tests

- **Unit and component tests** cover the workflow, permission and SLA rules, validation schemas, session tokens, and components (badges, pagination, filters, forms).
- **Integration tests** run the services and REST route handlers against PostgreSQL with the pgvector extension. They default to `postgres://postgres:postgres@localhost:5432/deskflow_test`; override with `TEST_DATABASE_URL`. The database must exist; migrations are applied automatically. They cover visibility rules, every permission branch, transitions, SLA recalculation, search escaping, pagination, atomic rollback, concurrent updates and dashboard maths.
- **End-to-end tests** build and start the app on port 3100 against a separate database (`E2E_DATABASE_URL`, default `deskflow_e2e`, created automatically), seed it, and drive the UI as each role. Run `npm run build` first. Locally they use your installed Chrome; run `npx playwright install chromium` and set `PW_CHANNEL=` (empty) to use Playwright's Chromium instead.

## REST API

JSON over HTTP, authenticated with the same session cookie as the UI (sign in at `/login`). Errors look like `{ "error": { "message": "…", "details": … } }`.

| Method and path | Description |
| --- | --- |
| `GET /api/health` | Liveness and database check (no auth) |
| `GET /api/tickets` | List tickets. Query: `q`, `status`, `priority`, `assignee` (`me` or `unassigned`), `sort` (`newest`, `oldest`, `due`), `page` |
| `POST /api/tickets` | Create a ticket: `title`, `description`, `priority`, `category` |
| `GET /api/tickets/:id` | Ticket with its comments and activity |
| `PATCH /api/tickets/:id` | Update `status`, `priority` and/or `assigneeId` |
| `POST /api/tickets/:id/comments` | Add a comment: `body`, optional `isInternal` |
| `GET /api/tickets/:id/summary` | The stored AI summary, or `null` (staff only) |
| `POST /api/tickets/:id/summary` | Generate or refresh the AI summary (staff only) |
| `GET /api/tickets/:id/similar` | Up to 5 similar tickets with a `similarity` score (staff only) |

Status codes: `401` not signed in, `404` ticket missing or not visible to you, `403` not allowed to do that, `422` invalid input or an invalid status transition, `503` the AI service is not configured or did not answer.

## AI features

Both features are optional. Without `OPENAI_API_KEY` the app runs normally, the summary panel says AI is off, and nothing calls OpenAI.

- **Summaries.** Staff click "Generate summary" on a ticket. The title, description and up to the 20 newest comments (internal notes included, since only staff can see the result) are sent to the chat model (`OPENAI_CHAT_MODEL`, default `gpt-4o-mini`), and the answer is stored in `ticket_ai`.
- **Similar tickets.** When a ticket is created, its title and description are embedded after the response is sent (Next.js `after`), so creating a ticket never waits on OpenAI, and a failure is logged rather than shown. Use `npm run ai:embed` for tickets that existed before AI was turned on. The ticket page then runs a cosine-distance query against the HNSW index, excludes the ticket itself and keeps matches of at least 35% similarity. Searching only reads stored vectors, so it keeps working if the key is removed.
- **Privacy.** Ticket text is sent to OpenAI when these features are on. Customers can't see the summary or the similar list and can't call the endpoints. Provider errors are mapped to a generic `503` message and the response body is never echoed.
- **Changing the embedding model.** The column is `vector(1536)`. A model with another size needs a new migration, and old vectors from a different model aren't comparable, so re-embed after switching.

### How the AI code is tested

CI has no OpenAI key, so the tests run the real HTTP client against a small local stub of the two endpoints (`tests/support/fake-openai.ts`) and the real pgvector queries against PostgreSQL. The stub's "embeddings" are hashed bags of words: they prove the ranking, thresholds, permissions, storage and failure handling, but they are not semantic embeddings. Nothing in this repo has been run against the live OpenAI API, so check summaries and match quality with your own key before relying on them.

## Data model

`users` (role: customer / agent / admin), `tickets` (status, priority, category, requester, assignee, `due_at`, `resolved_at`), `comments` (with an `is_internal` flag), `ticket_events` (the activity log), `login_attempts` (failed sign-ins) and `ticket_ai` (stored summary and a `vector(1536)` embedding per ticket). Indexes cover status, requester, assignee and due date. See `src/server/db/schema.ts`.

## Regenerating the screenshots

With a seeded, running instance: `BASE_URL=http://localhost:3000 npx tsx scripts/screenshots.ts`.

## Licence

[MIT](LICENSE)
