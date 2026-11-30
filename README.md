# DeskFlow

[![CI](https://github.com/007kart/deskflow/actions/workflows/ci.yml/badge.svg)](https://github.com/007kart/deskflow/actions/workflows/ci.yml)

An IT helpdesk and ticketing system. Employees raise tickets, support agents work them against an SLA clock, and admins see how the queue is doing. Built with Next.js (App Router), TypeScript, PostgreSQL and Drizzle ORM.

![Ticket queue](docs/screenshots/tickets.png)

| Dashboard | Ticket detail |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Ticket detail](docs/screenshots/ticket-detail.png) |

## Features

- **Three roles** with different views: customers see only their own tickets, agents work the whole queue, admins can also assign work to anyone and reopen closed tickets.
- **Ticket lifecycle** (`open → in progress → resolved → closed`) enforced by one workflow table, so the UI, server actions and REST API all follow the same rules. Customers can confirm a resolution (close) or reject it (reopen).
- **SLA tracking**: each priority has a response window (urgent 4h, high 8h, medium 24h, low 72h). Tickets show time left, "at risk" (25% or less of the window left), "breached", and "SLA met / missed" once finished. Changing priority recalculates the deadline from the creation time.
- **Internal notes** that only staff can see, filtered out of the comments, the activity log and the API for customers.
- **Activity log** for every status, priority, assignee and comment change, with the actor and a timestamp.
- **Search, filters, sorting and pagination** on the ticket list: free text, `DF-0012` ticket keys, status, priority, assignee (me / unassigned), and newest / oldest / due soonest. All state lives in the URL, so views are shareable.
- **Staff dashboard**: open / in progress / breached / unassigned counts, resolved this week, SLA compliance and average resolution time over the last 30 days, active tickets by priority, and recent activity.
- **REST API** next to the UI (see below), using the same service layer and permission checks.

## Tech stack

| Area | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Components, Server Actions, `proxy.ts`), React 19 |
| Language | TypeScript (strict) |
| Database | PostgreSQL 16 with Drizzle ORM and SQL migrations |
| Validation | Zod 4, shared by forms and the REST API |
| Auth | Email + password (bcrypt), signed HttpOnly session cookie (JWT, HS256, 7 days) via `jose` |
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
- **Login doesn't reveal which emails exist**: a password comparison runs even for unknown users, and the error message is the same.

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

You need Node.js 20.9+ and a PostgreSQL 14+ database.

```bash
git clone https://github.com/007kart/deskflow.git
cd deskflow
npm install

cp .env.example .env          # then set DATABASE_URL and SESSION_SECRET
npm run db:migrate            # create the tables
npm run db:seed               # optional: demo users and tickets
npm run dev                   # http://localhost:3000
```

Generate a session secret with `openssl rand -base64 32`. It must be at least 32 characters.

### Demo accounts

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

### Running the tests

- **Unit and component tests** cover the workflow, permission and SLA rules, validation schemas, session tokens, and components (badges, pagination, filters, forms).
- **Integration tests** run the services and REST route handlers against PostgreSQL. They default to `postgres://postgres:postgres@localhost:5432/deskflow_test`; override with `TEST_DATABASE_URL`. The database must exist; migrations are applied automatically. They cover visibility rules, every permission branch, transitions, SLA recalculation, search escaping, pagination, atomic rollback, concurrent updates and dashboard maths.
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

Status codes: `401` not signed in, `404` ticket missing or not visible to you, `403` not allowed to do that, `422` invalid input or an invalid status transition.

## Data model

`users` (role: customer / agent / admin), `tickets` (status, priority, category, requester, assignee, `due_at`, `resolved_at`), `comments` (with an `is_internal` flag) and `ticket_events` (the activity log). Indexes cover status, requester, assignee and due date. See `src/server/db/schema.ts`.

## Regenerating the screenshots

With a seeded, running instance: `BASE_URL=http://localhost:3000 npx tsx scripts/screenshots.ts`.

## Licence

[MIT](LICENSE)
