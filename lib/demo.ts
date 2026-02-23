function parseBoolean(value: string | undefined) {
  if (!value) return false;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

const isProduction = process.env.NODE_ENV === "production";
const demoRequested = parseBoolean(process.env.DEMO_MODE) || parseBoolean(process.env.NEXT_PUBLIC_DEMO_MODE);

if (isProduction && demoRequested) {
  console.error("[SECURITY] Demo mode requested in production. Demo mode has been force-disabled.");
}

export const isDemoMode = demoRequested && !isProduction;
