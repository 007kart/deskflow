// Regenerates the README screenshots against a running, seeded instance:
//   npm run db:seed && npm run build && npm start   (in one terminal)
//   BASE_URL=http://localhost:3000 npx tsx scripts/screenshots.ts
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = "docs/screenshots";
const PASSWORD = "Demo@1234";

async function main() {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });

  async function session(email: string) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/login`);
    if (email) {
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(PASSWORD);
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.getByTestId("current-user").waitFor();
    }
    return { context, page };
  }

  const anon = await session("");
  await anon.page.screenshot({ path: `${OUT}/login.png` });
  await anon.context.close();

  const agent = await session("agent@deskflow.dev");
  await agent.page.goto(`${BASE_URL}/dashboard`);
  await agent.page.screenshot({ path: `${OUT}/dashboard.png` });
  await agent.page.goto(`${BASE_URL}/tickets`);
  await agent.page.screenshot({ path: `${OUT}/tickets.png` });
  await agent.page.goto(`${BASE_URL}/tickets/3`);
  await agent.page.screenshot({ path: `${OUT}/ticket-detail.png`, fullPage: true });
  await agent.context.close();

  const customer = await session("customer@deskflow.dev");
  await customer.page.goto(`${BASE_URL}/tickets/new`);
  await customer.page.screenshot({ path: `${OUT}/new-ticket.png` });
  await customer.context.close();

  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
