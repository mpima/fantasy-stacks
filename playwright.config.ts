import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";

function readEnvVar(name: string) {
  if (process.env[name]) {
    return process.env[name];
  }

  for (const file of [".env.local", ".env"]) {
    const filepath = path.resolve(process.cwd(), file);
    if (!fs.existsSync(filepath)) {
      continue;
    }

    const lines = fs.readFileSync(filepath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!match || match[1] !== name) {
        continue;
      }

      const value = match[2]?.trim().replace(/^["']|["']$/g, "");
      if (value) {
        return value;
      }
    }
  }

  return undefined;
}

const authSecret = readEnvVar("AUTH_SHARED_SECRET") ?? "test-access-code";
const nextAuthSecret = readEnvVar("NEXTAUTH_SECRET") ?? "test-nextauth-secret";
const playwrightPort = Number(process.env.PLAYWRIGHT_PORT ?? 3100);
const playwrightBaseUrl = `http://127.0.0.1:${playwrightPort}`;
const webServerEnv: Record<string, string> = Object.fromEntries(
  Object.entries({
    ...process.env,
    AUTH_SHARED_SECRET: authSecret,
    NEXTAUTH_SECRET: nextAuthSecret,
    NEXTAUTH_URL: process.env.NEXTAUTH_URL ?? playwrightBaseUrl,
    DEMO_MODE: process.env.DEMO_MODE ?? "false",
    NEXT_PUBLIC_DEMO_MODE: process.env.NEXT_PUBLIC_DEMO_MODE ?? "false",
  }).filter((entry): entry is [string, string] => typeof entry[1] === "string")
);

// Prevent Node warning spam when parent env sets both FORCE_COLOR and NO_COLOR.
delete webServerEnv.NO_COLOR;

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 120_000,
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: playwrightBaseUrl,
    trace: "on-first-retry",
  },
  webServer: {
    command: `npx next dev --hostname 127.0.0.1 --port ${playwrightPort}`,
    url: playwrightBaseUrl,
    timeout: 120_000,
    reuseExistingServer: false,
    env: webServerEnv,
  },
});
