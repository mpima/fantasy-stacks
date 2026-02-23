import { NextResponse } from "next/server";
import { runScoringCycle } from "@/lib/scoring";

function readBearerToken(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return null;
  }
  return authorization.slice("Bearer ".length).trim();
}

function isCronAuthorized(request: Request) {
  const configuredSecret = process.env.CRON_SECRET;
  if (process.env.NODE_ENV !== "production") {
    return true;
  }

  if (!configuredSecret) {
    return false;
  }

  const bearer = readBearerToken(request);
  const headerSecret = request.headers.get("x-cron-secret");
  return bearer === configuredSecret || headerSecret === configuredSecret;
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production" && !process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET is required in production" }, { status: 500 });
  }

  if (!isCronAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const leagueId = searchParams.get("leagueId") ?? undefined;
    const summary = await runScoringCycle({ leagueId });
    return NextResponse.json(summary);
  } catch (error) {
    console.error("Scoring job failed", error);
    return NextResponse.json({ error: "Failed to run scoring cycle" }, { status: 500 });
  }
}
