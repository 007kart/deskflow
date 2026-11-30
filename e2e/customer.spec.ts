import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test.describe("customer", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, "customer");
  });

  test("only sees their own tickets", async ({ page }) => {
    await page.goto("/tickets");
    await expect(page.getByRole("heading", { name: "My tickets" })).toBeVisible();
    await expect(page.getByRole("link", { name: /VPN disconnects every few minutes/ })).toBeVisible();
    await expect(page.getByText("Production database access for the reporting team")).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "Requester" })).toHaveCount(0);
  });

  test("gets a 404 for another customer's ticket and for the staff dashboard", async ({ page }) => {
    await page.goto("/tickets/2");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  test("does not show the Dashboard link", async ({ page }) => {
    await expect(page.getByRole("link", { name: "Dashboard" })).toHaveCount(0);
  });

  test("raises a ticket and comments on it", async ({ page }) => {
    const title = `Cannot open shared drive ${Date.now()}`;

    await page.getByRole("link", { name: "New ticket" }).first().click();
    await page.getByLabel("Title").fill("Hi");
    await page.getByLabel("Description").fill("short");
    await page.getByRole("button", { name: "Submit ticket" }).click();
    await expect(page.getByText("Title must be at least 5 characters.")).toBeVisible();
    await expect(page.getByText("Describe the issue in at least 10 characters.")).toBeVisible();

    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Description").fill("The Z: drive shows 'access denied' since this morning.");
    await page.getByLabel("Category").selectOption("access");
    await page.getByLabel("Priority").selectOption("urgent");
    await page.getByRole("button", { name: "Submit ticket" }).click();

    await expect(page).toHaveURL(/\/tickets\/\d+$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(title);
    await expect(page.getByText("Urgent", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Ananya Iyer opened the ticket with urgent priority")).toBeVisible();

    await page.getByLabel("Add a comment").fill("Adding my manager in copy, he approved this.");
    await page.getByRole("button", { name: "Post comment" }).click();
    await expect(page.getByText("Adding my manager in copy, he approved this.")).toBeVisible();
    await expect(page.getByLabel("Add a comment")).toHaveValue("");

    // Customers can't see staff-only controls or the internal-note checkbox.
    await expect(page.getByLabel("Priority")).toHaveCount(0);
    await expect(page.getByLabel("Internal note (hidden from the requester)")).toHaveCount(0);
  });

  test("confirms a resolved ticket, which closes it", async ({ page }) => {
    // Seeded ticket 5 ("Cannot print to the 3rd floor printer") is resolved.
    await page.goto("/tickets/5");
    await page.getByLabel("Status").selectOption("closed");
    await page.getByRole("button", { name: "Save changes" }).click();

    await expect(page.getByText("This ticket is closed, so new comments are disabled.")).toBeVisible();
    await expect(page.getByText("Ananya Iyer changed status from Resolved to Closed")).toBeVisible();
  });

  test("filters and searches their tickets", async ({ page }) => {
    await page.goto("/tickets");
    await page.getByLabel("Search tickets").fill("monitor");
    await expect(page).toHaveURL(/q=monitor/);
    await expect(page.getByRole("link", { name: /Monitor flickers/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /VPN disconnects/ })).toHaveCount(0);

    await page.getByLabel("Search tickets").fill("zzzz-nothing");
    await expect(page.getByText("No tickets found")).toBeVisible();
  });
});
