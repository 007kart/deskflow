import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PAGE_SIZE } from "@/lib/constants";
import { parseTicketQuery } from "@/lib/validation";
import { ticketEvents, tickets } from "@/server/db/schema";
import {
  addComment,
  createTicket,
  getDashboardStats,
  getTicketTrend,
  getTicket,
  listAssignableUsers,
  listComments,
  listEvents,
  listTickets,
  updateTicket,
} from "@/server/services/tickets";
import { db, makeTicket, makeUser, pool, resetDb, ticketInput } from "../support/db";

const HOUR = 60 * 60 * 1000;
const q = (input: Record<string, string> = {}) => parseTicketQuery(input);

let admin: Awaited<ReturnType<typeof makeUser>>;
let agent: typeof admin;
let otherAgent: typeof admin;
let alice: typeof admin;
let bob: typeof admin;

beforeEach(async () => {
  await resetDb();
  admin = await makeUser("admin", "Aarav Mehta");
  agent = await makeUser("agent", "Priya Nair");
  otherAgent = await makeUser("agent", "Rahul Singh");
  alice = await makeUser("customer", "Alice");
  bob = await makeUser("customer", "Bob");
});
afterAll(() => pool.end());

describe("createTicket", () => {
  it("sets the SLA deadline from the priority and logs a created event", async () => {
    const now = new Date("2026-03-02T09:00:00Z");
    const ticket = await createTicket(alice, ticketInput({ priority: "urgent" }), now);

    expect(ticket.status).toBe("open");
    expect(ticket.requesterId).toBe(alice.id);
    expect(ticket.dueAt.getTime() - now.getTime()).toBe(4 * HOUR);

    const events = await listEvents(alice, ticket.id);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "created", toValue: "Urgent", actorName: "Alice" });
  });

  it("hands out sequential ids", async () => {
    const a = await makeTicket(alice);
    const b = await makeTicket(alice);
    expect(b.id).toBe(a.id + 1);
  });
});

describe("getTicket visibility", () => {
  it("lets the requester and any staff member read a ticket", async () => {
    const t = await makeTicket(alice);
    for (const viewer of [alice, agent, admin]) {
      expect((await getTicket(viewer, t.id)).title).toBe("Laptop will not boot");
    }
  });

  it("answers NOT_FOUND, not FORBIDDEN, for another customer's ticket", async () => {
    const t = await makeTicket(alice);
    await expect(getTicket(bob, t.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("answers NOT_FOUND for a ticket that doesn't exist", async () => {
    await expect(getTicket(admin, 9999)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("listTickets", () => {
  it("only shows customers their own tickets", async () => {
    await makeTicket(alice, { title: "Alice ticket one" });
    await makeTicket(alice, { title: "Alice ticket two" });
    await makeTicket(bob, { title: "Bob ticket" });

    const mine = await listTickets(alice, q());
    expect(mine.total).toBe(2);
    expect(mine.items.every((t) => t.requesterName === "Alice")).toBe(true);

    expect((await listTickets(agent, q())).total).toBe(3);
  });

  it("filters by status, priority and assignee", async () => {
    const a = await makeTicket(alice, { priority: "high" });
    await makeTicket(alice, { priority: "low" });
    await updateTicket(agent, a.id, { status: "in_progress" }); // also assigns to the agent

    expect((await listTickets(agent, q({ status: "in_progress" }))).total).toBe(1);
    expect((await listTickets(agent, q({ priority: "low" }))).total).toBe(1);
    expect((await listTickets(agent, q({ assignee: "me" }))).items.map((t) => t.id)).toEqual([a.id]);
    expect((await listTickets(agent, q({ assignee: "unassigned" }))).total).toBe(1);
    expect((await listTickets(otherAgent, q({ assignee: "me" }))).total).toBe(0);
  });

  it("searches title and description, case-insensitively", async () => {
    await makeTicket(alice, { title: "VPN keeps dropping", description: "Every five minutes or so." });
    await makeTicket(alice, { title: "Printer jam", description: "The vpn is irrelevant here, but mentioned." });
    await makeTicket(alice, { title: "Keyboard broken", description: "Keys stuck." });

    expect((await listTickets(admin, q({ q: "vpn" }))).total).toBe(2);
    expect((await listTickets(admin, q({ q: "KEYBOARD" }))).total).toBe(1);
  });

  it("treats % and _ in the search as literal characters", async () => {
    await makeTicket(alice, { title: "Disk 100% full on the server" });
    await makeTicket(alice, { title: "Something unrelated entirely" });
    expect((await listTickets(admin, q({ q: "100%" }))).total).toBe(1);
    expect((await listTickets(admin, q({ q: "%" }))).total).toBe(1);
    expect((await listTickets(admin, q({ q: "_" }))).total).toBe(0);
  });

  it("finds a ticket by its DF key", async () => {
    await makeTicket(alice);
    const target = await makeTicket(alice, { title: "The one we want" });
    const byKey = await listTickets(admin, q({ q: `DF-${String(target.id).padStart(4, "0")}` }));
    expect(byKey.items.map((t) => t.id)).toEqual([target.id]);
  });

  it("sorts newest, oldest and by due date", async () => {
    const base = new Date("2026-03-02T00:00:00Z");
    const slow = await makeTicket(alice, { priority: "low" }, base); // due +72h
    const fast = await makeTicket(alice, { priority: "urgent" }, new Date(base.getTime() + HOUR)); // due +5h
    const mid = await makeTicket(alice, { priority: "medium" }, new Date(base.getTime() + 2 * HOUR)); // due +26h

    const ids = async (sort: string) => (await listTickets(admin, q({ sort }))).items.map((t) => t.id);
    expect(await ids("newest")).toEqual([mid.id, fast.id, slow.id]);
    expect(await ids("oldest")).toEqual([slow.id, fast.id, mid.id]);
    expect(await ids("due")).toEqual([fast.id, mid.id, slow.id]);
  });

  it("paginates and clamps an out-of-range page", async () => {
    for (let i = 0; i < PAGE_SIZE + 3; i++) await makeTicket(alice, { title: `Ticket number ${i}` });

    const first = await listTickets(admin, q());
    expect(first).toMatchObject({ total: PAGE_SIZE + 3, page: 1, pageCount: 2 });
    expect(first.items).toHaveLength(PAGE_SIZE);

    const second = await listTickets(admin, q({ page: "2" }));
    expect(second.items).toHaveLength(3);

    const clamped = await listTickets(admin, q({ page: "99" }));
    expect(clamped.page).toBe(2);
    expect(clamped.items).toHaveLength(3);
  });

  it("returns an empty page cleanly", async () => {
    expect(await listTickets(admin, q())).toMatchObject({ items: [], total: 0, page: 1, pageCount: 1 });
  });
});

describe("updateTicket: status", () => {
  it("moves a ticket through its life and records resolvedAt", async () => {
    const t = await makeTicket(alice);
    const t1 = new Date("2026-03-02T10:00:00Z");
    const t2 = new Date("2026-03-02T11:00:00Z");

    const started = await updateTicket(agent, t.id, { status: "in_progress" }, t1);
    expect(started.status).toBe("in_progress");
    expect(started.resolvedAt).toBeNull();

    const resolved = await updateTicket(agent, t.id, { status: "resolved" }, t2);
    expect(resolved.resolvedAt?.toISOString()).toBe(t2.toISOString());

    const closed = await updateTicket(alice, t.id, { status: "closed" }, new Date("2026-03-03T10:00:00Z"));
    expect(closed.status).toBe("closed");
    // The original resolution time is kept when a resolved ticket is closed.
    expect(closed.resolvedAt?.toISOString()).toBe(t2.toISOString());
  });

  it("auto-assigns an unassigned ticket to the agent who starts work", async () => {
    const t = await makeTicket(alice);
    const updated = await updateTicket(agent, t.id, { status: "in_progress" });
    expect(updated.assigneeId).toBe(agent.id);
    const events = await listEvents(agent, t.id);
    expect(events.map((e) => e.type)).toEqual(["created", "status_changed", "assigned"]);
  });

  it("keeps an existing assignee when someone else starts work", async () => {
    const t = await makeTicket(alice);
    await updateTicket(admin, t.id, { assigneeId: otherAgent.id });
    const updated = await updateTicket(agent, t.id, { status: "in_progress" });
    expect(updated.assigneeId).toBe(otherAgent.id);
  });

  it("clears resolvedAt when a resolved ticket is reopened", async () => {
    const t = await makeTicket(alice);
    await updateTicket(agent, t.id, { status: "resolved" });
    const reopened = await updateTicket(alice, t.id, { status: "in_progress" });
    expect(reopened.resolvedAt).toBeNull();
  });

  it("rejects transitions the workflow forbids with INVALID", async () => {
    const t = await makeTicket(alice);
    await updateTicket(agent, t.id, { status: "resolved" });
    await expect(updateTicket(agent, t.id, { status: "open" })).rejects.toMatchObject({ code: "INVALID" });
  });

  it("stops customers from resolving or closing an open ticket", async () => {
    const t = await makeTicket(alice);
    await expect(updateTicket(alice, t.id, { status: "closed" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(updateTicket(alice, t.id, { status: "resolved" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("only lets an admin reopen a closed ticket", async () => {
    const t = await makeTicket(alice);
    await updateTicket(agent, t.id, { status: "closed" });
    await expect(updateTicket(agent, t.id, { status: "open" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(updateTicket(alice, t.id, { status: "open" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await updateTicket(admin, t.id, { status: "open" })).status).toBe("open");
  });

  it("hides other customers' tickets behind NOT_FOUND", async () => {
    const t = await makeTicket(alice);
    await expect(updateTicket(bob, t.id, { status: "closed" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateTicket(admin, 9999, { status: "closed" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("is a no-op, without events, when nothing actually changes", async () => {
    const t = await makeTicket(alice, { priority: "high" });
    const same = await updateTicket(agent, t.id, { priority: "high", status: "open" });
    expect(same.updatedAt.getTime()).toBe(t.updatedAt.getTime());
    expect(await listEvents(agent, t.id)).toHaveLength(1);
  });

  it("serialises concurrent updates so a transition is only recorded once", async () => {
    const t = await makeTicket(alice);
    const results = await Promise.allSettled([
      updateTicket(agent, t.id, { status: "in_progress" }),
      updateTicket(otherAgent, t.id, { status: "in_progress" }),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);

    const changes = (await listEvents(admin, t.id)).filter((e) => e.type === "status_changed");
    expect(changes).toHaveLength(1);
  });
});

describe("updateTicket: priority", () => {
  it("recalculates the SLA deadline from the creation time", async () => {
    const created = new Date("2026-03-02T09:00:00Z");
    const t = await createTicket(alice, ticketInput({ priority: "low" }), created);
    const updated = await updateTicket(agent, t.id, { priority: "urgent" }, new Date("2026-03-02T10:00:00Z"));

    expect(updated.dueAt.getTime()).toBe(created.getTime() + 4 * HOUR);
    const last = (await listEvents(agent, t.id)).at(-1);
    expect(last).toMatchObject({ type: "priority_changed", fromValue: "Low", toValue: "Urgent" });
  });

  it("is staff only", async () => {
    const t = await makeTicket(alice);
    await expect(updateTicket(alice, t.id, { priority: "urgent" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("updateTicket: assignment", () => {
  it("lets an admin assign to any staff member and unassign again", async () => {
    const t = await makeTicket(alice);
    const assigned = await updateTicket(admin, t.id, { assigneeId: agent.id });
    expect(assigned.assigneeId).toBe(agent.id);
    const cleared = await updateTicket(admin, t.id, { assigneeId: null });
    expect(cleared.assigneeId).toBeNull();

    const events = (await listEvents(admin, t.id)).filter((e) => e.type === "assigned");
    expect(events.map((e) => e.toValue)).toEqual(["Priya Nair", "Unassigned"]);
  });

  it("lets an agent take a ticket but not hand it to a colleague", async () => {
    const t = await makeTicket(alice);
    expect((await updateTicket(agent, t.id, { assigneeId: agent.id })).assigneeId).toBe(agent.id);
    await expect(updateTicket(agent, t.id, { assigneeId: otherAgent.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("only lets an agent drop their own tickets", async () => {
    const t = await makeTicket(alice);
    await updateTicket(admin, t.id, { assigneeId: otherAgent.id });
    await expect(updateTicket(agent, t.id, { assigneeId: null })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await updateTicket(otherAgent, t.id, { assigneeId: null })).assigneeId).toBeNull();
  });

  it("refuses to assign a ticket to a customer or to a user that doesn't exist", async () => {
    const t = await makeTicket(alice);
    await expect(updateTicket(admin, t.id, { assigneeId: bob.id })).rejects.toMatchObject({ code: "INVALID" });
    await expect(
      updateTicket(admin, t.id, { assigneeId: "00000000-0000-4000-8000-000000000000" }),
    ).rejects.toMatchObject({ code: "INVALID" });
  });

  it("applies several changes atomically: a rejected one rolls the rest back", async () => {
    const t = await makeTicket(alice, { priority: "low" });
    await expect(
      updateTicket(agent, t.id, { priority: "urgent", assigneeId: otherAgent.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const [row] = await db.select().from(tickets).where(eq(tickets.id, t.id));
    expect(row.priority).toBe("low");
    expect(await db.select().from(ticketEvents).where(eq(ticketEvents.ticketId, t.id))).toHaveLength(1);
  });
});

describe("comments", () => {
  it("lets the requester and staff comment publicly", async () => {
    const t = await makeTicket(alice);
    await addComment(alice, t.id, { body: "Still broken." });
    await addComment(agent, t.id, { body: "Looking now." });
    const comments = await listComments(alice, t.id);
    expect(comments.map((c) => [c.authorName, c.body])).toEqual([
      ["Alice", "Still broken."],
      ["Priya Nair", "Looking now."],
    ]);
  });

  it("keeps internal notes away from customers, in comments and in the activity log", async () => {
    const t = await makeTicket(alice);
    await addComment(alice, t.id, { body: "Public question" });
    await addComment(agent, t.id, { body: "Customer is on the old BIOS", isInternal: true });

    expect((await listComments(alice, t.id)).map((c) => c.body)).toEqual(["Public question"]);
    expect((await listComments(admin, t.id)).map((c) => c.body)).toEqual([
      "Public question",
      "Customer is on the old BIOS",
    ]);

    const customerEvents = await listEvents(alice, t.id);
    expect(customerEvents.filter((e) => e.type === "commented")).toHaveLength(1);
    const staffEvents = await listEvents(agent, t.id);
    expect(staffEvents.filter((e) => e.type === "commented")).toHaveLength(2);
  });

  it("forbids customers from adding internal notes", async () => {
    const t = await makeTicket(alice);
    await expect(addComment(alice, t.id, { body: "psst", isInternal: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("hides other customers' tickets, and closed tickets reject new comments", async () => {
    const t = await makeTicket(alice);
    await expect(addComment(bob, t.id, { body: "hello" })).rejects.toMatchObject({ code: "NOT_FOUND" });

    await updateTicket(agent, t.id, { status: "closed" });
    await expect(addComment(alice, t.id, { body: "one more thing" })).rejects.toMatchObject({ code: "INVALID" });
  });

  it("bumps updatedAt", async () => {
    const created = new Date("2026-03-02T09:00:00Z");
    const t = await makeTicket(alice, {}, created);
    const later = new Date("2026-03-02T12:00:00Z");
    await addComment(agent, t.id, { body: "On it." }, later);
    expect((await getTicket(agent, t.id)).updatedAt.toISOString()).toBe(later.toISOString());
  });
});

describe("listAssignableUsers", () => {
  it("returns admins and agents only, sorted by name", async () => {
    const names = (await listAssignableUsers()).map((u) => u.name);
    expect(names).toEqual(["Aarav Mehta", "Priya Nair", "Rahul Singh"]);
  });
});

describe("getDashboardStats", () => {
  it("is all zeros on an empty database", async () => {
    const stats = await getDashboardStats();
    expect(stats).toMatchObject({
      open: 0,
      inProgress: 0,
      resolved: 0,
      closed: 0,
      breached: 0,
      unassigned: 0,
      resolvedThisWeek: 0,
      avgResolutionHours: null,
      slaCompliance: null,
    });
    expect(stats.recentActivity).toEqual([]);
  });

  it("counts statuses, breaches and unassigned tickets", async () => {
    const now = new Date("2026-03-10T12:00:00Z");
    const ago = (h: number) => new Date(now.getTime() - h * HOUR);

    await makeTicket(alice, { priority: "urgent" }, ago(10)); // open, 6h past its 4h deadline
    await makeTicket(alice, { priority: "low" }, ago(1)); // open, fine
    const working = await makeTicket(alice, { priority: "medium" }, ago(5));
    await updateTicket(agent, working.id, { status: "in_progress" }, ago(4)); // assigned
    const closed = await makeTicket(bob, { priority: "high" }, ago(30));
    await updateTicket(agent, closed.id, { status: "closed" }, ago(29));

    const stats = await getDashboardStats(now);
    expect(stats).toMatchObject({ open: 2, inProgress: 1, resolved: 0, closed: 1, breached: 1, unassigned: 2 });
    expect(stats.activeByPriority.sort((a, b) => a.priority.localeCompare(b.priority))).toEqual([
      { priority: "low", total: 1 },
      { priority: "medium", total: 1 },
      { priority: "urgent", total: 1 },
    ]);
  });

  it("measures SLA compliance and average resolution time over the last 30 days", async () => {
    const now = new Date("2026-03-10T12:00:00Z");
    const ago = (h: number) => new Date(now.getTime() - h * HOUR);

    // Resolved after 2h with an 8h window: within SLA.
    const fast = await makeTicket(alice, { priority: "high" }, ago(50));
    await updateTicket(agent, fast.id, { status: "resolved" }, ago(48));
    // Resolved after 10h with an 8h window: missed.
    const slow = await makeTicket(alice, { priority: "high" }, ago(40));
    await updateTicket(agent, slow.id, { status: "resolved" }, ago(30));
    // Resolved long ago: outside the 30 day window.
    await updateTicket(
      agent,
      (await makeTicket(alice, { priority: "low" }, ago(24 * 60))).id,
      { status: "resolved" },
      ago(24 * 59),
    );

    const stats = await getDashboardStats(now);
    expect(stats.slaCompliance).toBe(50);
    expect(stats.avgResolutionHours).toBeCloseTo(6, 5);
    expect(stats.resolvedThisWeek).toBe(2);
  });

  it("lists the latest activity first", async () => {
    const t = await makeTicket(alice, { title: "Something is broken" });
    await addComment(agent, t.id, { body: "Checking." });
    const { recentActivity } = await getDashboardStats();
    expect(recentActivity[0]).toMatchObject({ type: "commented", ticketId: t.id, actorName: "Priya Nair" });
    expect(recentActivity.at(-1)).toMatchObject({ type: "created" });
  });
});

describe("getTicketTrend", () => {
  const now = new Date("2026-12-02T09:00:00Z");
  const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * HOUR);

  it("counts tickets created and resolved per day and zero-fills the rest", async () => {
    await makeTicket(alice, {}, daysAgo(0));
    await makeTicket(alice, {}, daysAgo(0));
    const older = await makeTicket(alice, {}, daysAgo(3));
    await updateTicket(agent, older.id, { status: "in_progress" }, daysAgo(2));
    await updateTicket(agent, older.id, { status: "resolved" }, daysAgo(1));
    await makeTicket(alice, {}, daysAgo(40)); // outside the 14-day window

    const trend = await getTicketTrend(now, 14);
    expect(trend).toHaveLength(14);
    const byDate = Object.fromEntries(trend.map((d) => [d.date, d]));
    expect(byDate["2026-12-02"].created).toBe(2);
    expect(byDate["2026-11-29"].created).toBe(1);
    expect(byDate["2026-12-01"].resolved).toBe(1);
    expect(trend.reduce((sum, d) => sum + d.created, 0)).toBe(3);
  });
});
