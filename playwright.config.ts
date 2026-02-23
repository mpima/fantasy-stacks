import { defineConfig } from "@playwright/test";

const authSecret = process.env.AUTH_SHARED_SECRET ?? "test-access-code";
const nextAuthSecret = process.env.NEXTAUTH_SECRET ?? "test-nextauth-secret";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 120_000,
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "on-first-retry",
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:3000",
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
    env: {
      ...process.env,
      AUTH_SHARED_SECRET: authSecret,
      NEXTAUTH_SECRET: nextAuthSecret,
      DEMO_MODE: process.env.DEMO_MODE ?? "false",
      NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE ?? "false",
    },
  },
});
