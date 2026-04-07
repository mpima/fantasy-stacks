import { NextResponse } from 'next/server';
import { getTeamsByLeague, getLeagueById } from '@/lib/db';
import { logMetricCounter } from '@/lib/api/logger';
import { runApiRoute } from '@/lib/api/response';
import { assertLeagueAccess, getRequiredUser } from '@/lib/authz';
import { HttpError, isHttpError } from '@/lib/http-error';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ leagueId: string }> }
) {
  try {
    const user = await getRequiredUser(request);
    const { leagueId } = await params;
    await assertLeagueAccess(user.id, leagueId);
    // Verify league exists
    const league = await getLeagueById(leagueId);
    if (!league) {
      return NextResponse.json(
        { error: 'League not found' },
        { status: 404 }
      );
    }

    const teams = await getTeamsByLeague(leagueId);
    return NextResponse.json(teams);
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error fetching league teams:', error);
    return NextResponse.json(
      { error: 'Failed to fetch league teams' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ leagueId: string }> }
) {
  return runApiRoute({
    request,
    component: 'legacy-league-teams-route',
    event: 'create_team_blocked',
    handler: async (context) => {
      const { leagueId } = await params;
      const user = await getRequiredUser(request);

      logMetricCounter({
        component: 'legacy-league-teams-route',
        event: 'deprecated_route_hit_count',
        requestId: context.requestId,
        method: context.method,
        path: context.path,
        userId: user.id,
        leagueId,
        details: {
          reason: 'legacy_temp_team_route_disabled',
        },
      });

      throw new HttpError(
        410,
        'This legacy team creation route is disabled. Use POST /api/leagues/[leagueId]/teams.',
        {
          code: 'deprecated_route',
        }
      );
    },
  });
}
