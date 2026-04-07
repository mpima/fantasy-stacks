"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

type LeaguePresenceTrackerProps = {
  leagueId: string;
  leagueName: string;
};

export function LeaguePresenceTracker({ leagueId, leagueName }: LeaguePresenceTrackerProps) {
  const pathname = usePathname();

  useEffect(() => {
    const payload = {
      leagueId,
      leagueName,
      path: pathname ?? `/leagues/${leagueId}`,
      visitedAt: Date.now(),
    };
    localStorage.setItem("fs:last-league", JSON.stringify(payload));
  }, [leagueId, leagueName, pathname]);

  return null;
}
