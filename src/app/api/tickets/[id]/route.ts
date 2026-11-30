import { updateTicketSchema } from "@/lib/validation";
import { jsonError, parseId, readJson, withUser } from "@/server/api";
import { getTicket, listComments, listEvents, updateTicket } from "@/server/services/tickets";

export async function GET(_request: Request, { params }: RouteContext<"/api/tickets/[id]">) {
  const id = parseId((await params).id);
  if (id === null) return jsonError(404, "Ticket not found.");

  return withUser(async (user) => {
    const ticket = await getTicket(user, id);
    const [comments, events] = await Promise.all([listComments(user, id), listEvents(user, id)]);
    return Response.json({ ...ticket, comments, events });
  });
}

export async function PATCH(request: Request, { params }: RouteContext<"/api/tickets/[id]">) {
  const id = parseId((await params).id);
  if (id === null) return jsonError(404, "Ticket not found.");

  return withUser(async (user) => {
    const result = await readJson(request, updateTicketSchema);
    if ("response" in result) return result.response;
    return Response.json(await updateTicket(user, id, result.data));
  });
}
