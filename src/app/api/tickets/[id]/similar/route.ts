import { jsonError, parseId, withUser } from "@/server/api";
import { findSimilarTickets } from "@/server/services/ai";

export async function GET(_request: Request, { params }: RouteContext<"/api/tickets/[id]/similar">) {
  const id = parseId((await params).id);
  if (id === null) return jsonError(404, "Ticket not found.");

  return withUser(async (user) => Response.json(await findSimilarTickets(user, id)));
}
