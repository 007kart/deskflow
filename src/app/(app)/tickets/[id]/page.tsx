import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PriorityBadge, SlaBadge, StatusBadge } from "@/components/badges";
import { CATEGORY_LABELS, STATUSES } from "@/lib/constants";
import { formatDateTime, initials, ticketKey } from "@/lib/format";
import {
  canAssign,
  canChangePriority,
  canChangeStatus,
  canSeeInternalNotes,
  canUseAiAssist,
  isStaff,
} from "@/lib/permissions";
import { requireUser } from "@/server/auth";
import { ServiceError } from "@/server/errors";
import {
  getTicket,
  listAssignableUsers,
  listComments,
  listEvents,
} from "@/server/services/tickets";
import { findSimilarTickets, getSummary, isAiConfigured } from "@/server/services/ai";
import { CommentForm } from "./comment-form";
import { SummaryPanel } from "./summary-panel";
import { TicketControls } from "./ticket-controls";

export async function generateMetadata({ params }: PageProps<"/tickets/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: /^\d+$/.test(id) ? ticketKey(Number(id)) : "Ticket" };
}

const EVENT_TEXT: Record<string, (from: string | null, to: string | null) => string> = {
  created: (_f, to) => `opened the ticket with ${to?.toLowerCase()} priority`,
  status_changed: (f, t) => `changed status from ${f} to ${t}`,
  priority_changed: (f, t) => `changed priority from ${f} to ${t}`,
  assigned: (_f, t) => (t === "Unassigned" ? "unassigned the ticket" : `assigned the ticket to ${t}`),
  commented: (_f, t) => (t === "internal" ? "added an internal note" : "commented"),
};

export default async function TicketPage({ params }: PageProps<"/tickets/[id]">) {
  const user = await requireUser();
  const { id: rawId } = await params;
  if (!/^\d+$/.test(rawId)) notFound();
  const id = Number(rawId);

  let ticket: Awaited<ReturnType<typeof getTicket>>;
  try {
    ticket = await getTicket(user, id);
  } catch (err) {
    if (err instanceof ServiceError && err.code === "NOT_FOUND") notFound();
    throw err;
  }

  const staff = isStaff(user.role);
  const showAi = canUseAiAssist(user);
  const aiOn = isAiConfigured();
  const [comments, events, assignable, summary, similar] = await Promise.all([
    listComments(user, id),
    listEvents(user, id),
    staff ? listAssignableUsers() : Promise.resolve([]),
    showAi ? getSummary(user, id) : Promise.resolve(null),
    showAi ? findSimilarTickets(user, id) : Promise.resolve(null),
  ]);

  const statusOptions = STATUSES.filter((s) => s !== ticket.status && canChangeStatus(user, ticket, s));
  const assigneeOptions = staff ? assignable.filter((u) => canAssign(user, ticket, u.id)) : [];
  // Keep the current assignee selectable so saving other changes never reassigns by accident.
  if (staff && ticket.assigneeId && !assigneeOptions.some((u) => u.id === ticket.assigneeId)) {
    assigneeOptions.unshift({ id: ticket.assigneeId, name: ticket.assigneeName ?? "Current assignee" });
  }
  const canEditAssignee = staff && (assigneeOptions.length > 0 || canAssign(user, ticket, null));

  return (
    <div className="space-y-6">
      <div>
        <Link href="/tickets" className="text-sm text-slate-500 hover:text-slate-900">
          ← Back to tickets
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            <span className="mr-2 font-mono text-base text-slate-400">{ticketKey(ticket.id)}</span>
            {ticket.title}
          </h1>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <StatusBadge status={ticket.status} />
          <PriorityBadge priority={ticket.priority} />
          <SlaBadge {...ticket} />
          <span className="text-sm text-slate-500">{CATEGORY_LABELS[ticket.category]}</span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-500">Description</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{ticket.description}</p>
          </section>

          {showAi ? (
            <section
              className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-6 shadow-sm"
              aria-labelledby="ai-summary-heading"
            >
              <h2 id="ai-summary-heading" className="mb-3 text-sm font-semibold text-indigo-900">
                AI summary
              </h2>
              <SummaryPanel
                ticketId={ticket.id}
                summary={summary?.summary ?? null}
                summarizedAt={summary?.summarizedAt ?? null}
                enabled={aiOn}
              />
            </section>
          ) : null}

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm" aria-labelledby="conversation">
            <h2 id="conversation" className="text-sm font-semibold text-slate-500">
              Conversation
            </h2>
            {comments.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No comments yet.</p>
            ) : (
              <ul className="mt-4 space-y-4">
                {comments.map((c) => (
                  <li
                    key={c.id}
                    data-internal={c.isInternal}
                    className={
                      c.isInternal
                        ? "rounded-lg border border-amber-200 bg-amber-50 p-3"
                        : "rounded-lg border border-slate-100 bg-slate-50 p-3"
                    }
                  >
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-semibold text-indigo-700">
                        {initials(c.authorName)}
                      </span>
                      <span className="font-medium text-slate-700">{c.authorName}</span>
                      <span>{formatDateTime(c.createdAt)}</span>
                      {c.isInternal ? (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">Internal note</span>
                      ) : null}
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm">{c.body}</p>
                  </li>
                ))}
              </ul>
            )}
            {ticket.status === "closed" ? (
              <p className="mt-4 text-sm text-slate-500">This ticket is closed, so new comments are disabled.</p>
            ) : (
              <div className="mt-6 border-t border-slate-100 pt-4">
                <CommentForm ticketId={ticket.id} canAddInternal={canSeeInternalNotes(user)} />
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-500">Details</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div>
                <dt className="text-slate-500">Requester</dt>
                <dd className="font-medium">{ticket.requesterName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Assignee</dt>
                <dd className="font-medium">{ticket.assigneeName ?? "Unassigned"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Created</dt>
                <dd>{formatDateTime(ticket.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Response due</dt>
                <dd>{formatDateTime(ticket.dueAt)}</dd>
              </div>
              {ticket.resolvedAt ? (
                <div>
                  <dt className="text-slate-500">Resolved</dt>
                  <dd>{formatDateTime(ticket.resolvedAt)}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-slate-500">Manage</h2>
            <TicketControls
              ticketId={ticket.id}
              status={ticket.status}
              statusOptions={statusOptions}
              priority={ticket.priority}
              canChangePriority={canChangePriority(user)}
              assigneeId={ticket.assigneeId}
              assigneeOptions={canEditAssignee ? assigneeOptions : null}
              canUnassign={canAssign(user, ticket, null)}
            />
            {statusOptions.length === 0 && !canChangePriority(user) && !canEditAssignee ? (
              <p className="text-sm text-slate-500">No actions available right now.</p>
            ) : null}
          </section>

          {showAi && similar && (similar.indexed || aiOn) ? (
            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm" aria-labelledby="similar">
              <h2 id="similar" className="text-sm font-semibold text-slate-500">
                Similar tickets
              </h2>
              {!similar.indexed ? (
                <p className="mt-3 text-sm text-slate-500">This ticket hasn&apos;t been indexed yet.</p>
              ) : similar.items.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">No similar tickets found.</p>
              ) : (
                <ul className="mt-3 space-y-3 text-sm" data-testid="similar-tickets">
                  {similar.items.map((t) => (
                    <li key={t.id}>
                      <Link href={`/tickets/${t.id}`} className="font-medium text-indigo-700 hover:underline">
                        <span className="mr-1 font-mono text-xs text-slate-400">{ticketKey(t.id)}</span>
                        {t.title}
                      </Link>
                      <p className="text-xs text-slate-400">{Math.round(t.similarity * 100)}% match</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm" aria-labelledby="activity">
            <h2 id="activity" className="text-sm font-semibold text-slate-500">
              Activity
            </h2>
            <ol className="mt-3 space-y-3 text-sm">
              {events.map((e) => (
                <li key={e.id}>
                  <p>
                    <span className="font-medium">{e.actorName}</span> {EVENT_TEXT[e.type]?.(e.fromValue, e.toValue)}
                  </p>
                  <p className="text-xs text-slate-400">{formatDateTime(e.createdAt)}</p>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
