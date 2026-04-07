import { HttpError } from "@/lib/http-error";

function envFlagEnabled(name: string) {
  return process.env[name]?.toLowerCase() === "true";
}

export function isHoldingWriteApiEnabled() {
  return process.env.NODE_ENV !== "production" || envFlagEnabled("ENABLE_HOLDING_WRITE_API");
}

export function assertHoldingWriteApiEnabled() {
  if (isHoldingWriteApiEnabled()) {
    return;
  }

  throw new HttpError(403, "Raw holding writes are disabled in this environment.", {
    code: "holding_write_disabled",
  });
}
