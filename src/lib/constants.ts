export const ROLES = ["admin", "agent", "customer"] as const;
export const STATUSES = ["open", "in_progress", "resolved", "closed"] as const;
export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const CATEGORIES = ["hardware", "software", "network", "access", "other"] as const;
export const EVENT_TYPES = [
  "created",
  "status_changed",
  "priority_changed",
  "assigned",
  "commented",
] as const;

export type Role = (typeof ROLES)[number];
export type TicketStatus = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type Category = (typeof CATEGORIES)[number];
export type EventType = (typeof EVENT_TYPES)[number];

export const STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export const CATEGORY_LABELS: Record<Category, string> = {
  hardware: "Hardware",
  software: "Software",
  network: "Network",
  access: "Access request",
  other: "Other",
};

export const PAGE_SIZE = 10;

/** Output size of OpenAI's text-embedding-3-small, the default embedding model. */
export const EMBEDDING_DIMENSIONS = 1536;
/** Similar-ticket suggestions need at least this cosine similarity (0 to 1) to be shown. */
export const MIN_SIMILARITY = 0.35;
export const SIMILAR_TICKET_LIMIT = 5;

/** Sign-in is blocked for an email after this many failed attempts within the window. */
export const LOGIN_MAX_ATTEMPTS = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
