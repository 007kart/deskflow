import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/deskflow_e2e";
const SESSION_SECRET = "e2e-session-secret-that-is-at-least-32-chars";

// OpenAI is replaced by a local stub (tests/support/fake-openai.ts) so the AI features run end to end.
export const FAKE_OPENAI_PORT = 3199;
export const AI_ENV = {
  OPENAI_API_KEY: "test-key",
  OPENAI_BASE_URL: `http://127.0.0.1:${FAKE_OPENAI_PORT}/v1`,
};

// CI downloads Playwright's Chromium. Locally, use the Chrome that is already installed
// (set PW_CHANNEL="" to use the bundled Chromium instead).
const channel = process.env.PW_CHANNEL ?? (process.env.CI ? undefined : "chrome");

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // The tests share one seeded database, so they run in order.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel: channel || undefined } }],
  webServer: [
    {
      command: `npx tsx tests/support/fake-openai-cli.ts ${FAKE_OPENAI_PORT}`,
      // Any response, even the stub's 404, shows that it is listening.
      url: `http://127.0.0.1:${FAKE_OPENAI_PORT}/v1/health`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: `npx next start -p ${PORT}`,
      // /login doesn't touch the database, which globalSetup creates after the server starts.
      url: `http://localhost:${PORT}/login`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { DATABASE_URL: E2E_DATABASE_URL, SESSION_SECRET, DEMO_MODE: "true", ...AI_ENV },
    },
  ],
});
