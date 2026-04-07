"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type LeagueSummary = {
  id: string;
  name: string;
};

type ResumeLeagueStripProps = {
  leagues: LeagueSummary[];
};

type LastLeaguePayload = {
  leagueId: string;
  leagueName: string;
  path: string;
  visitedAt: number;
};

function formatRelative(visitedAt: number) {
  const diffMs = Date.now() - visitedAt;
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function readLastLeaguePayload(): LastLeaguePayload | null {
  if (typeof window === "undefined") {
    return null;
  }

  const raw = window.localStorage.getItem("fs:last-league");
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<LastLeaguePayload>;
    if (typeof parsed.leagueId !== "string" || !parsed.leagueId) {
      return null;
    }

    return {
      leagueId: parsed.leagueId,
      leagueName: typeof parsed.leagueName === "string" && parsed.leagueName ? parsed.leagueName : "League",
      path: typeof parsed.path === "string" && parsed.path ? parsed.path : `/leagues/${parsed.leagueId}`,
      visitedAt: typeof parsed.visitedAt === "number" ? parsed.visitedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function ResumeLeagueStrip({ leagues }: ResumeLeagueStripProps) {
  const [payload] = useState<LastLeaguePayload | null>(readLastLeaguePayload);

  const leagueExists = useMemo(() => {
    if (!payload) return false;
    return leagues.some((league) => league.id === payload.leagueId);
  }, [leagues, payload]);

  if (!payload || !leagueExists) {
    return null;
  }

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Resume where you left off</p>
          <p className="text-sm text-foreground">
            {payload.leagueName} · <span className="num text-xs text-muted-foreground">{formatRelative(payload.visitedAt)}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button href={payload.path || `/leagues/${payload.leagueId}`} size="sm">
            Continue
          </Button>
          <Link href={`/leagues/${payload.leagueId}/draft`} className="text-sm text-muted-foreground transition-colors hover:text-foreground">
            Draft room
          </Link>
        </div>
      </div>
    </Card>
  );
}
