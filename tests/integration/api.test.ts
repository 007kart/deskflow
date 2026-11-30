import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { signSession } from "@/server/session";
import { makeTicket, makeUser, pool, resetDb } from "../support/db";

// Route handlers read the session cookie through next/headers; stand in for it here.
let cookieValue: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "deskflow_session" && cookieValue ? { name, value: cookieValue } : undefined),
    set: vi.fn(),
    delete: vi.fn(),
  }),
}));

import { GET as getHealth } from "@/app/api/health/route";
import { GET as listTickets, POST as createTicket } from "@/app/api/tickets/route";
import { GET as getTicket, PATCH as patchTicket } from "@/app/api/tickets/[id]/route";
import { POST as postComment } from "@/app/api/tickets/[id]/comments/route";

type User = Awaited<ReturnType<typeof makeUser>>;

async function signIn(user: User | null) {
  cookieValue = user ? await signSession({ userId: user.id, role: user.role }, new Date(Date.now() + 3_600_000)) : undefined;
}

const json = (method: string, body: unknown) =>
  new Request("http://localhost/api", {
    method,
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;

const validTicket = {
  title: "VPN keeps dropping",
  description: "It disconnects every few minutes.",
  priority: "high",
  category: "network",
};

let admin: User, agent: User, alice: User, bob: User;

beforeEach(async () => {
  await resetDb();
  admin = await makeUser("admin");
  agent = await makeUser("agent");
  alice = await makeUser("customer", "Alice");
  bob = await makeUser("customer", "Bob");
  await signIn(null);
});
afterAll(() => pool.end());

describe("GET /api/health", () => {
  it("reports the database as up", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", database: "up" });
  });
});

describe("authentication", () => {
  it("returns 401 for every endpoint without a session", async () => {
    const responses = await Promise.all([
      listTickets(new Request("http://localhost/api/tickets")),
      createTicket(json("POST", validTicket)),
      getTicket(new Request("http://localhost/api/tickets/1"), ctx("1")),
      patchTicket(json("PATCH", { status: "closed" }), ctx("1")),
      postComment(json("POST", { body: "hi" }), ctx("1")),
    ]);
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401, 401, 401]);
  });

  it("returns 401 for a garbage session cookie", async () => {
    cookieValue = "garbage";
    expect((await listTickets(new Request("http://localhost/api/tickets"))).status).toBe(401);
  });

  it("returns 401 when the user behind the cookie no longer exists", async () => {
    await signIn(alice);
    await resetDb();
    expect((await listTickets(new Request("http://localhost/api/tickets"))).status).toBe(401);
  });
});

describe("POST /api/tickets", () => {
  it("creates a ticket for the signed-in user", async () => {
    await signIn(alice);
    const res = await createTicket(json("POST", validTicket));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ title: "VPN keeps dropping", status: "open", requesterId: alice.id });
    expect(res.headers.get("location")).toBe(`/api/tickets/${body.id}`);
  });

  it("returns 422 with field errors for invalid input", async () => {
    await signIn(alice);
    const res = await createTicket(json("POST", { ...validTicket, title: "Hi", priority: "critical" }));
    expect(res.status).toBe(422);
    const { error } = await res.json();
    expect(error.details).toHaveProperty("title");
    expect(error.details).toHaveProperty("priority");
  });

  it("returns 400 for a body that isn't JSON", async () => {
    await signIn(alice);
    expect((await createTicket(json("POST", "{nope"))).status).toBe(400);
  });

  it("ignores a requesterId smuggled into the body", async () => {
    await signIn(alice);
    const res = await createTicket(json("POST", { ...validTicket, requesterId: bob.id, status: "closed" }));
    expect(await res.json()).toMatchObject({ requesterId: alice.id, status: "open" });
  });
});

describe("GET /api/tickets", () => {
  it("scopes results to the viewer and supports filters", async () => {
    await makeTicket(alice, { priority: "low" });
    await makeTicket(alice, { priority: "high" });
    await makeTicket(bob);

    await signIn(alice);
    const mine = await (await listTickets(new Request("http://localhost/api/tickets"))).json();
    expect(mine.total).toBe(2);

    const filtered = await (await listTickets(new Request("http://localhost/api/tickets?priority=high"))).json();
    expect(filtered.total).toBe(1);

    await signIn(agent);
    expect((await (await listTickets(new Request("http://localhost/api/tickets"))).json()).total).toBe(3);
  });
});

describe("GET /api/tickets/[id]", () => {
  it("returns the ticket with its comments and events", async () => {
    const t = await makeTicket(alice);
    await signIn(alice);
    await postComment(json("POST", { body: "Any update?" }), ctx(String(t.id)));

    const res = await getTicket(new Request("http://localhost"), ctx(String(t.id)));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.comments).toHaveLength(1);
    expect(body.events.map((e: { type: string }) => e.type)).toEqual(["created", "commented"]);
  });

  it("returns 404 for someone else's ticket, an unknown id and a malformed id", async () => {
    const t = await makeTicket(alice);
    await signIn(bob);
    expect((await getTicket(new Request("http://localhost"), ctx(String(t.id)))).status).toBe(404);
    expect((await getTicket(new Request("http://localhost"), ctx("424242"))).status).toBe(404);
    expect((await getTicket(new Request("http://localhost"), ctx("abc"))).status).toBe(404);
    expect((await getTicket(new Request("http://localhost"), ctx("1; drop table tickets"))).status).toBe(404);
  });

  it("strips internal notes from the response for customers", async () => {
    const t = await makeTicket(alice);
    await signIn(agent);
    await postComment(json("POST", { body: "Internal only", isInternal: true }), ctx(String(t.id)));

    await signIn(alice);
    const asCustomer = await (await getTicket(new Request("http://localhost"), ctx(String(t.id)))).json();
    expect(asCustomer.comments).toEqual([]);

    await signIn(agent);
    const asAgent = await (await getTicket(new Request("http://localhost"), ctx(String(t.id)))).json();
    expect(asAgent.comments).toHaveLength(1);
  });
});

describe("PATCH /api/tickets/[id]", () => {
  it("updates status and priority for staff", async () => {
    const t = await makeTicket(alice);
    await signIn(agent);
    const res = await patchTicket(json("PATCH", { status: "in_progress", priority: "urgent" }), ctx(String(t.id)));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "in_progress", priority: "urgent", assigneeId: agent.id });
  });

  it("maps business-rule failures to 403 and 422", async () => {
    const t = await makeTicket(alice);
    await signIn(alice);
    expect((await patchTicket(json("PATCH", { priority: "urgent" }), ctx(String(t.id)))).status).toBe(403);

    await signIn(agent);
    await patchTicket(json("PATCH", { status: "resolved" }), ctx(String(t.id)));
    expect((await patchTicket(json("PATCH", { status: "open" }), ctx(String(t.id)))).status).toBe(422);
  });

  it("returns 422 for an empty update and 404 for another customer's ticket", async () => {
    const t = await makeTicket(alice);
    await signIn(alice);
    expect((await patchTicket(json("PATCH", {}), ctx(String(t.id)))).status).toBe(422);

    await signIn(bob);
    expect((await patchTicket(json("PATCH", { status: "closed" }), ctx(String(t.id)))).status).toBe(404);
  });

  it("lets an admin assign through the API", async () => {
    const t = await makeTicket(alice);
    await signIn(admin);
    const res = await patchTicket(json("PATCH", { assigneeId: agent.id }), ctx(String(t.id)));
    expect((await res.json()).assigneeId).toBe(agent.id);
  });
});

describe("POST /api/tickets/[id]/comments", () => {
  it("creates a comment and validates the body", async () => {
    const t = await makeTicket(alice);
    await signIn(alice);
    expect((await postComment(json("POST", { body: "Hello" }), ctx(String(t.id)))).status).toBe(201);
    expect((await postComment(json("POST", { body: "   " }), ctx(String(t.id)))).status).toBe(422);
  });

  it("forbids customers from posting internal notes", async () => {
    const t = await makeTicket(alice);
    await signIn(alice);
    const res = await postComment(json("POST", { body: "secret", isInternal: true }), ctx(String(t.id)));
    expect(res.status).toBe(403);
  });
});
