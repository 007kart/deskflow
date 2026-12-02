import { describe, expect, it } from "vitest";
import { buildDailySeries, toDayKey } from "@/lib/trend";

describe("toDayKey", () => {
  it("names the day in Indian Standard Time", () => {
    // 20:00 UTC on 1 Dec is already 01:30 on 2 Dec in India.
    expect(toDayKey(new Date("2026-12-01T20:00:00Z"))).toBe("2026-12-02");
    expect(toDayKey(new Date("2026-12-01T10:00:00Z"))).toBe("2026-12-01");
  });
});

describe("buildDailySeries", () => {
  const now = new Date("2026-12-02T09:00:00Z");

  it("returns one entry per day, oldest first, ending today", () => {
    const series = buildDailySeries([], [], now, 14);
    expect(series).toHaveLength(14);
    expect(series[0].date).toBe("2026-11-19");
    expect(series.at(-1)).toMatchObject({ date: "2026-12-02", label: "2 Dec", created: 0, resolved: 0 });
  });

  it("fills gaps with zeros and places counts on the right day", () => {
    const series = buildDailySeries(
      [
        { date: "2026-12-02", total: 3 },
        { date: "2026-11-30", total: 1 },
      ],
      [{ date: "2026-12-01", total: 2 }],
      now,
      5,
    );
    expect(series.map((d) => [d.date, d.created, d.resolved])).toEqual([
      ["2026-11-28", 0, 0],
      ["2026-11-29", 0, 0],
      ["2026-11-30", 1, 0],
      ["2026-12-01", 0, 2],
      ["2026-12-02", 3, 0],
    ]);
  });

  it("ignores rows outside the range", () => {
    const series = buildDailySeries([{ date: "2020-01-01", total: 9 }], [], now, 3);
    expect(series.every((d) => d.created === 0)).toBe(true);
  });
});
