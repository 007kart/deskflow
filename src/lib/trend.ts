// Day buckets for the dashboard trend chart. Days follow Indian Standard Time, like every date shown in the app.

const TIME_ZONE = "Asia/Kolkata";
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }); // 2026-12-02
const dayLabel = new Intl.DateTimeFormat("en-IN", { timeZone: TIME_ZONE, day: "numeric", month: "short" }); // 2 Dec

export type TrendDay = { date: string; label: string; created: number; resolved: number };

export function toDayKey(date: Date): string {
  return dayKey.format(date);
}

/**
 * The last `days` days up to and including today, oldest first, with zero-filled gaps.
 * `rows` are per-day counts keyed by YYYY-MM-DD; anything outside the range is ignored.
 */
export function buildDailySeries(
  created: { date: string; total: number }[],
  resolved: { date: string; total: number }[],
  now: Date,
  days = 14,
): TrendDay[] {
  const createdBy = new Map(created.map((r) => [r.date, r.total]));
  const resolvedBy = new Map(resolved.map((r) => [r.date, r.total]));

  const series: TrendDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    // Step back in 24h units from `now`, then name the day in IST. India has no daylight saving, so
    // this never skips or repeats a calendar day.
    const day = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const date = toDayKey(day);
    series.push({
      date,
      label: dayLabel.format(day),
      created: createdBy.get(date) ?? 0,
      resolved: resolvedBy.get(date) ?? 0,
    });
  }
  return series;
}
