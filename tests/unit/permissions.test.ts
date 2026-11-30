import { describe, expect, it } from "vitest";
import {
  canAssign,
  canChangePriority,
  canChangeStatus,
  canSeeInternalNotes,
  canViewTicket,
  isStaff,
  type Viewer,
} from "@/lib/permissions";

const admin: Viewer = { id: "admin-1", role: "admin" };
const agent: Viewer = { id: "agent-1", role: "agent" };
const otherAgent: Viewer = { id: "agent-2", role: "agent" };
const owner: Viewer = { id: "cust-1", role: "customer" };
const stranger: Viewer = { id: "cust-2", role: "customer" };

const ticket = (status: "open" | "in_progress" | "resolved" | "closed" = "open", assigneeId: string | null = null) => ({
  requesterId: owner.id,
  assigneeId,
  status,
});

describe("isStaff / canSeeInternalNotes", () => {
  it("treats admins and agents as staff", () => {
    expect(isStaff("admin")).toBe(true);
    expect(isStaff("agent")).toBe(true);
    expect(isStaff("customer")).toBe(false);
    expect(canSeeInternalNotes(agent)).toBe(true);
    expect(canSeeInternalNotes(owner)).toBe(false);
  });
});

describe("canViewTicket", () => {
  it("lets staff and the requester view, but nobody else", () => {
    expect(canViewTicket(admin, ticket())).toBe(true);
    expect(canViewTicket(agent, ticket())).toBe(true);
    expect(canViewTicket(owner, ticket())).toBe(true);
    expect(canViewTicket(stranger, ticket())).toBe(false);
  });
});

describe("canChangeStatus", () => {
  it("rejects transitions the workflow doesn't allow", () => {
    expect(canChangeStatus(admin, ticket("resolved"), "open")).toBe(false);
  });

  it("lets staff move tickets along", () => {
    expect(canChangeStatus(agent, ticket("open"), "in_progress")).toBe(true);
    expect(canChangeStatus(agent, ticket("in_progress"), "resolved")).toBe(true);
  });

  it("only lets an admin reopen a closed ticket", () => {
    expect(canChangeStatus(admin, ticket("closed"), "open")).toBe(true);
    expect(canChangeStatus(agent, ticket("closed"), "open")).toBe(false);
    expect(canChangeStatus(owner, ticket("closed"), "open")).toBe(false);
  });

  it("lets the requester confirm or reject a resolution, and nothing else", () => {
    expect(canChangeStatus(owner, ticket("resolved"), "closed")).toBe(true);
    expect(canChangeStatus(owner, ticket("resolved"), "in_progress")).toBe(true);
    expect(canChangeStatus(owner, ticket("open"), "closed")).toBe(false);
    expect(canChangeStatus(owner, ticket("in_progress"), "resolved")).toBe(false);
  });

  it("never lets an unrelated customer change a ticket", () => {
    expect(canChangeStatus(stranger, ticket("resolved"), "closed")).toBe(false);
  });
});

describe("canChangePriority", () => {
  it("is staff only", () => {
    expect(canChangePriority(agent)).toBe(true);
    expect(canChangePriority(owner)).toBe(false);
  });
});

describe("canAssign", () => {
  it("lets admins assign anyone", () => {
    expect(canAssign(admin, ticket(), agent.id)).toBe(true);
    expect(canAssign(admin, ticket("open", agent.id), null)).toBe(true);
  });

  it("lets an agent pick a ticket up for themselves", () => {
    expect(canAssign(agent, ticket(), agent.id)).toBe(true);
  });

  it("stops an agent assigning to someone else", () => {
    expect(canAssign(agent, ticket(), otherAgent.id)).toBe(false);
  });

  it("lets an agent drop only their own tickets", () => {
    expect(canAssign(agent, ticket("open", agent.id), null)).toBe(true);
    expect(canAssign(agent, ticket("open", otherAgent.id), null)).toBe(false);
  });

  it("never lets customers assign", () => {
    expect(canAssign(owner, ticket(), owner.id)).toBe(false);
  });
});
