import { HttpError } from "@/lib/http-error";

function envFlagEnabled(name: string) {
  return process.env[name]?.toLowerCase() === "true";
}

export function isAssetWriteApiEnabled() {
  return process.env.NODE_ENV !== "production" || envFlagEnabled("ENABLE_ASSET_WRITE_API");
}

export function assertAssetWriteApiEnabled() {
  if (isAssetWriteApiEnabled()) {
    return;
  }

  throw new HttpError(403, "Asset creation is disabled in this environment.", {
    code: "asset_write_disabled",
  });
}
