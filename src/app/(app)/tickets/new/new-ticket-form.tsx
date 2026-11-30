"use client";

import { useActionState } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
} from "@/lib/constants";
import { SLA_HOURS } from "@/lib/sla";
import { createTicketAction, type FormState } from "@/server/actions/tickets";

export function NewTicketForm() {
  const [state, action] = useActionState<FormState, FormData>(createTicketAction, {});

  return (
    <form action={action} className="space-y-5" noValidate>
      <FormMessage message={state.message} />
      <Field label="Title" htmlFor="title" errors={state.errors?.title}>
        <input
          id="title"
          name="title"
          type="text"
          maxLength={140}
          defaultValue={state.values?.title}
          className={inputClass}
          aria-invalid={Boolean(state.errors?.title)}
        />
      </Field>
      <Field label="Description" htmlFor="description" errors={state.errors?.description}>
        <textarea
          id="description"
          name="description"
          rows={6}
          defaultValue={state.values?.description}
          className={inputClass}
          aria-invalid={Boolean(state.errors?.description)}
        />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Category" htmlFor="category" errors={state.errors?.category}>
          <select id="category" name="category" defaultValue={state.values?.category ?? "software"} className={inputClass}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority" htmlFor="priority" errors={state.errors?.priority}>
          <select id="priority" name="priority" defaultValue={state.values?.priority ?? "medium"} className={inputClass}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]} (response within {SLA_HOURS[p]}h)
              </option>
            ))}
          </select>
        </Field>
      </div>
      <SubmitButton pendingText="Submitting…">Submit ticket</SubmitButton>
    </form>
  );
}
