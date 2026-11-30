"use client";

import { useActionState } from "react";
import { Field, FormMessage, inputClass, SubmitButton } from "@/components/form";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  STATUS_LABELS,
  type Priority,
  type TicketStatus,
} from "@/lib/constants";
import { updateTicketAction, type FormState } from "@/server/actions/tickets";

type Props = {
  ticketId: number;
  status: TicketStatus;
  statusOptions: TicketStatus[];
  priority: Priority;
  canChangePriority: boolean;
  assigneeId: string | null;
  /** null when the viewer may not change the assignee at all. */
  assigneeOptions: { id: string; name: string }[] | null;
  canUnassign: boolean;
};

export function TicketControls(props: Props) {
  const [state, action] = useActionState<FormState, FormData>(
    updateTicketAction.bind(null, props.ticketId),
    {},
  );

  const canChangeStatus = props.statusOptions.length > 0;
  const canChangeAssignee = props.assigneeOptions !== null;
  if (!canChangeStatus && !props.canChangePriority && !canChangeAssignee) return null;

  return (
    <form action={action} className="space-y-4" aria-label="Update ticket">
      <FormMessage message={state.ok ? undefined : state.message} />
      <FormMessage message={state.ok ? state.message : undefined} tone="success" />

      {canChangeStatus ? (
        <Field label="Status" htmlFor="status">
          <select id="status" name="status" defaultValue={props.status} className={inputClass}>
            <option value={props.status}>{STATUS_LABELS[props.status]} (current)</option>
            {props.statusOptions.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      {props.canChangePriority ? (
        <Field label="Priority" htmlFor="priority" hint="Changing priority resets the SLA deadline.">
          <select id="priority" name="priority" defaultValue={props.priority} className={inputClass}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      {canChangeAssignee ? (
        <Field label="Assignee" htmlFor="assigneeId">
          <input type="hidden" name="assigneeBefore" value={props.assigneeId ?? ""} />
          <select id="assigneeId" name="assigneeId" defaultValue={props.assigneeId ?? ""} className={inputClass}>
            {props.canUnassign || !props.assigneeId ? <option value="">Unassigned</option> : null}
            {props.assigneeOptions!.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      <SubmitButton pendingText="Saving…">Save changes</SubmitButton>
    </form>
  );
}
