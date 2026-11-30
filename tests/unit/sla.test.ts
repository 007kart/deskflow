import { describe, expect, it } from "vitest";
import { computeDueAt, describeTimeLeft, getSlaState, SLA_HOURS } from "@/lib/sla";

const HOUR = 60 * 60 * 1000;
const created = new Date("2026-03-02T09:00:00Z");

describe("computeDueAt", () => {
  it.each([
    ["urgent", 4],
    ["high", 8],
    ["medium", 24],
    ["low", 72],
  ] as const)("gives %s tickets %i hours", (priority, hours) => {
    expect(SLA_HOURS[priority]).toBe(hours);
    expect(computeDueAt(created, priority).getTime() - created.getTime()).toBe(hours * HOUR);
  });
});

describe("getSlaState", () => {
  const dueAt = computeDueAt(created, "high"); // 8h window, 17:00Z

  const state = (hoursIn: number, extra: Partial<Parameters<typeof getSlaState>[0]> = {}) =>
    getSlaState(
      { status: "open", createdAt: created, dueAt, resolvedAt: null, ...extra },
      new Date(created.getTime() + hoursIn * HOUR),
    );

  it("is on track while plenty of time is left", () => {
    expect(state(1)).toBe("on_track");
  });

  it("is at risk once 25% or less of the window is left", () => {
    expect(state(5.9)).toBe("on_track");
    expect(state(6)).toBe("at_risk");
    expect(state(7.9)).toBe("at_risk");
  });

  it("is breached after the deadline", () => {
    expect(state(8)).toBe("at_risk");
    expect(state(8.01)).toBe("breached");
  });

  it("reports met or missed for finished tickets using the resolution time", () => {
    const early = new Date(created.getTime() + 3 * HOUR);
    const late = new Date(created.getTime() + 9 * HOUR);
    expect(state(100, { status: "resolved", resolvedAt: early })).toBe("met");
    expect(state(100, { status: "closed", resolvedAt: early })).toBe("met");
    expect(state(100, { status: "resolved", resolvedAt: late })).toBe("missed");
  });

  it("treats a ticket resolved exactly at the deadline as met", () => {
    expect(state(100, { status: "resolved", resolvedAt: dueAt })).toBe("met");
  });
});

describe("describeTimeLeft", () => {
  const now = new Date("2026-03-02T12:00:00Z");
  const at = (ms: number) => new Date(now.getTime() + ms);

  it("formats time remaining", () => {
    expect(describeTimeLeft(at(3 * HOUR + 20 * 60000), now)).toBe("3h 20m left");
    expect(describeTimeLeft(at(45 * 60000), now)).toBe("45m left");
    expect(describeTimeLeft(at(26 * HOUR), now)).toBe("1d 2h left");
  });

  it("formats time overdue", () => {
    expect(describeTimeLeft(at(-(26 * HOUR)), now)).toBe("1d 2h overdue");
    expect(describeTimeLeft(at(-(5 * 60000)), now)).toBe("5m overdue");
  });
});
