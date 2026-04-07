import { assertLeagueAccess, getRequiredUser } from '@/lib/authz';
import { createTeam, getTeamsByLeague } from '@/lib/db/teams';
import { HttpError } from '@/lib/http-error';
import { withIdempotency } from '@/lib/api/idempotency';
import { readJsonBody, runApiRoute } from '@/lib/api/response';

type TeamsRouteParams = { params: Promise<{ leagueId: string }> };

type CreateTeamBody = {
  name: string;
  logo?: string;
};

export async function GET(request: Request, { params }: TeamsRouteParams) {
  return runApiRoute({
    request,
    component: 'league-teams-route',
    event: 'list_teams',
    handler: async () => {
      const user = await getRequiredUser(request);
      const { leagueId } = await params;
      await assertLeagueAccess(user.id, leagueId);
      const teams = await getTeamsByLeague(leagueId);

      return {
        data: teams,
        log: {
          userId: user.id,
          leagueId,
        },
      };
    },
  });
}

export async function POST(request: Request, { params }: TeamsRouteParams) {
  return runApiRoute({
    request,
    component: 'league-teams-route',
    event: 'create_team',
    handler: async (context) => {
      const { leagueId } = await params;
      const user = await getRequiredUser(request);
      const league = await assertLeagueAccess(user.id, leagueId);
      if (league.ownerId !== user.id) {
        throw new HttpError(403, 'Only the commissioner can add teams', { code: 'forbidden' });
      }

      const body = await readJsonBody<CreateTeamBody>(request);
      if (!body.name?.trim()) {
        throw new HttpError(400, 'Team name is required.', { code: 'invalid_request' });
      }

      const result = await withIdempotency({
        request,
        context,
        component: 'league-teams-route',
        userId: user.id,
        route: context.path,
        body,
        execute: async () => {
          const team = await createTeam({
            name: body.name.trim(),
            logo: body.logo,
            leagueId,
            ownerId: user.id,
            draftBudgetRemaining: league.draftBudget,
          });

          return {
            status: 201,
            data: team,
            log: {
              userId: user.id,
              leagueId,
              teamId: team.id,
            },
          };
        },
      });

      return {
        ...result,
        log: {
          ...(result.log ?? {}),
          userId: user.id,
          leagueId,
        },
      };
    },
  });
}
