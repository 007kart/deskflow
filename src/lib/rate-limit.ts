/**
 * How long until a sign-in is allowed again, in milliseconds (0 = allowed now).
 *
 * `attempts` are the times of recent failed sign-ins. The account is locked while `max` or more of them
 * fall inside the window, and unlocks when the `max`-th most recent one ages out of it.
 */
export function lockoutRemainingMs(attempts: Date[], now: Date, max: number, windowMs: number): number {
  const recent = attempts
    .map((a) => a.getTime())
    .filter((t) => t > now.getTime() - windowMs && t <= now.getTime())
    .sort((a, b) => b - a);
  if (recent.length < max) return 0;
  return recent[max - 1] + windowMs - now.getTime();
}

export function formatWait(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}
