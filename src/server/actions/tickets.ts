"use server";

import * as z from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { commentSchema, createTicketSchema, updateTicketSchema } from "@/lib/validation";
import { requireUser } from "../auth";
import { ServiceError } from "../errors";
import { embedInBackground } from "../services/ai";
import { addComment, createTicket, updateTicket } from "../services/tickets";

export type FormState = {
  errors?: Record<string, string[] | undefined>;
  message?: string;
  ok?: boolean;
  values?: Record<string, string>;
};

export async function createTicketAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const raw = {
    title: String(formData.get("title") ?? ""),
    description: String(formData.get("description") ?? ""),
    priority: String(formData.get("priority") ?? ""),
    category: String(formData.get("category") ?? ""),
  };
  const parsed = createTicketSchema.safeParse(raw);
  if (!parsed.success) {
    return { errors: z.flattenError(parsed.error).fieldErrors, values: raw };
  }

  const ticket = await createTicket(user, parsed.data);
  embedInBackground(ticket.id);
  revalidatePath("/tickets");
  redirect(`/tickets/${ticket.id}`);
}

export async function updateTicketAction(ticketId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const changes: Record<string, unknown> = {};
  for (const key of ["status", "priority"] as const) {
    const value = formData.get(key);
    if (typeof value === "string" && value) changes[key] = value;
  }
  // The form always submits the assignee select. Only treat it as a change when it differs
  // from what the form was rendered with, otherwise "start work" would count as "unassign".
  if (formData.has("assigneeId")) {
    const value = String(formData.get("assigneeId") ?? "");
    if (value !== String(formData.get("assigneeBefore") ?? "")) {
      changes.assigneeId = value === "" ? null : value;
    }
  }

  const parsed = updateTicketSchema.safeParse(changes);
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Invalid update." };

  try {
    await updateTicket(user, ticketId, parsed.data);
  } catch (err) {
    if (err instanceof ServiceError) return { message: err.message };
    throw err;
  }

  revalidatePath(`/tickets/${ticketId}`);
  revalidatePath("/tickets");
  return { ok: true, message: "Ticket updated." };
}

export async function addCommentAction(ticketId: number, _prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = commentSchema.safeParse({
    body: String(formData.get("body") ?? ""),
    isInternal: formData.get("isInternal") === "on",
  });
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors };

  try {
    await addComment(user, ticketId, parsed.data);
  } catch (err) {
    if (err instanceof ServiceError) return { message: err.message };
    throw err;
  }

  revalidatePath(`/tickets/${ticketId}`);
  return { ok: true };
}
