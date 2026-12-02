import bcrypt from "bcryptjs";
import { and, eq, gt, lt } from "drizzle-orm";
import { LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS } from "@/lib/constants";
import { lockoutRemainingMs } from "@/lib/rate-limit";
import { db } from "../db";
import { loginAttempts, users } from "../db/schema";
import { ServiceError } from "../errors";

const BCRYPT_ROUNDS = 10;

export function hashPassword(password: string) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyCredentials(email: string, password: string) {
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  // Compare against a dummy hash when the user doesn't exist so response time
  // doesn't reveal which emails are registered.
  const hash = user?.passwordHash ?? "$2b$10$CwTycUXWue0Thq9StjUM0uJ8.Xr1bV8jE4QGxdQIIDXxQEn2f8zXK";
  const valid = await bcrypt.compare(password, hash);
  return user && valid ? user : null;
}

export async function registerCustomer(input: { name: string; email: string; password: string }) {
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
  if (existing) throw new ServiceError("INVALID", "An account with this email already exists.");

  const [user] = await db
    .insert(users)
    .values({
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      role: "customer",
    })
    .returning({ id: users.id, role: users.role });
  return user;
}

/** Milliseconds until this email may try to sign in again (0 = not locked). */
export async function loginLockoutMs(email: string, now = new Date()): Promise<number> {
  const rows = await db
    .select({ createdAt: loginAttempts.createdAt })
    .from(loginAttempts)
    .where(and(eq(loginAttempts.email, email), gt(loginAttempts.createdAt, new Date(now.getTime() - LOGIN_WINDOW_MS))));
  return lockoutRemainingMs(
    rows.map((r) => r.createdAt),
    now,
    LOGIN_MAX_ATTEMPTS,
    LOGIN_WINDOW_MS,
  );
}

export async function recordFailedLogin(email: string, now = new Date()) {
  await db.insert(loginAttempts).values({ email, createdAt: now });
  // Housekeeping: rows older than the window can never matter again.
  await db.delete(loginAttempts).where(lt(loginAttempts.createdAt, new Date(now.getTime() - LOGIN_WINDOW_MS)));
}

export async function clearFailedLogins(email: string) {
  await db.delete(loginAttempts).where(eq(loginAttempts.email, email));
}

export async function findUserByEmail(email: string) {
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return user ?? null;
}
