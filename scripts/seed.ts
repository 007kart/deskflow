import "dotenv/config";
import { sql } from "drizzle-orm";
import type { Category, Priority, TicketStatus } from "../src/lib/constants";
import type { Viewer } from "../src/lib/permissions";
import { db, pool } from "../src/server/db";
import { users } from "../src/server/db/schema";
import { addComment, createTicket, updateTicket } from "../src/server/services/tickets";
import { hashPassword } from "../src/server/services/users";

const PASSWORD = "Demo@1234";
const HOUR = 60 * 60 * 1000;

const PEOPLE = [
  { key: "admin", name: "Aarav Mehta", email: "admin@deskflow.dev", role: "admin" },
  { key: "priya", name: "Priya Nair", email: "agent@deskflow.dev", role: "agent" },
  { key: "rahul", name: "Rahul Singh", email: "rahul.singh@deskflow.dev", role: "agent" },
  { key: "ananya", name: "Ananya Iyer", email: "customer@deskflow.dev", role: "customer" },
  { key: "vikram", name: "Vikram Joshi", email: "vikram.joshi@deskflow.dev", role: "customer" },
  { key: "neha", name: "Neha Kapoor", email: "neha.kapoor@deskflow.dev", role: "customer" },
  { key: "siddharth", name: "Siddharth Rao", email: "siddharth.rao@deskflow.dev", role: "customer" },
] as const;

type Key = (typeof PEOPLE)[number]["key"];

type Step =
  | { after: number; by: Key; status?: TicketStatus; assign?: Key }
  | { after: number; by: Key; comment: string; internal?: boolean };

type Spec = {
  by: Key;
  title: string;
  description: string;
  priority: Priority;
  category: Category;
  ageHours: number;
  steps?: Step[];
};

const SPECS: Spec[] = [
  {
    by: "ananya",
    title: "VPN disconnects every few minutes",
    description: "Since this morning the corporate VPN drops every 5-10 minutes on my laptop. I have to reconnect each time, which breaks my SSH sessions.",
    priority: "high",
    category: "network",
    ageHours: 7,
    steps: [{ after: 1, by: "priya", comment: "Looking into it. Can you tell me which VPN client version you are on?" }],
  },
  {
    by: "vikram",
    title: "Production database access for the reporting team",
    description: "The new analysts need read-only access to the reporting replica. Manager approval is attached to the request.",
    priority: "urgent",
    category: "access",
    ageHours: 11,
  },
  {
    by: "neha",
    title: "Laptop battery drains in under an hour",
    description: "My ThinkPad battery goes from 100% to 10% in about 50 minutes even when I am only writing documents. The battery health report shows 41%.",
    priority: "medium",
    category: "hardware",
    ageHours: 20,
    steps: [
      { after: 2, by: "rahul", status: "in_progress" },
      { after: 3, by: "rahul", comment: "Battery is below the replacement threshold. Ordering a new one from the vendor.", internal: true },
      { after: 4, by: "rahul", comment: "A replacement battery has been ordered and should arrive in 2 working days." },
    ],
  },
  {
    by: "siddharth",
    title: "Install Docker Desktop on my workstation",
    description: "I need Docker Desktop for the new microservices project. Admin rights are required for the installation.",
    priority: "low",
    category: "software",
    ageHours: 30,
    steps: [{ after: 5, by: "priya", status: "in_progress" }],
  },
  {
    by: "ananya",
    title: "Cannot print to the 3rd floor printer",
    description: "Print jobs to FLOOR3-HP-02 stay in the queue and never print. Other people on the floor have the same problem.",
    priority: "medium",
    category: "hardware",
    ageHours: 50,
    steps: [
      { after: 1, by: "rahul", status: "in_progress" },
      { after: 3, by: "rahul", comment: "The print server queue was stuck. I restarted the spooler service." },
      { after: 4, by: "rahul", status: "resolved" },
    ],
  },
  {
    by: "vikram",
    title: "Outlook keeps asking for my password",
    description: "Outlook prompts for credentials every few minutes after the password rotation last week.",
    priority: "medium",
    category: "software",
    ageHours: 74,
    steps: [
      { after: 1, by: "priya", status: "in_progress" },
      { after: 2, by: "priya", comment: "Cleared the cached credentials in Credential Manager. Please confirm it stays signed in." },
      { after: 20, by: "priya", status: "resolved" },
      { after: 24, by: "vikram", status: "closed" },
    ],
  },
  {
    by: "neha",
    title: "Request: second monitor",
    description: "I would like a second 24 inch monitor for my desk to work with the design tools.",
    priority: "low",
    category: "hardware",
    ageHours: 120,
    steps: [
      { after: 2, by: "admin", assign: "rahul" },
      { after: 6, by: "rahul", status: "in_progress" },
      { after: 30, by: "rahul", status: "resolved" },
      { after: 40, by: "neha", status: "closed" },
    ],
  },
  {
    by: "siddharth",
    title: "Wi-Fi is very slow in meeting room B",
    description: "Video calls in meeting room B freeze constantly. Speed test shows under 2 Mbps.",
    priority: "high",
    category: "network",
    ageHours: 150,
    steps: [
      { after: 1, by: "priya", status: "in_progress" },
      { after: 2, by: "priya", comment: "The access point in that room is overloaded. Checking channel allocation.", internal: true },
      { after: 20, by: "priya", status: "resolved" },
    ],
  },
  {
    by: "ananya",
    title: "Reset my Jira password",
    description: "I locked myself out of Jira after too many attempts. The self-service reset email never arrives.",
    priority: "urgent",
    category: "access",
    ageHours: 200,
    steps: [
      { after: 1, by: "rahul", status: "in_progress" },
      { after: 2, by: "rahul", status: "resolved" },
      { after: 5, by: "ananya", status: "closed" },
    ],
  },
  {
    by: "vikram",
    title: "Blue screen when connecting the docking station",
    description: "The laptop crashes with a blue screen (DRIVER_IRQL_NOT_LESS_OR_EQUAL) as soon as the dock is connected.",
    priority: "high",
    category: "hardware",
    ageHours: 5,
  },
  {
    by: "neha",
    title: "Adobe licence expired",
    description: "Photoshop says my licence has expired and I cannot open any files.",
    priority: "medium",
    category: "software",
    ageHours: 3,
  },
  {
    by: "siddharth",
    title: "Access to the shared finance drive",
    description: "I moved to the finance operations team and need access to the shared finance drive.",
    priority: "low",
    category: "access",
    ageHours: 12,
    steps: [{ after: 2, by: "priya", assign: "priya" }],
  },
  {
    by: "ananya",
    title: "Monitor flickers after the Windows update",
    description: "My external monitor flickers every few seconds since the last Windows update.",
    priority: "medium",
    category: "hardware",
    ageHours: 40,
    steps: [
      { after: 1, by: "rahul", status: "in_progress" },
      { after: 2, by: "rahul", comment: "Rolled back the graphics driver. Let me know if the flicker is gone." },
    ],
  },
  {
    by: "vikram",
    title: "Teams notifications not showing",
    description: "I do not get desktop notifications for Teams messages, only the badge in the taskbar.",
    priority: "low",
    category: "software",
    ageHours: 6,
  },
  {
    by: "neha",
    title: "New joiner laptop setup for next Monday",
    description: "A new designer joins on Monday. Please prepare a laptop with the standard image and design tools.",
    priority: "high",
    category: "hardware",
    ageHours: 2,
    steps: [{ after: 0.5, by: "admin", assign: "priya" }],
  },
  // Older, finished tickets so the dashboard's 14-day chart has history to show.
  {
    by: "vikram",
    title: "Request: VS Code licence for the new team",
    description: "Three new developers need the licensed editor extensions installed on their laptops.",
    priority: "low",
    category: "software",
    ageHours: 290,
    steps: [
      { after: 3, by: "rahul", status: "in_progress" },
      { after: 20, by: "rahul", status: "resolved" },
      { after: 24, by: "vikram", status: "closed" },
    ],
  },
  {
    by: "neha",
    title: "Cannot connect to the office printer from my Mac",
    description: "The Mac finds FLOOR2-HP-01 but jobs fail with a driver error.",
    priority: "medium",
    category: "hardware",
    ageHours: 245,
    steps: [
      { after: 2, by: "priya", status: "in_progress" },
      { after: 5, by: "priya", comment: "Installed the vendor driver. Please try printing again.", internal: false },
      { after: 9, by: "priya", status: "resolved" },
      { after: 30, by: "neha", status: "closed" },
    ],
  },
  {
    by: "siddharth",
    title: "Shared mailbox missing in Outlook",
    description: "The support@ shared mailbox disappeared from my Outlook sidebar yesterday.",
    priority: "medium",
    category: "access",
    ageHours: 225,
    steps: [
      { after: 1, by: "rahul", status: "in_progress" },
      { after: 4, by: "rahul", status: "resolved" },
    ],
  },
  {
    by: "ananya",
    title: "VPN certificate expires next week",
    description: "My VPN client shows a warning that the device certificate expires in 6 days.",
    priority: "high",
    category: "network",
    ageHours: 170,
    steps: [
      { after: 1, by: "priya", status: "in_progress" },
      { after: 3, by: "priya", status: "resolved" },
      { after: 20, by: "ananya", status: "closed" },
    ],
  },
  {
    by: "vikram",
    title: "Slack desktop app crashes on start",
    description: "Slack closes immediately after the splash screen since the last update.",
    priority: "low",
    category: "software",
    ageHours: 100,
    steps: [
      { after: 2, by: "rahul", status: "in_progress" },
      { after: 6, by: "rahul", status: "resolved" },
    ],
  },
];

async function main() {
  await db.execute(sql`truncate table ${users} restart identity cascade`);

  const passwordHash = await hashPassword(PASSWORD);
  const rows = await db
    .insert(users)
    .values(PEOPLE.map(({ name, email, role }) => ({ name, email, role, passwordHash })))
    .returning({ id: users.id, email: users.email, role: users.role });

  const byKey = Object.fromEntries(
    PEOPLE.map((p) => {
      const row = rows.find((r) => r.email === p.email)!;
      return [p.key, { id: row.id, role: row.role } satisfies Viewer];
    }),
  ) as Record<Key, Viewer>;

  const now = Date.now();
  let steps = 0;

  for (const spec of SPECS) {
    const createdAt = new Date(now - spec.ageHours * HOUR);
    const ticket = await createTicket(
      byKey[spec.by],
      { title: spec.title, description: spec.description, priority: spec.priority, category: spec.category },
      createdAt,
    );

    for (const step of spec.steps ?? []) {
      const at = new Date(createdAt.getTime() + step.after * HOUR);
      const actor = byKey[step.by];
      if ("comment" in step) {
        await addComment(actor, ticket.id, { body: step.comment, isInternal: step.internal ?? false }, at);
      } else {
        await updateTicket(
          actor,
          ticket.id,
          { status: step.status, assigneeId: step.assign ? byKey[step.assign].id : undefined },
          at,
        );
      }
      steps++;
    }
  }

  console.log(`Seeded ${PEOPLE.length} users, ${SPECS.length} tickets and ${steps} follow-up actions.`);
  console.log(`Sign in with any demo email and the password ${PASSWORD}.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
