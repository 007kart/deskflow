import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EMBEDDING_DIMENSIONS } from "@/lib/constants";
import { createOpenAiClient, setAiClientForTests } from "@/server/ai/client";
import { signSession } from "@/server/session";
import { ticketAi } from "@/server/db/schema";
import {
  backfillEmbeddings,
  embedInBackground,
  embedTicket,
  embedTicketQuietly,
  findSimilarTickets,
  getSummary,
  summarizeTicket,
} from "@/server/services/ai";
import { addComment } from "@/server/services/tickets";
import { FAKE_API_KEY, startFakeOpenAi, type FakeOpenAi } from "../support/fake-openai";
import { db, makeTicket, makeUser, pool, resetDb } from "../support/db";

// Route handlers read the session cookie through next/headers; stand in for it here.
let cookieValue: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "deskflow_session" && cookieValue ? { name, value: cookieValue } : undefined),
    set: vi.fn(),
    delete: vi.fn(),
  }),
}));

import { POST as postTicket } from "@/app/api/tickets/route";
import { GET as getSimilar } from "@/app/api/tickets/[id]/similar/route";
import { GET as getSummaryRoute, POST as postSummary } from "@/app/api/tickets/[id]/summary/route";

type User = Awaited<ReturnType<typeof makeUser>>;
const ctx = (id: string | number) => ({ params: Promise.resolve({ id: String(id) }) }) as never;
const req = (method = "GET", body?: unknown) =>
  new Request("http://localhost/api", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const signIn = async (user: User | null) => {
  cookieValue = user ? await signSession({ userId: user.id, role: user.role }, new Date(Date.now() + 3_600_000)) : undefined;
};

let fake: FakeOpenAi;
let agent: User, alice: User;

beforeAll(async () => {
  fake = await startFakeOpenAi();
});
afterAll(async () => {
  await fake.stop();
  await pool.end();
});

beforeEach(async () => {
  await resetDb();
  fake.requests.length = 0;
  fake.failWith = null;
  setAiClientForTests(createOpenAiClient({ apiKey: FAKE_API_KEY, baseUrl: fake.url }));
  agent = await makeUser("agent", "Priya");
  alice = await makeUser("customer", "Alice");
  await signIn(null);
});
afterEach(() => setAiClientForTests(undefined));

const vpn = { title: "VPN disconnects every few minutes", description: "The corporate VPN drops and I have to reconnect." };
const vpn2 = { title: "VPN keeps dropping on wifi", description: "Corporate VPN disconnects on the office wifi network." };
const printer = { title: "Printer on floor 3 is jammed", description: "Paper stuck in the tray and the printer shows an error." };

describe("embeddings and similar tickets", () => {
  it("stores a full-size embedding with the model name", async () => {
    const t = await makeTicket(alice, vpn);
    expect(await embedTicket(t.id)).toBe(true);

    const [row] = await db.select().from(ticketAi).where(eq(ticketAi.ticketId, t.id));
    expect(row.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(row.embeddingModel).toBe("text-embedding-3-small");
    expect(fake.requests[0].body.input).toContain("VPN disconnects");
  });

  it("re-embedding replaces the vector instead of adding a row", async () => {
    const t = await makeTicket(alice, vpn);
    await embedTicket(t.id);
    await embedTicket(t.id);
    expect(await db.select().from(ticketAi)).toHaveLength(1);
  });

  it("ranks the closest ticket first, never lists the ticket itself, and drops unrelated ones", async () => {
    const a = await makeTicket(alice, vpn);
    const b = await makeTicket(alice, vpn2);
    const c = await makeTicket(alice, printer);
    for (const t of [a, b, c]) await embedTicket(t.id);

    const { indexed, items } = await findSimilarTickets(agent, a.id);
    expect(indexed).toBe(true);
    expect(items.map((i) => i.id)).toEqual([b.id]);
    expect(items[0].similarity).toBeGreaterThan(0.35);
    expect(items[0].similarity).toBeLessThanOrEqual(1);

    // With no threshold the printer ticket shows up too, but further down.
    const all = await findSimilarTickets(agent, a.id, { minSimilarity: -1 });
    expect(all.items.map((i) => i.id)).toEqual([b.id, c.id]);
    expect(all.items[0].similarity).toBeGreaterThan(all.items[1].similarity);
  });

  it("respects the limit", async () => {
    const a = await makeTicket(alice, vpn);
    for (const t of [a, await makeTicket(alice, vpn2), await makeTicket(alice, printer)]) await embedTicket(t.id);
    const { items } = await findSimilarTickets(agent, a.id, { limit: 1, minSimilarity: -1 });
    expect(items).toHaveLength(1);
  });

  it("reports a ticket without an embedding as not indexed", async () => {
    const t = await makeTicket(alice, vpn);
    expect(await findSimilarTickets(agent, t.id)).toEqual({ indexed: false, items: [] });
  });

  it("is staff only, and still hides missing tickets", async () => {
    const t = await makeTicket(alice, vpn);
    await expect(findSimilarTickets(alice, t.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(findSimilarTickets(agent, 99999)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("works from stored vectors even when the API key is gone", async () => {
    const a = await makeTicket(alice, vpn);
    const b = await makeTicket(alice, vpn2);
    await embedTicket(a.id);
    await embedTicket(b.id);
    setAiClientForTests(null);
    expect((await findSimilarTickets(agent, a.id)).items.map((i) => i.id)).toEqual([b.id]);
  });

  it("does nothing when AI is not configured", async () => {
    setAiClientForTests(null);
    const t = await makeTicket(alice, vpn);
    expect(await embedTicket(t.id)).toBe(false);
    embedInBackground(t.id);
    expect(await db.select().from(ticketAi)).toHaveLength(0);
    expect(fake.requests).toHaveLength(0);
  });

  it("embedTicketQuietly swallows provider failures", async () => {
    const t = await makeTicket(alice, vpn);
    fake.failWith = 500;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(embedTicketQuietly(t.id)).resolves.toBeUndefined();
    spy.mockRestore();
    expect(await db.select().from(ticketAi)).toHaveLength(0);
  });

  it("backfills only the tickets that have no embedding", async () => {
    const a = await makeTicket(alice, vpn);
    await makeTicket(alice, vpn2);
    await makeTicket(alice, printer);
    await embedTicket(a.id);
    fake.requests.length = 0;

    expect(await backfillEmbeddings()).toEqual({ embedded: 2, failed: 0 });
    expect(fake.requests).toHaveLength(2);
    expect(await db.select().from(ticketAi)).toHaveLength(3);
  });

  it("deletes the AI row together with its ticket", async () => {
    const t = await makeTicket(alice, vpn);
    await embedTicket(t.id);
    await resetDb();
    expect(await db.select().from(ticketAi)).toHaveLength(0);
  });
});

describe("summaries", () => {
  it("summarises the ticket and stores the result", async () => {
    const t = await makeTicket(alice, vpn);
    await addComment(agent, t.id, { body: "Which client version?" });

    const result = await summarizeTicket(agent, t.id);
    expect(result.summary).toBe('Fake summary of "VPN disconnects every few minutes" with 1 comment.');

    const stored = await getSummary(agent, t.id);
    expect(stored?.summary).toBe(result.summary);
    const [row] = await db.select().from(ticketAi).where(eq(ticketAi.ticketId, t.id));
    expect(row.summaryModel).toBe("gpt-4o-mini");
  });

  it("includes internal notes in what staff send to the model", async () => {
    const t = await makeTicket(alice, vpn);
    await addComment(agent, t.id, { body: "Root cause is the firewall.", isInternal: true });
    await summarizeTicket(agent, t.id);
    const chat = fake.requests.find((r) => r.path === "/v1/chat/completions")!;
    expect(chat.body.messages![1].content).toContain("Root cause is the firewall.");
    expect(chat.body.messages![1].content).toContain("(internal note)");
  });

  it("refreshing overwrites the old summary", async () => {
    const t = await makeTicket(alice, vpn);
    await summarizeTicket(agent, t.id, new Date("2026-01-01T00:00:00Z"));
    await addComment(agent, t.id, { body: "Update." });
    await summarizeTicket(agent, t.id, new Date("2026-01-02T00:00:00Z"));

    const stored = await getSummary(agent, t.id);
    expect(stored?.summary).toContain("1 comment");
    expect(stored?.summarizedAt.toISOString()).toBe("2026-01-02T00:00:00.000Z");
    expect(await db.select().from(ticketAi)).toHaveLength(1);
  });

  it("keeps the embedding when a summary is stored on the same row", async () => {
    const t = await makeTicket(alice, vpn);
    await embedTicket(t.id);
    await summarizeTicket(agent, t.id);
    const [row] = await db.select().from(ticketAi).where(eq(ticketAi.ticketId, t.id));
    expect(row.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(row.summary).toBeTruthy();
  });

  it("is staff only", async () => {
    const t = await makeTicket(alice, vpn);
    await expect(summarizeTicket(alice, t.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(getSummary(alice, t.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(fake.requests).toHaveLength(0);
  });

  it("answers UNAVAILABLE when AI is not configured", async () => {
    setAiClientForTests(null);
    const t = await makeTicket(alice, vpn);
    await expect(summarizeTicket(agent, t.id)).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });

  it("answers UNAVAILABLE and stores nothing when the provider fails", async () => {
    const t = await makeTicket(alice, vpn);
    fake.failWith = 503;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(summarizeTicket(agent, t.id)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    spy.mockRestore();
    expect(await getSummary(agent, t.id)).toBeNull();
  });

  it("surfaces a wrong API key as UNAVAILABLE too", async () => {
    setAiClientForTests(createOpenAiClient({ apiKey: "wrong", baseUrl: fake.url }));
    const t = await makeTicket(alice, vpn);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(summarizeTicket(agent, t.id)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    spy.mockRestore();
  });
});

describe("REST API", () => {
  it("POST /api/tickets embeds the new ticket in the background", async () => {
    await signIn(alice);
    const res = await postTicket(req("POST", { ...vpn, priority: "high", category: "network" }));
    expect(res.status).toBe(201);
    const { id } = await res.json();

    await vi.waitFor(async () => {
      const [row] = await db.select().from(ticketAi).where(eq(ticketAi.ticketId, id));
      expect(row?.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
    });
  });

  it("creating a ticket still works when the AI service is down", async () => {
    fake.failWith = 500;
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await signIn(alice);
    const res = await postTicket(req("POST", { ...vpn, priority: "high", category: "network" }));
    expect(res.status).toBe(201);
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    spy.mockRestore();
  });

  it("POST /summary returns the summary for staff and GET returns it back", async () => {
    const t = await makeTicket(alice, vpn);
    await signIn(agent);
    const res = await postSummary(req("POST"), ctx(t.id));
    expect(res.status).toBe(200);
    expect((await res.json()).summary).toContain("VPN disconnects");

    const read = await getSummaryRoute(req(), ctx(t.id));
    expect((await read.json()).summary.summary).toContain("VPN disconnects");
  });

  it("returns 403 to customers, 401 to anonymous callers and 404 for bad ids", async () => {
    const t = await makeTicket(alice, vpn);
    expect((await postSummary(req("POST"), ctx(t.id))).status).toBe(401);
    expect((await getSimilar(req(), ctx(t.id))).status).toBe(401);

    await signIn(alice);
    expect((await postSummary(req("POST"), ctx(t.id))).status).toBe(403);
    expect((await getSimilar(req(), ctx(t.id))).status).toBe(403);

    await signIn(agent);
    expect((await postSummary(req("POST"), ctx("abc"))).status).toBe(404);
    expect((await getSimilar(req(), ctx(99999))).status).toBe(404);
  });

  it("POST /summary returns 503 when AI is off, and GET /similar lists matches", async () => {
    const a = await makeTicket(alice, vpn);
    const b = await makeTicket(alice, vpn2);
    await embedTicket(a.id);
    await embedTicket(b.id);
    await signIn(agent);

    const res = await getSimilar(req(), ctx(a.id));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.indexed).toBe(true);
    expect(body.items.map((i: { id: number }) => i.id)).toEqual([b.id]);

    setAiClientForTests(null);
    expect((await postSummary(req("POST"), ctx(a.id))).status).toBe(503);
  });
});
