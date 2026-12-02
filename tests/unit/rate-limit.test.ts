import { describe, expect, it } from "vitest";
import { formatWait, lockoutRemainingMs } from "@/lib/rate-limit";

const MIN = 60_000;
const now = new Date("2026-12-02T10:00:00Z");
const ago = (minutes: number) => new Date(now.getTime() - minutes * MIN);

describe("lockoutRemainingMs", () => {
  it("allows sign-in below the limit", () => {
    expect(lockoutRemainingMs([ago(1), ago(2), ago(3), ago(4)], now, 5, 15 * MIN)).toBe(0);
    expect(lockoutRemainingMs([], now, 5, 15 * MIN)).toBe(0);
  });

  it("locks once the limit is reached, until the oldest counted attempt leaves the window", () => {
    // Fifth most recent attempt was 10 minutes ago, so it ages out in 5 minutes.
    const attempts = [ago(1), ago(2), ago(3), ago(4), ago(10)];
    expect(lockoutRemainingMs(attempts, now, 5, 15 * MIN)).toBe(5 * MIN);
  });

  it("ignores attempts outside the window", () => {
    expect(lockoutRemainingMs([ago(1), ago(2), ago(3), ago(4), ago(16)], now, 5, 15 * MIN)).toBe(0);
  });

  it("only the newest `max` attempts decide when it unlocks", () => {
    const attempts = [ago(1), ago(1), ago(1), ago(1), ago(1), ago(14)];
    expect(lockoutRemainingMs(attempts, now, 5, 15 * MIN)).toBe(14 * MIN);
  });

  it("ignores attempts in the future", () => {
    const future = new Date(now.getTime() + MIN);
    expect(lockoutRemainingMs([future, future, future, future, future], now, 5, 15 * MIN)).toBe(0);
  });
});

describe("formatWait", () => {
  it("rounds up to whole minutes and never says 0", () => {
    expect(formatWait(1)).toBe("1 minute");
    expect(formatWait(61_000)).toBe("2 minutes");
    expect(formatWait(15 * MIN)).toBe("15 minutes");
  });
});
