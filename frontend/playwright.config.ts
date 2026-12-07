import { defineConfig, devices } from "@playwright/test";

/**
 * E2E runs against a running stack (compose test stack in CI / `make e2e`).
 * - E2E_BASE_URL: app origin (gateway), default http://localhost:8080
 * - E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD: bootstrap admin of that stack
 * - PW_CHANNEL: optional installed browser channel (e.g. "chrome") instead of
 *   the Playwright-managed Chromium.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0, // flaky tests must be fixed, not retried away
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL },
    },
    {
      name: "mobile",
      use: { ...devices["Pixel 7"], channel: process.env.PW_CHANNEL },
      grep: /@mobile/,
    },
  ],
});
