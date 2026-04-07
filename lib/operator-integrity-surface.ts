import "server-only";

import { cookies, headers } from "next/headers";
import { parseApiResponse } from "@/lib/api/client";
import type { LeagueIntegrityOperatorReport } from "@/lib/integrity-report";
import type { IntegrityRepairResult } from "@/lib/internal-repairs";

function resolveFallbackOrigin() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  if (configured) {
    return configured;
  }

  return "http://127.0.0.1:3000";
}

async function getRequestOrigin() {
  const requestHeaders = await headers();
  const forwardedHost = requestHeaders.get("x-forwarded-host");
  const host = forwardedHost ?? requestHeaders.get("host");
  const forwardedProto = requestHeaders.get("x-forwarded-proto");

  if (!host) {
    return resolveFallbackOrigin();
  }

  const protocol =
    forwardedProto ??
    (process.env.NODE_ENV === "development" ? "http" : "https");

  return `${protocol}://${host}`;
}

async function buildForwardHeaders(includeInternalSecret: boolean) {
  const cookieStore = await cookies();
  const forwarded = new Headers();
  const cookieHeader = cookieStore.toString();

  if (cookieHeader) {
    forwarded.set("cookie", cookieHeader);
  }

  if (includeInternalSecret && process.env.INTERNAL_OPERATIONS_SECRET) {
    forwarded.set(
      "x-internal-operations-secret",
      process.env.INTERNAL_OPERATIONS_SECRET
    );
  }

  return forwarded;
}

export async function getOperatorIntegrityReport(
  leagueId: string,
  options?: { teamId?: string }
) {
  const origin = await getRequestOrigin();
  const query = options?.teamId
    ? `?teamId=${encodeURIComponent(options.teamId)}`
    : "";
  const response = await fetch(
    `${origin}/api/leagues/${leagueId}/integrity${query}`,
    {
      method: "GET",
      headers: await buildForwardHeaders(false),
      cache: "no-store",
    }
  );

  const { data } = await parseApiResponse<LeagueIntegrityOperatorReport>(response);
  return data;
}

export async function executeOperatorIntegrityRepair(
  leagueId: string,
  payload: Record<string, unknown>
) {
  const origin = await getRequestOrigin();
  const headersToForward = await buildForwardHeaders(true);
  headersToForward.set("Content-Type", "application/json");

  const response = await fetch(
    `${origin}/api/internal/leagues/${leagueId}/integrity/repair`,
    {
      method: "POST",
      headers: headersToForward,
      body: JSON.stringify(payload),
      cache: "no-store",
    }
  );

  const { data } = await parseApiResponse<IntegrityRepairResult>(response);
  return data;
}
