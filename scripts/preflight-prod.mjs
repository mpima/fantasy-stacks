import fs from "node:fs";
import path from "node:path";

const REQUIRED_ENV_VARS = [
  "DATABASE_URL",
  "NEXTAUTH_URL",
  "NEXTAUTH_SECRET",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "CRON_SECRET",
];

const RECOMMENDED_ENV_VARS = ["FINNHUB_API_KEY"];

const PLACEHOLDER_PATTERNS = [
  /^replace[-_]/i,
  /^replace me$/i,
  /^replacewith/i,
  /^your[-_]/i,
  /^change[-_]?me$/i,
  /^test[-_]/i,
  /^example/i,
  /^set-a-shared-code$/i,
  /^1234$/,
  /^dev-only-shared-code$/i,
];

function loadEnvFiles() {
  for (const filename of [".env.local", ".env"]) {
    const filepath = path.join(process.cwd(), filename);
    if (!fs.existsSync(filepath)) {
      continue;
    }

    const lines = fs.readFileSync(filepath, "utf8").split(/\r?\n/);
    for (const line of lines) {
      if (!line || line.trim().startsWith("#")) {
        continue;
      }

      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!match) {
        continue;
      }

      const key = match[1];
      const value = match[2]?.trim().replace(/^["']|["']$/g, "");
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}

function normalizeValue(raw) {
  if (typeof raw !== "string") {
    return "";
  }

  const trimmed = raw.trim();
  return trimmed.replace(/^["']|["']$/g, "");
}

function isPlaceholder(value) {
  if (!value) {
    return true;
  }

  return PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(value));
}

const errors = [];
const warnings = [];

loadEnvFiles();

for (const envKey of REQUIRED_ENV_VARS) {
  const value = normalizeValue(process.env[envKey]);
  if (!value) {
    errors.push(`${envKey} is missing.`);
    continue;
  }
  if (isPlaceholder(value)) {
    errors.push(`${envKey} is using a placeholder value.`);
  }
}

for (const envKey of RECOMMENDED_ENV_VARS) {
  const value = normalizeValue(process.env[envKey]);
  if (!value || isPlaceholder(value)) {
    warnings.push(`${envKey} is not configured with a production value (recommended for live market data).`);
  }
}

const demoMode = normalizeValue(process.env.DEMO_MODE).toLowerCase();
const publicDemoMode = normalizeValue(process.env.NEXT_PUBLIC_DEMO_MODE).toLowerCase();
if (["1", "true", "yes", "on"].includes(demoMode)) {
  errors.push("DEMO_MODE must be false in production.");
}
if (["1", "true", "yes", "on"].includes(publicDemoMode)) {
  errors.push("NEXT_PUBLIC_DEMO_MODE must be false in production.");
}

if (errors.length > 0) {
  console.error("Production preflight failed:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  if (warnings.length > 0) {
    console.error("Warnings:");
    for (const warning of warnings) {
      console.error(`- ${warning}`);
    }
  }
  process.exit(1);
}

console.log("Production preflight passed.");
if (warnings.length > 0) {
  console.log("Warnings:");
  for (const warning of warnings) {
    console.log(`- ${warning}`);
  }
}
