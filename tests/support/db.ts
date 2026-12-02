import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Role } from "@/lib/constants";
import type { CreateTicketInput } from "@/lib/validation";
import { db, pool } from "@/server/db";
import { loginAttempts, users } from "@/server/db/schema";
import { createTicket } from "@/server/services/tickets";

export { db, pool };

export async function resetDb() {
  await db.execute(sql`truncate table ${users} restart identity cascade`);
  await db.execute(sql`truncate table ${loginAttempts} restart identity`);
}

export async function makeUser(role: Role, name = `${role} ${randomUUID().slice(0, 6)}`) {
  const [user] = await db
    .insert(users)
    .values({ name, email: `${randomUUID()}@example.com`, passwordHash: "not-a-real-hash", role })
    .returning({ id: users.id, role: users.role, name: users.name, email: users.email });
  return user;
}

export const ticketInput = (overrides: Partial<CreateTicketInput> = {}): CreateTicketInput => ({
  title: "Laptop will not boot",
  description: "It shows a black screen after the logo.",
  priority: "medium",
  category: "hardware",
  ...overrides,
});

export async function makeTicket(
  requester: { id: string; role: Role },
  overrides: Partial<CreateTicketInput> = {},
  now?: Date,
) {
  return createTicket(requester, ticketInput(overrides), now);
}
