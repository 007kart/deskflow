import { describe, expect, it } from "vitest";
import { STATUSES } from "@/lib/constants";
import { canTransition, nextStatuses } from "@/lib/workflow";

describe("ticket workflow", () => {
  it("never allows a status to transition to itself", () => {
    for (const s of STATUSES) expect(canTransition(s, s)).toBe(false);
  });

  it("allows the normal forward path", () => {
    expect(canTransition("open", "in_progress")).toBe(true);
    expect(canTransition("in_progress", "resolved")).toBe(true);
    expect(canTransition("resolved", "closed")).toBe(true);
  });

  it("lets a resolved ticket go back to in progress", () => {
    expect(canTransition("resolved", "in_progress")).toBe(true);
  });

  it("only lets a closed ticket be reopened", () => {
    expect(nextStatuses("closed")).toEqual(["open"]);
    expect(canTransition("closed", "resolved")).toBe(false);
  });

  it("does not let a resolved ticket jump back to open", () => {
    expect(canTransition("resolved", "open")).toBe(false);
  });
});
