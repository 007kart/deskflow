# Architecture

DeskFlow is one Next.js app (App Router) in front of one PostgreSQL database. There is no separate API server:
pages, Server Actions and REST route handlers all call the same service layer.

```mermaid
flowchart LR
  Browser["Browser"] -->|HTML, Server Actions| Pages["Pages and Server Actions<br/>src/app, src/server/actions"]
  Client["API client"] -->|JSON| Routes["REST route handlers<br/>src/app/api"]
  Pages --> Services
  Routes --> Services
  subgraph Services["Service layer (src/server/services)"]
    Tickets["tickets: permissions re-checked on every call"]
    Users["users: credentials, lockout"]
    AI["ai: summaries, embeddings, similar tickets"]
  end
  Tickets --> DB[("PostgreSQL<br/>Drizzle ORM")]
  Users --> DB
  AI --> DB
  AI -->|"fetch, 20 s timeout"| OpenAI["OpenAI API<br/>(optional)"]
  Rules["Pure rules (src/lib)<br/>workflow, permissions, SLA, validation"] -. used by .-> Pages
  Rules -. used by .-> Services
```

## Layers and why they are split this way

| Layer | Path | Rule |
| --- | --- | --- |
| Pure rules | `src/lib` | No framework or database imports. Workflow transitions, who may do what, SLA maths, Zod schemas, chart bucketing. Cheap to unit test and reused by the UI to decide which controls to show. |
| Services | `src/server/services` | All business logic and database access. Every function takes the acting user and re-checks permissions, so a new entry point (page, action, route, script) can't forget to. |
| Entry points | `src/app`, `src/server/actions` | Thin: parse input with Zod, call a service, map `ServiceError` to a form message or an HTTP status. |
| Database | `src/server/db`, `drizzle/` | Drizzle schema plus generated SQL migrations that are applied with `npm run db:migrate`. |

`src/proxy.ts` redirects signed-out visitors to `/login`, but only as a convenience. Nothing relies on it for security.

## Data model

```mermaid
erDiagram
  users ||--o{ tickets : "requests"
  users |o--o{ tickets : "is assigned"
  tickets ||--o{ comments : has
  tickets ||--o{ ticket_events : logs
  tickets ||--o| ticket_ai : "summary and embedding"
  users ||--o{ comments : writes
  users ||--o{ ticket_events : acts

  users {
    uuid id PK
    string email UK
    string password_hash
    enum role "customer, agent, admin"
  }
  tickets {
    serial id PK
    enum status "open, in_progress, resolved, closed"
    enum priority "low, medium, high, urgent"
    timestamptz due_at "SLA deadline"
    timestamptz resolved_at
  }
  comments {
    serial id PK
    bool is_internal "staff only"
  }
  ticket_events {
    serial id PK
    enum type "created, status_changed, assigned, ..."
  }
  ticket_ai {
    int ticket_id PK
    text summary
    vector embedding "1536 dims, HNSW cosine index"
  }
  login_attempts {
    serial id PK
    string email
    timestamptz created_at
  }
```

`login_attempts` has no foreign key on purpose: it records attempts for emails that have no account too.

## Request flow: an agent changes a ticket

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as updateTicketAction
  participant S as tickets service
  participant D as PostgreSQL
  B->>A: submit form (status, priority, assignee)
  A->>A: requireUser(), Zod validation
  A->>S: updateTicket(user, id, changes)
  S->>D: BEGIN
  S->>D: SELECT ... FOR UPDATE (lock the row)
  S->>S: canViewTicket, canTransition, canChangeStatus, canAssign
  S->>D: UPDATE ticket, INSERT ticket_events
  S->>D: COMMIT
  S-->>A: updated ticket (or ServiceError)
  A-->>B: message, page revalidated
```

The row lock means two agents acting on the same ticket at the same moment can't both record the same transition.
A rejected change rolls back everything in the transaction, including the activity-log rows.

## Decisions and trade-offs

- **Session cookie, checked against the database.** A signed, HttpOnly JWT (HS256, 7 days) holds only the user id and role. Each request loads the user, so deleting a user or changing a role takes effect immediately. The cost is one small query per request.
- **404 instead of 403 for tickets you can't see**, so ticket ids can't be probed.
- **Sign-in lockout stored in the database**, not in memory, so it works with several instances or serverless workers. After 5 failures in 15 minutes an email is blocked for the rest of the window, whether or not the account exists. The trade-off: someone can lock a known email out by failing on purpose; per-IP limits or a CAPTCHA would be the next step.
- **AI is optional and isolated.** `ticket_ai` is a separate table so ticket queries never carry a 1536-float vector. Embeddings are created after the response (`after`), a provider failure never blocks creating a ticket, and searching only reads stored vectors.
- **Plain `fetch` for OpenAI** instead of an SDK: two endpoints, one dependency fewer, and the client is easy to fake in tests.
- **Charts are plain SVG** with a hidden table for screen readers, rather than a charting library.

## What I would do next

- Per-IP rate limiting and email notifications on assignment and SLA breach.
- Attachments on tickets (object storage) and a knowledge-base article suggestion next to similar tickets.
- A background worker for SLA-breach alerts and retrying failed embeddings.
