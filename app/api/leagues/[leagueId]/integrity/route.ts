import { assertLeagueAccess, assertTeamInLeague, getRequiredUser } from "@/lib/authz";
import { runApiRoute } from "@/lib/api/response";
import { HttpError } from "@/lib/http-error";
import { getLeagueIntegrityOperatorReport } from "@/lib/integrity-report";

type LeagueIntegrityRouteParams = { params: Promise<{ leagueId: string }> };

export async function GET(request: Request, { params }: LeagueIntegrityRouteParams) {
  return runApiRoute({
    request,
    component: "league-integrity-route",
    event: "get_league_integrity",
    handler: async () => {
      const user = await getRequiredUser(request);
      const { leagueId } = await params;
      const league = await assertLeagueAccess(user.id, leagueId);
      if (league.ownerId !== user.id) {
        throw new HttpError(403, "Only the commissioner can inspect integrity diagnostics.", {
          code: "forbidden",
        });
      }

      const { searchParams } = new URL(request.url);
      const teamId = searchParams.get("teamId") ?? undefined;
      if (teamId) {
        await assertTeamInLeague(teamId, leagueId);
      }

      const report = await getLeagueIntegrityOperatorReport(leagueId, { teamId });
      if (!report) {
        throw new HttpError(404, "League not found", { code: "not_found" });
      }

      return {
        data: report,
        log: {
          userId: user.id,
          leagueId,
          teamId,
          details: {
            scoringBlocked: report.scoringBlocked,
            primaryIssueCount: report.summary.primaryIssueCount,
            ledgerDiagnosticCount: report.summary.ledgerDiagnosticCount,
            budgetPlanningCount: report.summary.budgetPlanningCount,
            matchupDiagnosticCount: report.summary.matchupDiagnosticCount,
            repairPrimitiveCount: report.summary.repairPrimitiveCount,
            primaryIssuesSample: report.primaryIssues.sample,
            ledgerDiagnosticsSample: report.ledgerDiagnostics.sample,
            budgetPlanningSample: report.budgetPlanning.sample,
            matchupDiagnosticsSample: report.matchupDiagnostics.sample,
          },
        },
      };
    },
  });
}
