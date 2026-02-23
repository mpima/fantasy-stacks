import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";

export async function GET() {
  const started = Date.now();
  let dbOk = false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch (error) {
    console.error("Health check DB failure", error);
  }

  const payload = {
    status: dbOk ? "ok" : "degraded",
    db: dbOk ? "ok" : "error",
    uptimeMs: process.uptime() * 1000,
    latencyMs: Date.now() - started,
    timestamp: new Date().toISOString(),
  };

  const status = dbOk ? 200 : 503;
  return NextResponse.json(payload, { status });
}
