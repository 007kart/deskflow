/** Demo accounts created by `npm run db:seed` (all share the password in the README). */
export const DEMO_ACCOUNTS = {
  admin: { label: "Admin", email: "admin@deskflow.dev", blurb: "Dashboard, assign anyone, reopen tickets" },
  agent: { label: "Support agent", email: "agent@deskflow.dev", blurb: "Work the queue, internal notes, AI assist" },
  customer: { label: "Customer", email: "customer@deskflow.dev", blurb: "Raise tickets and follow your own" },
} as const;

export type DemoRole = keyof typeof DEMO_ACCOUNTS;

/** The one-click demo sign-in is only available when DEMO_MODE=true (set it on a public demo, not in production). */
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}
