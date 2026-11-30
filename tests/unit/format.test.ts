import { describe, expect, it } from "vitest";
import { formatDateTime, initials, ticketKey } from "@/lib/format";

describe("ticketKey", () => {
  it("pads ids to four digits", () => {
    expect(ticketKey(7)).toBe("DF-0007");
    expect(ticketKey(1234)).toBe("DF-1234");
    expect(ticketKey(12345)).toBe("DF-12345");
  });
});

describe("initials", () => {
  it("uses the first two words", () => {
    expect(initials("Priya Nair")).toBe("PN");
    expect(initials("  rahul   kumar singh ")).toBe("RK");
    expect(initials("Aarav")).toBe("A");
  });
});

describe("formatDateTime", () => {
  it("formats in India Standard Time", () => {
    // 2026-03-02 09:00 UTC is 14:30 in Asia/Kolkata.
    expect(formatDateTime(new Date("2026-03-02T09:00:00Z"))).toMatch(/02 Mar,? 02:30 pm/i);
  });
});
