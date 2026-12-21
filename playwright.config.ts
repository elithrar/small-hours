import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4199";

export default defineConfig({
  testDir: "./test",
  testMatch: "**/*.spec.ts",
  workers: 1,
  use: {
    actionTimeout: 7000,
    baseURL,
    timezoneId: "America/New_York",
    viewport: { width: 390, height: 844 },
  },
  forbidOnly: !!process.env.CI,
  projects: [
    { name: "Chromium", use: { browserName: "chromium", isMobile: true, hasTouch: true } },
    { name: "WebKit", use: { browserName: "webkit", isMobile: true, hasTouch: true } },
    { name: "Firefox", use: { browserName: "firefox" } },
  ],
  webServer: {
    command: "npm run preview -- --port 4199 --host 127.0.0.1",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
