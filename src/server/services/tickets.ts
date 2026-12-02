import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { PAGE_SIZE, STATUS_LABELS, PRIORITY_LABELS, type TicketStatus } from "@/lib/constants";
import {
  canAssign,
  canChangePriority,
  canChangeStatus,
  canSeeInternalNotes,
  canViewTicket,
  isStaff,
  type Viewer,
} from "@/lib/permissions";
import { computeDueAt } from "@/lib/sla";
import { buildDailySeries } from "@/lib/trend";
import type { CommentInput, CreateTicketInput, TicketQuery, UpdateTicketInput } from "@/lib/validation";
import { canTransition } from "@/lib/workflow";
import { db } from "../db";
import { comments, ticketEvents, tickets, users, type Ticket } from "../db/schema";
import { ServiceError } from "../errors";

const requester = alias(users, "requester");
const assignee = alias(users, "assignee");

const ACTIVE: TicketStatus[] = ["open", "in_progress"];

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

function buildFilters(viewer: Viewer, query: TicketQuery): SQL | undefined {
  const filters: (SQL | undefined)[] = [];

  if (!isStaff(viewer.role)) filters.push(eq(tickets.requesterId, viewer.id));

  if (query.q) {
    const keyMatch = query.q.match(/^DF-?0*(\d+)$/i);
    if (keyMatch) {
      filters.push(eq(tickets.id, Number(keyMatch[1])));
    } else {
      const pattern = `%${escapeLike(query.q)}%`;
      filters.push(or(ilike(tickets.title, pattern), ilike(tickets.description, pattern)));
    }
  }

  if (query.status) filters.push(eq(tickets.status, query.status));
  if (query.priority) filters.push(eq(tickets.priority, query.priority));
  if (query.assignee === "me") filters.push(eq(tickets.assigneeId, viewer.id));
  if (query.assignee === "unassigned") filters.push(isNull(tickets.assigneeId));

  return and(...filters);
}

const ORDER_BY = {
  newest: [desc(tickets.createdAt)],
  oldest: [asc(tickets.createdAt)],
  due: [asc(tickets.dueAt)],
} as const;

export async function listTickets(viewer: Viewer, query: TicketQuery) {
  const where = buildFilters(viewer, query);

  const [{ total }] = await db.select({ total: count() }).from(tickets).where(where);
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(query.page, pageCount);

  const items = await db
    .select({
      id: tickets.id,
      title: tickets.title,
      status: tickets.status,
      priority: tickets.priority,
      category: tickets.category,
      createdAt: tickets.createdAt,
      dueAt: tickets.dueAt,
      resolvedAt: tickets.resolvedAt,
      assigneeId: tickets.assigneeId,
      requesterName: requester.name,
      assigneeName: assignee.name,
    })
    .from(tickets)
    .innerJoin(requester, eq(requester.id, tickets.requesterId))
    .leftJoin(assignee, eq(assignee.id, tickets.assigneeId))
    .where(where)
    .orderBy(...ORDER_BY[query.sort], desc(tickets.id))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  return { items, total, page, pageCount, pageSize: PAGE_SIZE };
}

export type TicketListItem = Awaited<ReturnType<typeof listTickets>>["items"][number];

export async function getTicket(viewer: Viewer, id: number) {
  const [row] = await db
    .select({
      ticket: tickets,
      requesterName: requester.name,
      requesterEmail: requester.email,
      assigneeName: assignee.name,
    })
    .from(tickets)
    .innerJoin(requester, eq(requester.id, tickets.requesterId))
    .leftJoin(assignee, eq(assignee.id, tickets.assigneeId))
    .where(eq(tickets.id, id))
    .limit(1);

  // Respond with "not found" rather than "forbidden" so ticket ids can't be probed.
  if (!row || !canViewTicket(viewer, row.ticket)) {
    throw new ServiceError("NOT_FOUND", "Ticket not found.");
  }

  return { ...row.ticket, requesterName: row.requesterName, requesterEmail: row.requesterEmail, assigneeName: row.assigneeName };
}

export async function createTicket(viewer: Viewer, input: CreateTicketInput, now = new Date()) {
  return db.transaction(async (tx) => {
    const [ticket] = await tx
      .insert(tickets)
      .values({
        ...input,
        requesterId: viewer.id,
        dueAt: computeDueAt(now, input.priority),
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await tx.insert(ticketEvents).values({
      ticketId: ticket.id,
      actorId: viewer.id,
      type: "created",
      toValue: PRIORITY_LABELS[input.priority],
      createdAt: now,
    });

    return ticket;
  });
}

export async function updateTicket(
  viewer: Viewer,
  id: number,
  changes: UpdateTicketInput,
  now = new Date(),
): Promise<Ticket> {
  return db.transaction(async (tx) => {
    const [ticket] = await tx.select().from(tickets).where(eq(tickets.id, id)).for("update");
    if (!ticket || !canViewTicket(viewer, ticket)) {
      throw new ServiceError("NOT_FOUND", "Ticket not found.");
    }

    const patch: Partial<typeof tickets.$inferInsert> = {};
    const events: (typeof ticketEvents.$inferInsert)[] = [];
    const event = (e: Omit<typeof ticketEvents.$inferInsert, "ticketId" | "actorId" | "createdAt">) =>
      events.push({ ...e, ticketId: id, actorId: viewer.id, createdAt: now });

    let nextAssignee = changes.assigneeId;

    if (changes.status && changes.status !== ticket.status) {
      if (!canTransition(ticket.status, changes.status)) {
        throw new ServiceError(
          "INVALID",
          `A ticket can't move from ${STATUS_LABELS[ticket.status]} to ${STATUS_LABELS[changes.status]}.`,
        );
      }
      if (!canChangeStatus(viewer, ticket, changes.status)) {
        throw new ServiceError("FORBIDDEN", "You can't change the status of this ticket.");
      }

      patch.status = changes.status;
      const done = changes.status === "resolved" || changes.status === "closed";
      if (done && !ticket.resolvedAt) patch.resolvedAt = now;
      if (!done) patch.resolvedAt = null;
      event({ type: "status_changed", fromValue: STATUS_LABELS[ticket.status], toValue: STATUS_LABELS[changes.status] });

      // Picking up an unassigned ticket assigns it to whoever started work on it.
      if (changes.status === "in_progress" && !ticket.assigneeId && nextAssignee === undefined && isStaff(viewer.role)) {
        nextAssignee = viewer.id;
      }
    }

    if (changes.priority && changes.priority !== ticket.priority) {
      if (!canChangePriority(viewer)) {
        throw new ServiceError("FORBIDDEN", "You can't change the priority of this ticket.");
      }
      patch.priority = changes.priority;
      patch.dueAt = computeDueAt(ticket.createdAt, changes.priority);
      event({ type: "priority_changed", fromValue: PRIORITY_LABELS[ticket.priority], toValue: PRIORITY_LABELS[changes.priority] });
    }

    if (nextAssignee !== undefined && nextAssignee !== ticket.assigneeId) {
      if (!canAssign(viewer, ticket, nextAssignee)) {
        throw new ServiceError("FORBIDDEN", "You can't assign this ticket to that person.");
      }

      let assigneeName = "Unassigned";
      if (nextAssignee) {
        const [target] = await tx
          .select({ name: users.name, role: users.role })
          .from(users)
          .where(eq(users.id, nextAssignee))
          .limit(1);
        if (!target || !isStaff(target.role)) {
          throw new ServiceError("INVALID", "Tickets can only be assigned to agents or admins.");
        }
        assigneeName = target.name;
      }

      patch.assigneeId = nextAssignee;
      event({ type: "assigned", toValue: assigneeName });
    }

    if (events.length === 0) return ticket;

    const [updated] = await tx
      .update(tickets)
      .set({ ...patch, updatedAt: now })
      .where(eq(tickets.id, id))
      .returning();
    await tx.insert(ticketEvents).values(events);

    return updated;
  });
}

export async function addComment(viewer: Viewer, ticketId: number, input: CommentInput, now = new Date()) {
  const ticket = await getTicket(viewer, ticketId);
  const isInternal = input.isInternal ?? false;

  if (isInternal && !canSeeInternalNotes(viewer)) {
    throw new ServiceError("FORBIDDEN", "Only support staff can add internal notes.");
  }
  if (ticket.status === "closed") {
    throw new ServiceError("INVALID", "This ticket is closed. Reopen it to add a comment.");
  }

  return db.transaction(async (tx) => {
    const [comment] = await tx
      .insert(comments)
      .values({ ticketId, authorId: viewer.id, body: input.body, isInternal, createdAt: now })
      .returning();
    await tx.insert(ticketEvents).values({
      ticketId,
      actorId: viewer.id,
      type: "commented",
      toValue: isInternal ? "internal" : "public",
      createdAt: now,
    });
    await tx.update(tickets).set({ updatedAt: now }).where(eq(tickets.id, ticketId));
    return comment;
  });
}

export async function listComments(viewer: Viewer, ticketId: number) {
  const where = canSeeInternalNotes(viewer)
    ? eq(comments.ticketId, ticketId)
    : and(eq(comments.ticketId, ticketId), eq(comments.isInternal, false));

  return db
    .select({
      id: comments.id,
      body: comments.body,
      isInternal: comments.isInternal,
      createdAt: comments.createdAt,
      authorName: users.name,
      authorRole: users.role,
    })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .where(where)
    .orderBy(asc(comments.createdAt), asc(comments.id));
}

export async function listEvents(viewer: Viewer, ticketId: number) {
  const rows = await db
    .select({
      id: ticketEvents.id,
      type: ticketEvents.type,
      fromValue: ticketEvents.fromValue,
      toValue: ticketEvents.toValue,
      createdAt: ticketEvents.createdAt,
      actorName: users.name,
    })
    .from(ticketEvents)
    .innerJoin(users, eq(users.id, ticketEvents.actorId))
    .where(eq(ticketEvents.ticketId, ticketId))
    .orderBy(asc(ticketEvents.createdAt), asc(ticketEvents.id));

  if (canSeeInternalNotes(viewer)) return rows;
  return rows.filter((e) => !(e.type === "commented" && e.toValue === "internal"));
}

export async function listAssignableUsers() {
  return db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.role, ["admin", "agent"]))
    .orderBy(asc(users.name));
}

export async function getDashboardStats(now = new Date()) {
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const active = inArray(tickets.status, ACTIVE);

  const [byStatus, activeByPriority, [counts], [resolution], recentActivity] = await Promise.all([
    db.select({ status: tickets.status, total: count() }).from(tickets).groupBy(tickets.status),
    db
      .select({ priority: tickets.priority, total: count() })
      .from(tickets)
      .where(active)
      .groupBy(tickets.priority),
    db
      .select({
        breached: sql<number>`count(*) filter (where ${active} and ${lt(tickets.dueAt, now)})`.mapWith(Number),
        unassigned: sql<number>`count(*) filter (where ${active} and ${isNull(tickets.assigneeId)})`.mapWith(Number),
        resolvedThisWeek: sql<number>`count(*) filter (where ${gte(tickets.resolvedAt, weekAgo)})`.mapWith(Number),
      })
      .from(tickets),
    db
      .select({
        resolved: count(),
        withinSla: sql<number>`count(*) filter (where ${tickets.resolvedAt} <= ${tickets.dueAt})`.mapWith(Number),
        avgHours: sql<number | null>`avg(extract(epoch from (${tickets.resolvedAt} - ${tickets.createdAt})) / 3600)`.mapWith(
          (v) => (v === null ? null : Number(v)),
        ),
      })
      .from(tickets)
      .where(gte(tickets.resolvedAt, monthAgo)),
    db
      .select({
        id: ticketEvents.id,
        type: ticketEvents.type,
        toValue: ticketEvents.toValue,
        createdAt: ticketEvents.createdAt,
        actorName: users.name,
        ticketId: tickets.id,
        ticketTitle: tickets.title,
      })
      .from(ticketEvents)
      .innerJoin(users, eq(users.id, ticketEvents.actorId))
      .innerJoin(tickets, eq(tickets.id, ticketEvents.ticketId))
      .orderBy(desc(ticketEvents.createdAt), desc(ticketEvents.id))
      .limit(8),
  ]);

  const statusCount = (s: TicketStatus) => byStatus.find((r) => r.status === s)?.total ?? 0;

  return {
    open: statusCount("open"),
    inProgress: statusCount("in_progress"),
    resolved: statusCount("resolved"),
    closed: statusCount("closed"),
    breached: counts.breached,
    unassigned: counts.unassigned,
    resolvedThisWeek: counts.resolvedThisWeek,
    avgResolutionHours: resolution.avgHours,
    slaCompliance: resolution.resolved > 0 ? Math.round((resolution.withinSla / resolution.resolved) * 100) : null,
    activeByPriority,
    recentActivity,
  };
}

/** Tickets created and resolved per day over the last `days` days (zero-filled). */
export async function getTicketTrend(now = new Date(), days = 14) {
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const day = (column: typeof tickets.createdAt | typeof tickets.resolvedAt) =>
    sql<string>`to_char(${column} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`;

  const [created, resolved] = await Promise.all([
    db
      .select({ date: day(tickets.createdAt), total: count() })
      .from(tickets)
      .where(and(gte(tickets.createdAt, since), lt(tickets.createdAt, new Date(now.getTime() + 1))))
      .groupBy(day(tickets.createdAt)),
    db
      .select({ date: day(tickets.resolvedAt), total: count() })
      .from(tickets)
      .where(and(gte(tickets.resolvedAt, since), lt(tickets.resolvedAt, new Date(now.getTime() + 1))))
      .groupBy(day(tickets.resolvedAt)),
  ]);

  return buildDailySeries(created, resolved, now, days);
}
