import { createTicketSchema, parseTicketQuery } from "@/lib/validation";
import { readJson, withUser } from "@/server/api";
import { embedInBackground } from "@/server/services/ai";
import { createTicket, listTickets } from "@/server/services/tickets";

export async function GET(request: Request) {
  return withUser(async (user) => {
    const query = parseTicketQuery(Object.fromEntries(new URL(request.url).searchParams));
    return Response.json(await listTickets(user, query));
  });
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const result = await readJson(request, createTicketSchema);
    if ("response" in result) return result.response;
    const ticket = await createTicket(user, result.data);
    embedInBackground(ticket.id);
    return Response.json(ticket, { status: 201, headers: { Location: `/api/tickets/${ticket.id}` } });
  });
}
