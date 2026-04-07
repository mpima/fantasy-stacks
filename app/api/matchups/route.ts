import { z } from 'zod';
import { assertLeagueAccess, assertTeamInLeague, getRequiredUser } from '@/lib/authz';
import { createMatchup, getMatchupsByLeague } from '@/lib/db/matchups';
import { withIdempotency } from '@/lib/api/idempotency';
import { readJsonBody, runApiRoute, type ApiLogContext } from '@/lib/api/response';
import { HttpError } from '@/lib/http-error';
import { assertCoherentMatchupWindow, assertDistinctMatchupTeams } from '@/lib/matchup-policy';

const matchupSchema = z.object({
  leagueId: z.string().min(1),
  week: z.number().int().positive(),
  homeTeamId: z.string().min(1),
  awayTeamId: z.string().min(1),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
});

type MatchupBody = z.infer<typeof matchupSchema>;

export async function GET(request: Request) {
  return runApiRoute({
    request,
    component: 'matchups-route',
    event: 'list_matchups',
    handler: async () => {
      const { searchParams } = new URL(request.url);
      const leagueId = searchParams.get('leagueId');
      if (!leagueId) {
        throw new HttpError(400, 'leagueId is required', { code: 'invalid_request' });
      }

      const user = await getRequiredUser(request);
      await assertLeagueAccess(user.id, leagueId);
      const matchups = await getMatchupsByLeague(leagueId);
      return {
        data: matchups,
        log: {
          userId: user.id,
          leagueId,
        },
      };
    },
  });
}

export async function POST(request: Request) {
  let errorLogContext: ApiLogContext | undefined;

  return runApiRoute({
    request,
    component: 'matchups-route',
    event: 'create_matchup',
    getErrorLogContext: () => errorLogContext,
    handler: async (context) => {
      const user = await getRequiredUser(request);
      const body = matchupSchema.parse(await readJsonBody<MatchupBody>(request));
      errorLogContext = {
        userId: user.id,
        leagueId: body.leagueId,
        teamId: body.homeTeamId,
        details: {
          week: body.week,
          awayTeamId: body.awayTeamId,
          startDate: body.startDate,
          endDate: body.endDate,
        },
      };

      const startDate = new Date(body.startDate);
      const endDate = new Date(body.endDate);
      assertDistinctMatchupTeams(body.homeTeamId, body.awayTeamId);
      assertCoherentMatchupWindow(startDate, endDate);

      const league = await assertLeagueAccess(user.id, body.leagueId);
      if (league.ownerId !== user.id) {
        throw new HttpError(403, 'Only the commissioner can create matchups', { code: 'forbidden' });
      }

      await assertTeamInLeague(body.homeTeamId, body.leagueId);
      await assertTeamInLeague(body.awayTeamId, body.leagueId);

      const result = await withIdempotency({
        request,
        context,
        component: 'matchups-route',
        userId: user.id,
        route: context.path,
        body,
        execute: async () => {
          const matchup = await createMatchup({
            ...body,
            startDate,
            endDate,
          });

          return {
            status: 201,
            data: matchup,
            log: {
              userId: user.id,
              leagueId: body.leagueId,
              teamId: body.homeTeamId,
              details: {
                week: body.week,
                awayTeamId: body.awayTeamId,
              },
            },
          };
        },
      });

      return {
        ...result,
        log: {
          ...(result.log ?? {}),
          userId: user.id,
          leagueId: body.leagueId,
          teamId: body.homeTeamId,
        },
      };
    },
  });
}
