import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/browser",
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: "http://localhost:4193",
    channel: "chrome",
    screenshot: "only-on-failure",
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command:
      "pnpm --filter @silicon/web exec vite preview --port 4193 --strictPort",
    url: "http://localhost:4193",
    reuseExistingServer: false,
  },
});
