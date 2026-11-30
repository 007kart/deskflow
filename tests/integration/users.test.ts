import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ServiceError } from "@/server/errors";
import { hashPassword, registerCustomer, verifyCredentials } from "@/server/services/users";
import { db, pool, resetDb } from "../support/db";
import { users } from "@/server/db/schema";

beforeEach(resetDb);
afterAll(() => pool.end());

describe("registerCustomer", () => {
  it("creates a customer and stores a bcrypt hash, never the password", async () => {
    const created = await registerCustomer({ name: "Ananya Iyer", email: "ananya@example.com", password: "Passw0rd!" });
    expect(created.role).toBe("customer");

    const [row] = await db.select().from(users);
    expect(row.passwordHash).not.toContain("Passw0rd!");
    expect(row.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it("rejects a duplicate email", async () => {
    const input = { name: "Ananya Iyer", email: "ananya@example.com", password: "Passw0rd!" };
    await registerCustomer(input);
    await expect(registerCustomer(input)).rejects.toMatchObject({ code: "INVALID" });
    await expect(registerCustomer(input)).rejects.toBeInstanceOf(ServiceError);
  });
});

describe("verifyCredentials", () => {
  it("returns the user for the right password", async () => {
    await registerCustomer({ name: "Neha Kapoor", email: "neha@example.com", password: "Passw0rd!" });
    const user = await verifyCredentials("neha@example.com", "Passw0rd!");
    expect(user?.name).toBe("Neha Kapoor");
  });

  it("returns null for a wrong password or an unknown email", async () => {
    await registerCustomer({ name: "Neha Kapoor", email: "neha@example.com", password: "Passw0rd!" });
    expect(await verifyCredentials("neha@example.com", "wrong-password")).toBeNull();
    expect(await verifyCredentials("nobody@example.com", "Passw0rd!")).toBeNull();
  });

  it("hashes with a fresh salt each time", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });
});
