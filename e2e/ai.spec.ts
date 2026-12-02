import { expect, test } from "@playwright/test";
import { signIn, signOut } from "./helpers";

// OpenAI is a local stub here (see playwright.config.ts), so these run the real request code,
// the background embedding job and the pgvector search end to end.
test.describe("AI assist", () => {
  test("agent generates a summary on the ticket page", async ({ page }) => {
    await signIn(page, "agent");
    await page.goto("/tickets/1");

    const panel = page.getByRole("region", { name: "AI summary" });
    await expect(panel.getByText("No summary yet")).toBeVisible();
    await panel.getByRole("button", { name: "Generate summary" }).click();

    await expect(panel.getByTestId("ai-summary")).toContainText('Fake summary of "VPN disconnects every few minutes"');
    await expect(panel.getByRole("button", { name: "Refresh summary" })).toBeVisible();

    // It is stored, so it is still there after a reload.
    await page.reload();
    await expect(page.getByTestId("ai-summary")).toContainText("VPN disconnects");
  });

  test("a new ticket is embedded in the background and then shows up as similar", async ({ page }) => {
    await signIn(page, "customer");
    const title = `VPN disconnects on the office wifi ${Date.now()}`;
    const created = await page.request.post("/api/tickets", {
      data: {
        title,
        description: "The corporate VPN drops every few minutes and I have to reconnect.",
        priority: "medium",
        category: "network",
      },
    });
    expect(created.status()).toBe(201);
    await signOut(page);

    await signIn(page, "agent");
    await page.goto("/tickets/1");
    const similar = page.getByRole("region", { name: "Similar tickets" });
    // The embedding is written after the response, so give it a moment.
    await expect(async () => {
      await page.reload();
      await expect(similar.getByRole("link", { name: new RegExp(title) })).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await expect(similar.getByText(/\d+% match/).first()).toBeVisible();
  });

  test("customers never see the AI panels or the AI endpoints", async ({ page }) => {
    await signIn(page, "customer");
    await page.goto("/tickets/1");
    await expect(page.getByRole("heading", { name: "Conversation" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "AI summary" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Similar tickets" })).toHaveCount(0);

    expect((await page.request.post("/api/tickets/1/summary")).status()).toBe(403);
    expect((await page.request.get("/api/tickets/1/similar")).status()).toBe(403);
  });
});
