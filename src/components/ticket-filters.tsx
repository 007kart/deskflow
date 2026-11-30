"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { PRIORITIES, PRIORITY_LABELS, STATUSES, STATUS_LABELS } from "@/lib/constants";
import { inputClass } from "./form";

const selectClass = `${inputClass} sm:w-40`;

export function TicketFilters({ showAssignee }: { showAssignee: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [query, setQuery] = useState(params.get("q") ?? "");

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete("page");
    const qs = next.toString();
    startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname));
  }

  // Debounce the search box so we don't navigate on every keystroke.
  useEffect(() => {
    if (query === (params.get("q") ?? "")) return;
    const id = setTimeout(() => update("q", query.trim()), 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center" aria-busy={isPending}>
      <input
        type="search"
        aria-label="Search tickets"
        placeholder="Search by title, description or DF-0001"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className={`${inputClass} sm:max-w-sm`}
      />
      <select
        aria-label="Filter by status"
        className={selectClass}
        value={params.get("status") ?? ""}
        onChange={(e) => update("status", e.target.value)}
      >
        <option value="">All statuses</option>
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      <select
        aria-label="Filter by priority"
        className={selectClass}
        value={params.get("priority") ?? ""}
        onChange={(e) => update("priority", e.target.value)}
      >
        <option value="">All priorities</option>
        {PRIORITIES.map((p) => (
          <option key={p} value={p}>
            {PRIORITY_LABELS[p]}
          </option>
        ))}
      </select>
      {showAssignee ? (
        <select
          aria-label="Filter by assignee"
          className={selectClass}
          value={params.get("assignee") ?? ""}
          onChange={(e) => update("assignee", e.target.value)}
        >
          <option value="">Anyone</option>
          <option value="me">Assigned to me</option>
          <option value="unassigned">Unassigned</option>
        </select>
      ) : null}
      <select
        aria-label="Sort tickets"
        className={selectClass}
        value={params.get("sort") ?? "newest"}
        onChange={(e) => update("sort", e.target.value === "newest" ? "" : e.target.value)}
      >
        <option value="newest">Newest first</option>
        <option value="oldest">Oldest first</option>
        <option value="due">Due soonest</option>
      </select>
    </div>
  );
}
