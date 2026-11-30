import "server-only";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { isStaff } from "@/lib/permissions";
import { db } from "./db";
import { users } from "./db/schema";
import { SESSION_COOKIE, sessionExpiry, signSession, verifySession } from "./session";

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "agent" | "customer";
};

export async function startSession(user: { id: string; role: CurrentUser["role"] }) {
  const expiresAt = sessionExpiry();
  const token = await signSession({ userId: user.id, role: user.role }, expiresAt);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    expires: expiresAt,
    path: "/",
  });
}

export async function endSession() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

/**
 * Reads the session cookie and loads the user from the database, so a deleted
 * user or a changed role takes effect immediately. Cached per request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const store = await cookies();
  const session = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;

  const [user] = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(users)
    .where(eq(users.id, session.userId))
    .limit(1);

  return user ?? null;
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireStaff(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!isStaff(user.role)) notFound();
  return user;
}
