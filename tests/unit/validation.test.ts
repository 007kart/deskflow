import { describe, expect, it } from "vitest";
import {
  commentSchema,
  createTicketSchema,
  loginSchema,
  parseTicketQuery,
  registerSchema,
  updateTicketSchema,
} from "@/lib/validation";

describe("loginSchema", () => {
  it("normalises the email", () => {
    const r = loginSchema.parse({ email: "  Priya@DeskFlow.dev ", password: "x" });
    expect(r.email).toBe("priya@deskflow.dev");
  });

  it("rejects an invalid email and an empty password", () => {
    expect(loginSchema.safeParse({ email: "nope", password: "x" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: `${"a".repeat(160)}@b.co`, password: "x" }).success).toBe(false);
  });
});

describe("registerSchema", () => {
  const valid = { name: "Ananya Iyer", email: "ananya@example.com", password: "Passw0rdOK" };

  it("accepts a valid registration", () => {
    expect(registerSchema.safeParse(valid).success).toBe(true);
  });

  it.each([
    ["too short", "Ab1"],
    ["no number", "OnlyLetters"],
    ["no letter", "12345678"],
  ])("rejects a password that is %s", (_label, password) => {
    expect(registerSchema.safeParse({ ...valid, password }).success).toBe(false);
  });

  it("rejects a one-character name", () => {
    expect(registerSchema.safeParse({ ...valid, name: "A" }).success).toBe(false);
  });
});

describe("createTicketSchema", () => {
  const valid = {
    title: "VPN keeps dropping",
    description: "It disconnects every few minutes.",
    priority: "high",
    category: "network",
  };

  it("accepts a valid ticket and trims text", () => {
    const r = createTicketSchema.parse({ ...valid, title: "  VPN keeps dropping  " });
    expect(r.title).toBe("VPN keeps dropping");
  });

  it("rejects bad enums, short and long text", () => {
    expect(createTicketSchema.safeParse({ ...valid, priority: "critical" }).success).toBe(false);
    expect(createTicketSchema.safeParse({ ...valid, category: "cloud" }).success).toBe(false);
    expect(createTicketSchema.safeParse({ ...valid, title: "Hi" }).success).toBe(false);
    expect(createTicketSchema.safeParse({ ...valid, description: "short" }).success).toBe(false);
    expect(createTicketSchema.safeParse({ ...valid, title: "x".repeat(141) }).success).toBe(false);
  });
});

describe("updateTicketSchema", () => {
  it("requires at least one change", () => {
    expect(updateTicketSchema.safeParse({}).success).toBe(false);
  });

  it("allows unassigning with null", () => {
    expect(updateTicketSchema.safeParse({ assigneeId: null }).success).toBe(true);
  });

  it("rejects a non-uuid assignee and unknown statuses", () => {
    expect(updateTicketSchema.safeParse({ assigneeId: "abc" }).success).toBe(false);
    expect(updateTicketSchema.safeParse({ status: "done" }).success).toBe(false);
  });
});

describe("commentSchema", () => {
  it("defaults isInternal to false and rejects blank bodies", () => {
    expect(commentSchema.parse({ body: " hello " })).toEqual({ body: "hello", isInternal: false });
    expect(commentSchema.safeParse({ body: "   " }).success).toBe(false);
  });
});

describe("parseTicketQuery", () => {
  it("applies defaults", () => {
    expect(parseTicketQuery({})).toEqual({ sort: "newest", page: 1 });
  });

  it("reads valid filters", () => {
    expect(parseTicketQuery({ q: " vpn ", status: "open", priority: "urgent", assignee: "me", sort: "due", page: "3" })).toEqual({
      q: "vpn",
      status: "open",
      priority: "urgent",
      assignee: "me",
      sort: "due",
      page: 3,
    });
  });

  it("falls back instead of throwing on garbage input", () => {
    expect(parseTicketQuery({ status: "bogus", priority: "x", assignee: "everyone", sort: "random", page: "-4" })).toEqual({
      sort: "newest",
      page: 1,
    });
    expect(parseTicketQuery({ page: "abc" }).page).toBe(1);
  });

  it("uses the first value when a param is repeated and ignores empty ones", () => {
    expect(parseTicketQuery({ status: ["resolved", "open"], q: "" }).status).toBe("resolved");
    expect(parseTicketQuery({ q: "" }).q).toBeUndefined();
  });
});
