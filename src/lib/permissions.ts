import type { Role, TicketStatus } from "./constants";
import { canTransition } from "./workflow";

export type Viewer = { id: string; role: Role };

type TicketAccess = {
  requesterId: string;
  assigneeId: string | null;
  status: TicketStatus;
};

export function isStaff(role: Role): boolean {
  return role === "admin" || role === "agent";
}

export function canViewTicket(viewer: Viewer, ticket: TicketAccess): boolean {
  return isStaff(viewer.role) || ticket.requesterId === viewer.id;
}

/**
 * Staff can move a ticket along any valid transition, except that only an
 * admin can reopen a closed ticket. Requesters can only respond to a resolved
 * ticket: confirm it (close) or say the problem is still there (reopen).
 */
export function canChangeStatus(
  viewer: Viewer,
  ticket: TicketAccess,
  to: TicketStatus,
): boolean {
  if (!canTransition(ticket.status, to)) return false;

  if (ticket.status === "closed") return viewer.role === "admin";
  if (isStaff(viewer.role)) return true;

  return (
    ticket.requesterId === viewer.id &&
    ticket.status === "resolved" &&
    (to === "closed" || to === "in_progress")
  );
}

export function canChangePriority(viewer: Viewer): boolean {
  return isStaff(viewer.role);
}

/** Admins assign anyone; agents can only pick up or drop a ticket themselves. */
export function canAssign(
  viewer: Viewer,
  ticket: TicketAccess,
  assigneeId: string | null,
): boolean {
  if (viewer.role === "admin") return true;
  if (viewer.role !== "agent") return false;

  if (assigneeId === viewer.id) return true;
  return assigneeId === null && ticket.assigneeId === viewer.id;
}

export function canSeeInternalNotes(viewer: Viewer): boolean {
  return isStaff(viewer.role);
}

/** AI summaries read internal notes and similar-ticket search spans every ticket, so both are staff only. */
export function canUseAiAssist(viewer: Viewer): boolean {
  return isStaff(viewer.role);
}
