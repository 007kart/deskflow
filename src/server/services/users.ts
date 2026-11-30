import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { users } from "../db/schema";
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
