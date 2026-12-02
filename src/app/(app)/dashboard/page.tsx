import type { Metadata } from "next";
import Link from "next/link";
import { PRIORITIES, PRIORITY_LABELS } from "@/lib/constants";
import { formatDateTime, ticketKey } from "@/lib/format";
import { requireStaff } from "@/server/auth";
import { TrendChart } from "@/components/trend-chart";
import { getDashboardStats, getTicketTrend } from "@/server/services/tickets";

export const metadata: Metadata = { title: "Dashboard" };

const ACTIVITY_TEXT: Record<string, (to: string | null) => string> = {
  created: () => "opened",
  status_changed: (to) => `moved to ${to}`,
  priority_changed: (to) => `set priority to ${to}`,
  assigned: (to) => (to === "Unassigned" ? "unassigned" : `assigned to ${to}`),
  commented: (to) => (to === "internal" ? "added an internal note on" : "commented on"),
};

function Kpi({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: "danger" }) {
  return (
    <div data-kpi={label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-500">{label}</p>
      <p data-testid="kpi-value" className={`mt-1 text-3xl font-semibold tracking-tight ${tone === "danger" && Number(value) > 0 ? "text-red-600" : ""}`}>
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

export default async function DashboardPage() {
  await requireStaff();
  const [stats, trend] = await Promise.all([getDashboardStats(), getTicketTrend()]);
  const maxPriority = Math.max(1, ...stats.activeByPriority.map((p) => p.total));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">Live view of the support queue and SLA performance.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Open" value={stats.open} />
        <Kpi label="In progress" value={stats.inProgress} />
        <Kpi label="SLA breached" value={stats.breached} hint="Active tickets past their deadline" tone="danger" />
        <Kpi label="Unassigned" value={stats.unassigned} hint="Active tickets nobody owns yet" />
        <Kpi label="Resolved this week" value={stats.resolvedThisWeek} />
        <Kpi
          label="SLA compliance"
          value={stats.slaCompliance === null ? "—" : `${stats.slaCompliance}%`}
          hint="Resolved within deadline, last 30 days"
        />
        <Kpi
          label="Avg. resolution time"
          value={stats.avgResolutionHours === null ? "—" : `${stats.avgResolutionHours.toFixed(1)}h`}
          hint="Tickets resolved in the last 30 days"
        />
        <Kpi label="Closed" value={stats.closed} />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm" aria-labelledby="trend">
        <h2 id="trend" className="mb-4 text-sm font-semibold text-slate-500">
          Tickets over the last 14 days
        </h2>
        <TrendChart days={trend} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-500">Active tickets by priority</h2>
          <ul className="mt-4 space-y-3">
            {PRIORITIES.map((p) => {
              const total = stats.activeByPriority.find((r) => r.priority === p)?.total ?? 0;
              return (
                <li key={p} className="flex items-center gap-3 text-sm">
                  <span className="w-16 text-slate-600">{PRIORITY_LABELS[p]}</span>
                  <div className="h-2 flex-1 rounded-full bg-slate-100">
                    <div
                      className="h-2 rounded-full bg-indigo-500"
                      style={{ width: `${(total / maxPriority) * 100}%` }}
                    />
                  </div>
                  <span className="w-6 text-right font-medium">{total}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-500">Recent activity</h2>
          {stats.recentActivity.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Nothing yet.</p>
          ) : (
            <ul className="mt-4 space-y-3 text-sm">
              {stats.recentActivity.map((a) => (
                <li key={a.id}>
                  <span className="font-medium">{a.actorName}</span> {ACTIVITY_TEXT[a.type]?.(a.toValue)}{" "}
                  <Link href={`/tickets/${a.ticketId}`} className="font-medium text-indigo-600 hover:text-indigo-500">
                    {ticketKey(a.ticketId)}
                  </Link>
                  <span className="ml-2 text-xs text-slate-400">{formatDateTime(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
