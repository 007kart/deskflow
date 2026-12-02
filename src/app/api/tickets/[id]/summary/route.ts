import { jsonError, parseId, withUser } from "@/server/api";
import { getSummary, summarizeTicket } from "@/server/services/ai";

export async function GET(_request: Request, { params }: RouteContext<"/api/tickets/[id]/summary">) {
  const id = parseId((await params).id);
  if (id === null) return jsonError(404, "Ticket not found.");

  return withUser(async (user) => Response.json({ summary: await getSummary(user, id) }));
}

/** Generates a fresh summary with the OpenAI API (staff only). */
export async function POST(_request: Request, { params }: RouteContext<"/api/tickets/[id]/summary">) {
  const id = parseId((await params).id);
  if (id === null) return jsonError(404, "Ticket not found.");

  return withUser(async (user) => Response.json(await summarizeTicket(user, id)));
}
