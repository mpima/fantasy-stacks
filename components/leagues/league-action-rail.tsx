"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { ApiClientError, parseApiResponse, resolveApiConflictMessage } from "@/lib/api/client";

type LeagueActionRailProps = {
  leagueId: string;
  canManageTeams: boolean;
  checklistComplete: number;
  checklistTotal: number;
};

type ScoreResponse = {
  matchupsUpdated?: number;
  teamsUpdated?: number;
  standingsChanged?: number;
};

export function LeagueActionRail({ leagueId, canManageTeams, checklistComplete, checklistTotal }: LeagueActionRailProps) {
  const router = useRouter();
  const { push } = useToast();
  const [isRunningScore, setIsRunningScore] = useState(false);

  async function handleRunScoring() {
    setIsRunningScore(true);
    try {
      const response = await fetch(`/api/cron/score?leagueId=${encodeURIComponent(leagueId)}`, {
        method: "POST",
      });
      const { data: payload } = await parseApiResponse<ScoreResponse>(response);

      const matchupsUpdated = payload.matchupsUpdated ?? 0;
      const teamsUpdated = payload.teamsUpdated ?? 0;
      const standingsChanged = payload.standingsChanged ?? 0;
      push({
        title: "Scoring complete",
        description: `${matchupsUpdated} matchups updated · ${teamsUpdated} teams recalculated · ${standingsChanged} standings changes.`,
        tone: "success",
      });
      router.refresh();
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? resolveApiConflictMessage(error)
          : error instanceof Error
            ? error.message
            : "Unable to run scoring.";
      push({ title: "Scoring failed", description: message, tone: "error" });
    } finally {
      setIsRunningScore(false);
    }
  }

  return (
    <>
      <Card className="sticky top-20 z-20 hidden p-3 sm:block sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            Operations · {checklistComplete}/{checklistTotal} core flows active
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button href={`/leagues/${leagueId}/draft`} size="sm">
              Draft room
            </Button>
            {canManageTeams ? (
              <Button href="#teams" size="sm" intent="secondary">
                Create team
              </Button>
            ) : null}
            <Button type="button" size="sm" intent="secondary" onClick={handleRunScoring} disabled={isRunningScore}>
              {isRunningScore ? "Running..." : "Run scoring"}
            </Button>
            <Button href="#transactions" size="sm" intent="secondary">
              Transactions
            </Button>
            <Button href="/help" size="sm" intent="ghost">
              Help
            </Button>
          </div>
        </div>
      </Card>

      <div className="fixed bottom-4 left-0 right-0 z-30 px-4 sm:hidden">
        <Card className="p-2.5">
          <div className="flex items-center gap-2 overflow-x-auto">
            <Button href={`/leagues/${leagueId}/draft`} size="sm">
              Draft
            </Button>
            {canManageTeams ? (
              <Button href="#teams" size="sm" intent="secondary">
                Team
              </Button>
            ) : null}
            <Button href="#transactions" size="sm" intent="secondary">
              Trades
            </Button>
            <Button type="button" size="sm" intent="secondary" onClick={handleRunScoring} disabled={isRunningScore}>
              {isRunningScore ? "..." : "Score"}
            </Button>
            <Button href="/help" size="sm" intent="ghost">
              Help
            </Button>
          </div>
        </Card>
      </div>
    </>
  );
}
