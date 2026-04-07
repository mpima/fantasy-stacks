import { logApiInfo } from "@/lib/api/logger";

export async function register() {
  const requestId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : "instrumentation";

  logApiInfo({
    component: "instrumentation",
    event: "service_boot",
    requestId,
    method: "BOOT",
    path: "instrumentation",
    success: true,
  });
}
