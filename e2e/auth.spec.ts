import { expect, test } from "@playwright/test";
import { ACCOUNTS, PASSWORD, signIn, signOut } from "./helpers";

test.describe("authentication", () => {
  test("redirects visitors to the sign-in page and back after login", async ({ page }) => {
    await page.goto("/tickets/1");
    await expect(page).toHaveURL(/\/login\?next=%2Ftickets%2F1/);

    await page.getByLabel("Email").fill(ACCOUNTS.customer.email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page).toHaveURL(/\/tickets\/1$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("VPN disconnects every few minutes");
  });

  test("shows an error for a wrong password and keeps the email", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(ACCOUNTS.agent.email);
    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.locator("form").getByRole("alert").filter({ hasText: "Email or password is incorrect." })).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveValue(ACCOUNTS.agent.email);
  });

  test("validates the form before hitting the database", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Enter a valid email address.")).toBeVisible();
    await expect(page.getByText("Password is required.")).toBeVisible();
  });

  test("lets a new customer register, then sign out and back in", async ({ page }) => {
    const email = `new.user.${Date.now()}@example.com`;

    await page.goto("/register");
    await page.getByLabel("Full name").fill("Meera Pillai");
    await page.getByLabel("Work email").fill(email);
    await page.getByLabel("Password").fill("Passw0rd1");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page.getByTestId("current-user")).toHaveText("Meera Pillai");
    await expect(page.getByRole("heading", { name: "My tickets" })).toBeVisible();
    await expect(page.getByText("No tickets found")).toBeVisible();

    await signOut(page);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("Passw0rd1");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByTestId("current-user")).toHaveText("Meera Pillai");
  });

  test("rejects registering an email that is already taken", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Full name").fill("Someone Else");
    await page.getByLabel("Work email").fill(ACCOUNTS.customer.email);
    await page.getByLabel("Password").fill("Passw0rd1");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.locator("form").getByRole("alert").filter({ hasText: "An account with this email already exists." })).toBeVisible();
  });

  test("signing out ends the session", async ({ page }) => {
    await signIn(page, "agent");
    await signOut(page);
    await page.goto("/tickets");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("sign-in lockout", () => {
  test("blocks an email after five wrong passwords, with the same message for unknown emails", async ({ page }) => {
    // An address with no account: the lockout must not reveal whether it exists.
    const email = `nobody-${Date.now()}@example.com`;
    await page.goto("/login");

    for (let attempt = 1; attempt <= 5; attempt++) {
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(`wrong-${attempt}`);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page.locator("form").getByRole("alert")).toHaveText("Email or password is incorrect.");
      // React clears the password field once the action has finished, so this waits for each attempt
      // to be fully processed (the message alone looks the same every time).
      await expect(page.getByLabel("Password")).toHaveValue("");
    }

    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("wrong-6");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.locator("form").getByRole("alert")).toContainText("Too many failed attempts. Try again in 15 minutes.");
  });
});

test.describe("demo mode", () => {
  test("one click signs in as each role and lands on the right page", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Try the demo" })).toBeVisible();

    await page.getByRole("button", { name: /Continue as Support agent/ }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByTestId("current-user")).toHaveText(ACCOUNTS.agent.name);
    await signOut(page);

    await page.getByRole("button", { name: /Continue as Customer/ }).click();
    await expect(page).toHaveURL(/\/tickets$/);
    await expect(page.getByTestId("current-user")).toHaveText(ACCOUNTS.customer.name);
    await expect(page.getByRole("link", { name: "Dashboard" })).toHaveCount(0);
  });
});
