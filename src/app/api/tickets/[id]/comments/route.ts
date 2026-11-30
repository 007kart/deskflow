import { commentSchema } from "@/lib/validation";
import { jsonError, parseId, readJson, withUser } from "@/server/api";
import { addComment } from "@/server/services/tickets";

export async function POST(request: Request, { params }: RouteContext<"/api/tickets/[id]/comments">) {
  const id = parseId((await params).id);
  if (id === null) return jsonError(404, "Ticket not found.");

  return withUser(async (user) => {
    const result = await readJson(request, commentSchema);
    if ("response" in result) return result.response;
    return Response.json(await addComment(user, id, result.data), { status: 201 });
  });
}
