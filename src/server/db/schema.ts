import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
  varchar,
  vector,
} from "drizzle-orm/pg-core";
import {
  CATEGORIES,
  EMBEDDING_DIMENSIONS,
  EVENT_TYPES,
  PRIORITIES,
  ROLES,
  STATUSES,
} from "../../lib/constants";

export const roleEnum = pgEnum("role", ROLES);
export const statusEnum = pgEnum("ticket_status", STATUSES);
export const priorityEnum = pgEnum("ticket_priority", PRIORITIES);
export const categoryEnum = pgEnum("ticket_category", CATEGORIES);
export const eventTypeEnum = pgEnum("ticket_event_type", EVENT_TYPES);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 80 }).notNull(),
  email: varchar("email", { length: 160 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull().default("customer"),
  createdAt: createdAt(),
});

export const tickets = pgTable(
  "tickets",
  {
    id: serial("id").primaryKey(),
    title: varchar("title", { length: 140 }).notNull(),
    description: text("description").notNull(),
    status: statusEnum("status").notNull().default("open"),
    priority: priorityEnum("priority").notNull().default("medium"),
    category: categoryEnum("category").notNull().default("other"),
    requesterId: uuid("requester_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("tickets_status_idx").on(t.status),
    index("tickets_requester_idx").on(t.requesterId),
    index("tickets_assignee_idx").on(t.assigneeId),
    index("tickets_due_at_idx").on(t.dueAt),
  ],
);

export const comments = pgTable(
  "comments",
  {
    id: serial("id").primaryKey(),
    ticketId: integer("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    isInternal: boolean("is_internal").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("comments_ticket_idx").on(t.ticketId)],
);

export const ticketEvents = pgTable(
  "ticket_events",
  {
    id: serial("id").primaryKey(),
    ticketId: integer("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: eventTypeEnum("type").notNull(),
    fromValue: varchar("from_value", { length: 80 }),
    toValue: varchar("to_value", { length: 80 }),
    createdAt: createdAt(),
  },
  (t) => [index("ticket_events_ticket_idx").on(t.ticketId)],
);

/**
 * AI data for a ticket, kept apart from `tickets` so the main queries never carry a 1536-float
 * vector. `embedding` powers similar-ticket search (cosine distance, HNSW index).
 */
export const ticketAi = pgTable(
  "ticket_ai",
  {
    ticketId: integer("ticket_id")
      .primaryKey()
      .references(() => tickets.id, { onDelete: "cascade" }),
    summary: text("summary"),
    summaryModel: varchar("summary_model", { length: 80 }),
    summarizedAt: timestamp("summarized_at", { withTimezone: true }),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }),
    embeddingModel: varchar("embedding_model", { length: 80 }),
    embeddedAt: timestamp("embedded_at", { withTimezone: true }),
  },
  (t) => [index("ticket_ai_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops"))],
);

/** Failed sign-ins, kept per email (known or not, so the lockout reveals nothing about which accounts exist). */
export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: serial("id").primaryKey(),
    email: varchar("email", { length: 160 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("login_attempts_email_created_idx").on(t.email, t.createdAt)],
);

export type User = typeof users.$inferSelect;
export type Ticket = typeof tickets.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type TicketEvent = typeof ticketEvents.$inferSelect;
