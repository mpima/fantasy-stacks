import { createLeague, getLeaguesForUser } from '@/lib/db/leagues';
import { getRequiredUser } from '@/lib/authz';
import { runApiRoute, readJsonBody } from '@/lib/api/response';
import { withIdempotency } from '@/lib/api/idempotency';

type CreateLeagueBody = {
  name: string;
  description?: string | null;
  startDate: string;
  endDate: string;
  maxTeams?: number;
  isPublic?: boolean;
  draftBudget?: number | string;
  scoringNotes?: string | null;
};

export async function GET(request: Request) {
  return runApiRoute({
    request,
    component: 'leagues-route',
    event: 'list_leagues',
    handler: async () => {
      const user = await getRequiredUser(request);
      const leagues = await getLeaguesForUser(user.id);

      return {
        data: leagues,
        log: { userId: user.id },
      };
    },
  });
}

export async function POST(request: Request) {
  return runApiRoute({
    request,
    component: 'leagues-route',
    event: 'create_league',
    handler: async (context) => {
      const user = await getRequiredUser(request);
      const body = await readJsonBody<CreateLeagueBody>(request);
      const draftBudget =
        typeof body.draftBudget === 'number' ? body.draftBudget : Number(body.draftBudget);

      const result = await withIdempotency({
        request,
        context,
        component: 'leagues-route',
        userId: user.id,
        route: context.path,
        body,
        execute: async () => {
          const league = await createLeague({
            name: body.name,
            description: body.description ?? undefined,
            startDate: new Date(body.startDate),
            endDate: new Date(body.endDate),
            ownerId: user.id,
            maxTeams: body.maxTeams,
            isPublic: body.isPublic,
            draftBudget: Number.isFinite(draftBudget) && draftBudget > 0 ? draftBudget : 100000,
          });

          return {
            status: 201,
            data: league,
            log: {
              userId: user.id,
              leagueId: league.id,
            },
          };
        },
      });

      return {
        ...result,
        log: {
          ...(result.log ?? {}),
          userId: user.id,
        },
      };
    },
  });
}
