import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  workers: 1,
  use: { screenshot: "only-on-failure", actionTimeout: 12_000 },
  webServer: [
    { command: "npm run dev -w @orderflow/customer-web", url: "http://localhost:5173", reuseExistingServer: !process.env.CI },
    { command: "npm run dev -w @orderflow/admin-web", url: "http://localhost:5174", reuseExistingServer: !process.env.CI },
  ],
});
