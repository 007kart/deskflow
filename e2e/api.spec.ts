import { expect, test } from "@playwright/test";
import { ACCOUNTS, PASSWORD } from "./helpers";

test.describe("REST API", () => {
  test("health check is public", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", database: "up" });
  });

  test("rejects anonymous requests", async ({ request }) => {
    expect((await request.get("/api/tickets")).status()).toBe(401);
  });

  test("a signed-in browser session can list, create and update through the API", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(ACCOUNTS.agent.email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByTestId("current-user")).toBeVisible();

    const list = await page.request.get("/api/tickets?status=open");
    expect(list.status()).toBe(200);
    expect((await list.json()).total).toBeGreaterThan(0);

    const created = await page.request.post("/api/tickets", {
      data: { title: "Created via the API", description: "Posted by the Playwright API test.", priority: "low", category: "other" },
    });
    expect(created.status()).toBe(201);
    const { id } = await created.json();

    const patched = await page.request.patch(`/api/tickets/${id}`, { data: { status: "resolved" } });
    expect(patched.status()).toBe(200);
    expect((await patched.json()).status).toBe("resolved");

    const invalid = await page.request.patch(`/api/tickets/${id}`, { data: { status: "open" } });
    expect(invalid.status()).toBe(422);
  });
});
