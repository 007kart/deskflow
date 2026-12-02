"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "../auth";
import { ServiceError } from "../errors";
import { summarizeTicket } from "../services/ai";
import type { FormState } from "./tickets";

export async function summarizeTicketAction(ticketId: number): Promise<FormState> {
  const user = await requireUser();
  try {
    await summarizeTicket(user, ticketId);
  } catch (err) {
    if (err instanceof ServiceError) return { message: err.message };
    throw err;
  }
  revalidatePath(`/tickets/${ticketId}`);
  return { ok: true };
}
