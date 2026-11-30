import type { Metadata } from "next";
import Link from "next/link";
import { PriorityBadge, SlaBadge, StatusBadge } from "@/components/badges";
import { Pagination } from "@/components/pagination";
import { TicketFilters } from "@/components/ticket-filters";
import { CATEGORY_LABELS } from "@/lib/constants";
import { formatDateTime, ticketKey } from "@/lib/format";
import { isStaff } from "@/lib/permissions";
import { parseTicketQuery } from "@/lib/validation";
import { requireUser } from "@/server/auth";
import { listTickets } from "@/server/services/tickets";

export const metadata: Metadata = { title: "Tickets" };

export default async function TicketsPage({ searchParams }: PageProps<"/tickets">) {
  const user = await requireUser();
  const params = await searchParams;
  const query = parseTicketQuery(params);
  const staff = isStaff(user.role);
  const { items, total, page, pageCount, pageSize } = await listTickets(user, query);
  const now = new Date();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{staff ? "All tickets" : "My tickets"}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {staff ? "Every request raised across the organisation." : "Requests you have raised with IT support."}
          </p>
        </div>
        <Link
          href="/tickets/new"
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-500"
        >
          New ticket
        </Link>
      </div>

      <TicketFilters showAssignee={staff} />

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="px-4 py-3">Ticket</th>
              <th scope="col" className="px-4 py-3">Status</th>
              <th scope="col" className="px-4 py-3">Priority</th>
              <th scope="col" className="px-4 py-3">SLA</th>
              {staff ? <th scope="col" className="px-4 py-3">Requester</th> : null}
              <th scope="col" className="px-4 py-3">Assignee</th>
              <th scope="col" className="px-4 py-3">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50">
                <td className="max-w-sm px-4 py-3">
                  <Link href={`/tickets/${t.id}`} className="font-medium text-slate-900 hover:text-indigo-600">
                    <span className="mr-2 font-mono text-xs text-slate-400">{ticketKey(t.id)}</span>
                    {t.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-slate-500">{CATEGORY_LABELS[t.category]}</p>
                </td>
                <td className="px-4 py-3"><StatusBadge status={t.status} /></td>
                <td className="px-4 py-3"><PriorityBadge priority={t.priority} /></td>
                <td className="px-4 py-3"><SlaBadge {...t} now={now} /></td>
                {staff ? <td className="px-4 py-3 text-slate-600">{t.requesterName}</td> : null}
                <td className="px-4 py-3 text-slate-600">{t.assigneeName ?? <span className="text-slate-400">Unassigned</span>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-500">{formatDateTime(t.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="font-medium">No tickets found</p>
            <p className="mt-1 text-sm text-slate-500">Try a different search or clear the filters.</p>
          </div>
        ) : null}
      </div>

      <Pagination page={page} pageCount={pageCount} total={total} pageSize={pageSize} searchParams={params} />
    </div>
  );
}
