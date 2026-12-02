"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { formatDateTime } from "@/lib/format";
import { summarizeTicketAction } from "@/server/actions/ai";
import type { FormState } from "@/server/actions/tickets";

type Props = {
  ticketId: number;
  summary: string | null;
  summarizedAt: Date | null;
  /** False when OPENAI_API_KEY is not set: a stored summary is still shown, but it can't be refreshed. */
  enabled: boolean;
};

export function SummaryPanel({ ticketId, summary, summarizedAt, enabled }: Props) {
  const [state, action] = useActionState<FormState, FormData>(() => summarizeTicketAction(ticketId), {});

  return (
    <div className="space-y-3">
      <FormMessage message={state.message} />
      {summary ? (
        <>
          <p data-testid="ai-summary" className="whitespace-pre-wrap text-sm leading-6">
            {summary}
          </p>
          {summarizedAt ? <p className="text-xs text-slate-400">Generated {formatDateTime(summarizedAt)}</p> : null}
        </>
      ) : (
        <p className="text-sm text-slate-500">
          {enabled
            ? "No summary yet. Generate one to get a short recap of the problem and the conversation."
            : "AI summaries are off. Set OPENAI_API_KEY to turn them on."}
        </p>
      )}
      {enabled ? (
        <form action={action}>
          <SubmitButton pendingText="Summarising…">{summary ? "Refresh summary" : "Generate summary"}</SubmitButton>
        </form>
      ) : null}
    </div>
  );
}
