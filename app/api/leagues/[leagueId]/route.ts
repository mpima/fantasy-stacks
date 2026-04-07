import { assertLeagueAccess, getRequiredUser } from '@/lib/authz';
import { getLeagueById } from '@/lib/db/leagues';
import { prisma } from '@/lib/db/client';
import { HttpError } from '@/lib/http-error';
import { logMetricCounter } from '@/lib/api/logger';
import { readJsonBody, runApiRoute } from '@/lib/api/response';

type LeagueRouteParams = { params: Promise<{ leagueId: string }> };

type UpdateLeagueBody = {
  name?: string;
  description?: string | null;
  startDate?: string;
  endDate?: string;
  maxTeams?: number;
  isPublic?: boolean;
  status?: 'DRAFT' | 'ACTIVE' | 'COMPLETED' | 'ARCHIVED';
  scoringNotes?: string | null;
  draftBudget?: number;
  version?: number;
};

function isVersionEnforced() {
  return process.env.VERSION_ENFORCED?.toLowerCase() === 'true';
}

export async function GET(request: Request, { params }: LeagueRouteParams) {
  return runApiRoute({
    request,
    component: 'league-route',
    event: 'get_league',
    handler: async () => {
      const user = await getRequiredUser(request);
      const { leagueId } = await params;
      await assertLeagueAccess(user.id, leagueId);
      const league = await getLeagueById(leagueId);

      if (!league) {
        throw new HttpError(404, 'League not found', { code: 'not_found' });
      }

      return {
        data: league,
        log: {
          userId: user.id,
          leagueId,
        },
      };
    },
  });
}

export async function PUT(request: Request, { params }: LeagueRouteParams) {
  return runApiRoute({
    request,
    component: 'league-route',
    event: 'update_league',
    handler: async (context) => {
      const user = await getRequiredUser(request);
      const { leagueId } = await params;
      const league = await assertLeagueAccess(user.id, leagueId);
      if (league.ownerId !== user.id) {
        throw new HttpError(403, 'Only the commissioner can update this league', {
          code: 'forbidden',
        });
      }

      const body = await readJsonBody<UpdateLeagueBody>(request);
      const version = Number(body.version);
      const hasVersion = Number.isInteger(version);
      if (isVersionEnforced() && !hasVersion) {
        throw new HttpError(400, 'version is required for league updates', {
          code: 'version_required',
        });
      }

      const data = {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.startDate !== undefined ? { startDate: new Date(body.startDate) } : {}),
        ...(body.endDate !== undefined ? { endDate: new Date(body.endDate) } : {}),
        ...(body.maxTeams !== undefined ? { maxTeams: body.maxTeams } : {}),
        ...(body.isPublic !== undefined ? { isPublic: body.isPublic } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.scoringNotes !== undefined ? { scoringNotes: body.scoringNotes } : {}),
        ...(body.draftBudget !== undefined ? { draftBudget: body.draftBudget } : {}),
      };

      let updatedLeague;
      if (hasVersion) {
        const updated = await prisma.league.updateMany({
          where: {
            id: leagueId,
            version,
          },
          data: {
            ...data,
            version: {
              increment: 1,
            },
          },
        });

        if (updated.count === 0) {
          logMetricCounter({
            component: 'league-route',
            event: 'version_conflict_count',
            requestId: context.requestId,
            method: context.method,
            path: context.path,
            userId: user.id,
            leagueId,
          });

          throw new HttpError(409, 'Data changed. Refresh and retry.', {
            code: 'version_conflict',
            headers: { 'Retry-After': '0' },
          });
        }

        updatedLeague = await getLeagueById(leagueId);
      } else {
        updatedLeague = await prisma.league.update({
          where: { id: leagueId },
          data: {
            ...data,
            version: {
              increment: 1,
            },
          },
          include: {
            owner: true,
            teams: {
              include: {
                owner: true,
              },
            },
            matchups: {
              include: {
                homeTeam: true,
                awayTeam: true,
              },
            },
          },
        });
      }

      if (!updatedLeague) {
        throw new HttpError(404, 'League not found', { code: 'not_found' });
      }

      return {
        data: updatedLeague,
        log: {
          userId: user.id,
          leagueId,
        },
      };
    },
  });
}

export async function DELETE(request: Request, { params }: LeagueRouteParams) {
  return runApiRoute({
    request,
    component: 'league-route',
    event: 'delete_league',
    handler: async () => {
      const { leagueId } = await params;
      const user = await getRequiredUser(request);
      const league = await assertLeagueAccess(user.id, leagueId);
      if (league.ownerId !== user.id) {
        throw new HttpError(403, 'Forbidden', { code: 'forbidden' });
      }

      await prisma.league.delete({
        where: { id: leagueId },
      });

      return {
        data: {
          deleted: true,
          leagueId,
        },
        log: {
          userId: user.id,
          leagueId,
        },
      };
    },
  });
}
