import { expect, type Page } from "@playwright/test";

export const PASSWORD = "Demo@1234";

export const ACCOUNTS = {
  admin: { email: "admin@deskflow.dev", name: "Aarav Mehta" },
  agent: { email: "agent@deskflow.dev", name: "Priya Nair" },
  customer: { email: "customer@deskflow.dev", name: "Ananya Iyer" },
} as const;

export async function signIn(page: Page, role: keyof typeof ACCOUNTS) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(ACCOUNTS[role].email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByTestId("current-user")).toHaveText(ACCOUNTS[role].name);
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
}
