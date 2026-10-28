import { defineConfig } from "@playwright/test";

// End-to-end tests against the dev servers (npm run dev). An already-running pair on :5173/:8787 is reused.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  workers: 1,
  retries: 0,
  use: {
    baseURL: "http://localhost:5173",
    channel: "chrome",
    viewport: { width: 1920, height: 1080 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:5173",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
