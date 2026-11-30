import type { Priority, TicketStatus } from "./constants";

/** Response window per priority, in hours. */
export const SLA_HOURS: Record<Priority, number> = {
  urgent: 4,
  high: 8,
  medium: 24,
  low: 72,
};

const HOUR = 60 * 60 * 1000;
const AT_RISK_THRESHOLD = 0.25;

export type SlaState = "on_track" | "at_risk" | "breached" | "met" | "missed";

export function computeDueAt(createdAt: Date, priority: Priority): Date {
  return new Date(createdAt.getTime() + SLA_HOURS[priority] * HOUR);
}

type SlaInput = {
  status: TicketStatus;
  createdAt: Date;
  dueAt: Date;
  resolvedAt: Date | null;
};

export function getSlaState(ticket: SlaInput, now: Date = new Date()): SlaState {
  const isDone = ticket.status === "resolved" || ticket.status === "closed";

  if (isDone) {
    const finishedAt = ticket.resolvedAt ?? now;
    return finishedAt.getTime() <= ticket.dueAt.getTime() ? "met" : "missed";
  }

  const remaining = ticket.dueAt.getTime() - now.getTime();
  if (remaining < 0) return "breached";

  const window = ticket.dueAt.getTime() - ticket.createdAt.getTime();
  if (window > 0 && remaining / window <= AT_RISK_THRESHOLD) return "at_risk";

  return "on_track";
}

/** "3h 20m left" or "1d 2h overdue". */
export function describeTimeLeft(dueAt: Date, now: Date = new Date()): string {
  const diff = dueAt.getTime() - now.getTime();
  const abs = Math.abs(diff);
  const minutes = Math.floor(abs / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;

  let text: string;
  if (days > 0) text = `${days}d ${hours}h`;
  else if (hours > 0) text = `${hours}h ${mins}m`;
  else text = `${mins}m`;

  return diff >= 0 ? `${text} left` : `${text} overdue`;
}
