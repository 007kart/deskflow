import "server-only";
import * as z from "zod";
import { getCurrentUser, type CurrentUser } from "./auth";
import { httpStatusFor, ServiceError } from "./errors";

export function jsonError(status: number, message: string, details?: unknown) {
  return Response.json({ error: { message, details } }, { status });
}

/** Wraps a route handler: requires a signed-in user and maps ServiceErrors to HTTP responses. */
export async function withUser(handler: (user: CurrentUser) => Promise<Response>): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError(401, "Authentication required.");

  try {
    return await handler(user);
  } catch (err) {
    if (err instanceof ServiceError) return jsonError(httpStatusFor(err), err.message);
    throw err;
  }
}

export async function readJson<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<{ data: z.infer<T> } | { response: Response }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { response: jsonError(400, "Request body must be valid JSON.") };
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return { response: jsonError(422, "Validation failed.", z.flattenError(parsed.error).fieldErrors) };
  }
  return { data: parsed.data };
}

/** Parses a positive integer route param, or returns null. */
export function parseId(value: string): number | null {
  return /^\d+$/.test(value) && Number(value) > 0 && Number(value) < 2_147_483_647 ? Number(value) : null;
}
