import { expect, test } from "@playwright/test";
import { signIn, signOut } from "./helpers";

test.describe("support staff", () => {
  test("agent sees the dashboard with live numbers", async ({ page }) => {
    await signIn(page, "agent");
    await page.getByRole("link", { name: "Dashboard" }).click();

    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    for (const label of ["Open", "In progress", "SLA breached", "Unassigned", "SLA compliance", "Avg. resolution time"]) {
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
    }
    // The seeded urgent ticket that has been open for 11h is past its 4h deadline.
    await expect(page.locator('[data-kpi="SLA breached"] [data-testid="kpi-value"]')).toHaveText(/^[1-9]/);
    await expect(page.getByRole("heading", { name: "Recent activity" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Tickets over the last 14 days" })).toBeVisible();
    await expect(page.getByTestId("trend-chart")).toHaveAccessibleName(/\d+ created and \d+ resolved/);
  });

  test("agent sees every ticket and the requester column, and can filter", async ({ page }) => {
    await signIn(page, "agent");
    await page.goto("/tickets");
    await expect(page.getByRole("heading", { name: "All tickets" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Requester" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Production database access/ })).toBeVisible();

    await page.getByLabel("Filter by priority").selectOption("urgent");
    await expect(page).toHaveURL(/priority=urgent/);
    await expect(page.getByRole("link", { name: /Production database access/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Teams notifications/ })).toHaveCount(0);

    await page.goto("/tickets?q=DF-0003");
    await expect(page.getByRole("link", { name: /Laptop battery drains/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /Production database access/ })).toHaveCount(0);
  });

  test("agent picks up a ticket, which assigns it and logs the change", async ({ page }) => {
    await signIn(page, "agent");
    await page.goto("/tickets/2"); // Production database access, open and unassigned

    await page.getByLabel("Status").selectOption("in_progress");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Ticket updated." })).toBeVisible();
    await expect(page.getByLabel("Status")).toHaveValue("in_progress");

    await expect(page.getByText("Priya Nair changed status from Open to In progress")).toBeVisible();
    await expect(page.getByText("Priya Nair assigned the ticket to Priya Nair")).toBeVisible();
  });

  test("changing priority updates the ticket", async ({ page }) => {
    await signIn(page, "agent");
    await page.goto("/tickets/14"); // Teams notifications, low priority

    await page.getByLabel("Priority").selectOption("high");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Priya Nair changed priority from Low to High")).toBeVisible();
  });

  test("internal notes are visible to staff but never to the customer", async ({ page }) => {
    const note = `Escalated to the network team ${Date.now()}`;

    await signIn(page, "agent");
    await page.goto("/tickets/1");
    await page.getByLabel("Add a comment").fill(note);
    await page.getByLabel("Internal note (hidden from the requester)").check();
    await page.getByRole("button", { name: "Post comment" }).click();
    await expect(page.getByText(note)).toBeVisible();
    await expect(page.getByText("Internal note", { exact: true })).toBeVisible();
    await signOut(page);

    await signIn(page, "customer");
    await page.goto("/tickets/1");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("VPN disconnects");
    await expect(page.getByText(note)).toHaveCount(0);
    await expect(page.getByText("added an internal note")).toHaveCount(0);
  });

  test("an admin can assign a ticket to any agent; an agent can't hand it to a colleague", async ({ page }) => {
    await signIn(page, "admin");
    await page.goto("/tickets/10"); // Blue screen when connecting the docking station
    await page.getByLabel("Assignee").selectOption({ label: "Rahul Singh" });
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Aarav Mehta assigned the ticket to Rahul Singh")).toBeVisible();
    await signOut(page);

    await signIn(page, "agent");
    await page.goto("/tickets/10");
    const options = await page.getByLabel("Assignee").locator("option").allTextContents();
    // Only the current assignee and themselves: no admin, no "Unassigned".
    expect(options).toEqual(["Rahul Singh", "Priya Nair"]);
  });
});
