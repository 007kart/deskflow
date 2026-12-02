import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ServiceError } from "@/server/errors";
import {
  clearFailedLogins,
  findUserByEmail,
  hashPassword,
  loginLockoutMs,
  recordFailedLogin,
  registerCustomer,
  verifyCredentials,
} from "@/server/services/users";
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

describe("failed sign-in lockout", () => {
  const MIN = 60_000;
  const t0 = new Date("2026-12-02T10:00:00Z");
  const at = (minutes: number) => new Date(t0.getTime() + minutes * MIN);

  it("locks an email after five failures and unlocks when the window passes", async () => {
    for (let i = 0; i < 4; i++) await recordFailedLogin("a@example.com", at(i));
    expect(await loginLockoutMs("a@example.com", at(4))).toBe(0);

    await recordFailedLogin("a@example.com", at(4));
    // The 5th most recent failure is the one at minute 0, so the lock lifts at minute 15.
    expect(await loginLockoutMs("a@example.com", at(5))).toBe(10 * MIN);
    expect(await loginLockoutMs("a@example.com", at(15))).toBe(0);
  });

  it("counts each email separately, including emails that have no account", async () => {
    for (let i = 0; i < 5; i++) await recordFailedLogin("nobody@example.com", at(i));
    expect(await loginLockoutMs("nobody@example.com", at(5))).toBeGreaterThan(0);
    expect(await loginLockoutMs("someone-else@example.com", at(5))).toBe(0);
  });

  it("clears the counter after a successful sign-in", async () => {
    for (let i = 0; i < 4; i++) await recordFailedLogin("a@example.com", at(i));
    await clearFailedLogins("a@example.com");
    await recordFailedLogin("a@example.com", at(5));
    expect(await loginLockoutMs("a@example.com", at(6))).toBe(0);
  });

  it("deletes attempts older than the window when a new one is recorded", async () => {
    await recordFailedLogin("a@example.com", at(0));
    await recordFailedLogin("a@example.com", at(20));
    const { rows } = await pool.query("select count(*)::int as n from login_attempts");
    expect(rows[0].n).toBe(1);
  });
});

describe("findUserByEmail", () => {
  it("finds a user or returns null", async () => {
    await registerCustomer({ name: "Neha Kapoor", email: "neha@example.com", password: "Passw0rd!" });
    expect((await findUserByEmail("neha@example.com"))?.name).toBe("Neha Kapoor");
    expect(await findUserByEmail("missing@example.com")).toBeNull();
  });
});
