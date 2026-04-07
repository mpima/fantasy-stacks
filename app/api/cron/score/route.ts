import { runScoringCycle } from '@/lib/scoring';
import { HttpError } from '@/lib/http-error';
import { runApiRoute } from '@/lib/api/response';

function readBearerToken(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization || !authorization.startsWith('Bearer ')) {
    return null;
  }

  return authorization.slice('Bearer '.length).trim();
}

function assertCronAuthorized(request: Request) {
  const configuredSecret = process.env.CRON_SECRET;

  if (process.env.NODE_ENV !== 'production') {
    return;
  }

  if (!configuredSecret) {
    throw new HttpError(500, 'CRON_SECRET is required in production', {
      code: 'misconfigured_cron_secret',
    });
  }

  const bearer = readBearerToken(request);
  const headerSecret = request.headers.get('x-cron-secret');
  if (bearer !== configuredSecret && headerSecret !== configuredSecret) {
    throw new HttpError(401, 'Unauthorized', { code: 'unauthorized' });
  }
}

async function handleScoreRequest(request: Request) {
  return runApiRoute({
    request,
    component: 'cron-score-route',
    event: 'run_score_cron',
    handler: async () => {
      assertCronAuthorized(request);

      const { searchParams } = new URL(request.url);
      const leagueId = searchParams.get('leagueId') ?? undefined;
      const summary = await runScoringCycle({ leagueId });
      const integritySummarySample = summary.leagues
        .filter(
          (leagueSummary) =>
            leagueSummary.integrityIssueCount > 0 ||
            leagueSummary.ledgerDiagnosticCount > 0 ||
            leagueSummary.matchupDiagnosticCount > 0
        )
        .slice(0, 5)
        .map((leagueSummary) => ({
          leagueId: leagueSummary.leagueId,
          integrityGuardBlocked: leagueSummary.integrityGuardBlocked,
          integrityIssueCount: leagueSummary.integrityIssueCount,
          ledgerDiagnosticCount: leagueSummary.ledgerDiagnosticCount,
          matchupDiagnosticCount: leagueSummary.matchupDiagnosticCount,
          integrityIssuesSample: leagueSummary.integrityIssuesSample,
          ledgerDiagnosticsSample: leagueSummary.ledgerDiagnosticsSample,
          matchupDiagnosticsSample: leagueSummary.matchupDiagnosticsSample,
        }));

      return {
        data: summary,
        log: {
          leagueId,
          details: {
            leaguesProcessed: summary.leaguesProcessed,
            matchupsUpdated: summary.matchupsUpdated,
            integrityIssuesDetected: summary.integrityIssuesDetected,
            ledgerDiagnosticsDetected: summary.ledgerDiagnosticsDetected,
            matchupDiagnosticsDetected: summary.matchupDiagnosticsDetected,
            integritySummarySample,
            integrityGuardBlockedLeagues: summary.integrityGuardBlockedLeagues,
            integrityGuardBlockedLeagueIds: summary.integrityGuardBlockedLeagueIds,
          },
        },
      };
    },
  });
}

export async function GET(request: Request) {
  return handleScoreRequest(request);
}

export async function POST(request: Request) {
  return handleScoreRequest(request);
}
