import clsx from "clsx";
import { PRIORITY_LABELS, STATUS_LABELS, type Priority, type TicketStatus } from "@/lib/constants";
import { describeTimeLeft, getSlaState, type SlaState } from "@/lib/sla";

const base = "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap";

const STATUS_STYLES: Record<TicketStatus, string> = {
  open: "bg-sky-50 text-sky-700 ring-sky-200",
  in_progress: "bg-amber-50 text-amber-800 ring-amber-200",
  resolved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  closed: "bg-slate-100 text-slate-600 ring-slate-200",
};

const PRIORITY_STYLES: Record<Priority, string> = {
  low: "bg-slate-50 text-slate-600 ring-slate-200",
  medium: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  high: "bg-orange-50 text-orange-700 ring-orange-200",
  urgent: "bg-red-50 text-red-700 ring-red-200",
};

const SLA_STYLES: Record<SlaState, string> = {
  on_track: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  at_risk: "bg-amber-50 text-amber-800 ring-amber-200",
  breached: "bg-red-50 text-red-700 ring-red-200",
  met: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  missed: "bg-red-50 text-red-700 ring-red-200",
};

export function StatusBadge({ status }: { status: TicketStatus }) {
  return <span className={clsx(base, STATUS_STYLES[status])}>{STATUS_LABELS[status]}</span>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <span className={clsx(base, PRIORITY_STYLES[priority])}>{PRIORITY_LABELS[priority]}</span>;
}

type SlaBadgeProps = {
  status: TicketStatus;
  createdAt: Date;
  dueAt: Date;
  resolvedAt: Date | null;
  now?: Date;
};

export function SlaBadge({ now = new Date(), ...ticket }: SlaBadgeProps) {
  const state = getSlaState(ticket, now);
  const label =
    state === "met" ? "SLA met" : state === "missed" ? "SLA missed" : describeTimeLeft(ticket.dueAt, now);

  return (
    <span className={clsx(base, SLA_STYLES[state])} data-sla={state}>
      {label}
    </span>
  );
}
