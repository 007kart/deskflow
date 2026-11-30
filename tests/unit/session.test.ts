import { SignJWT } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionExpiry, signSession, verifySession } from "@/server/session";

const inOneHour = () => new Date(Date.now() + 60 * 60 * 1000);

describe("session tokens", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("round-trips the payload", async () => {
    const token = await signSession({ userId: "u-1", role: "agent" }, inOneHour());
    expect(await verifySession(token)).toEqual({ userId: "u-1", role: "agent" });
  });

  it("returns null for a missing, garbled or tampered token", async () => {
    expect(await verifySession(undefined)).toBeNull();
    expect(await verifySession("not-a-jwt")).toBeNull();

    const token = await signSession({ userId: "u-1", role: "customer" }, inOneHour());
    const [h, , s] = token.split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ userId: "u-1", role: "admin" })).toString("base64url");
    expect(await verifySession(`${h}.${forgedPayload}.${s}`)).toBeNull();
  });

  it("rejects an expired token", async () => {
    const token = await signSession({ userId: "u-1", role: "customer" }, new Date(Date.now() - 1000));
    expect(await verifySession(token)).toBeNull();
  });

  it("rejects a token signed with a different secret", async () => {
    const other = await new SignJWT({ userId: "u-1", role: "admin" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode("a-completely-different-secret-of-32-chars!"));
    expect(await verifySession(other)).toBeNull();
  });

  it("rejects a token without the expected claims", async () => {
    const noRole = await new SignJWT({ userId: "u-1" })
      .setProtectedHeader({ alg: "HS256" })
      .setExpirationTime("1h")
      .sign(new TextEncoder().encode(process.env.SESSION_SECRET!));
    expect(await verifySession(noRole)).toBeNull();
  });

  it("refuses to sign with a weak secret", async () => {
    vi.stubEnv("SESSION_SECRET", "short");
    await expect(signSession({ userId: "u", role: "admin" }, inOneHour())).rejects.toThrow(/SESSION_SECRET/);
  });

  it("expires sessions after seven days", () => {
    const days = (sessionExpiry().getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7);
  });
});
