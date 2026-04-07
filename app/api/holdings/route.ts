import { assertTeamAccess, getRequiredUser } from '@/lib/authz';
import { logMetricCounter } from '@/lib/api/logger';
import { withIdempotency } from '@/lib/api/idempotency';
import { readJsonBody, runApiRoute } from '@/lib/api/response';
import { prisma } from '@/lib/db/client';
import { createHolding, getHoldingsByTeam } from '@/lib/db/holdings';
import { assertHoldingWriteApiEnabled } from '@/lib/holdings-policy';
import { HttpError } from '@/lib/http-error';

type CreateHoldingBody = {
  teamId?: string;
  assetId?: string;
  quantity?: number;
  averageCost?: number;
  lastPrice?: number;
};

type UpdateHoldingBody = {
  teamId?: string;
  assetId?: string;
  quantity?: number;
  averageCost?: number;
  lastPrice?: number;
  lastUpdated?: string;
  version?: number;
};

function isVersionEnforced() {
  return process.env.VERSION_ENFORCED?.toLowerCase() === 'true';
}

export async function GET(request: Request) {
  return runApiRoute({
    request,
    component: 'holdings-route',
    event: 'list_holdings',
    handler: async () => {
      const { searchParams } = new URL(request.url);
      const teamId = searchParams.get('teamId');

      if (!teamId) {
        throw new HttpError(400, 'teamId is required', { code: 'invalid_request' });
      }

      const user = await getRequiredUser(request);
      await assertTeamAccess(user.id, teamId);
      const holdings = await getHoldingsByTeam(teamId);

      return {
        data: holdings,
        log: {
          userId: user.id,
          teamId,
        },
      };
    },
  });
}

export async function POST(request: Request) {
  return runApiRoute({
    request,
    component: 'holdings-route',
    event: 'create_holding',
    handler: async (context) => {
      const user = await getRequiredUser(request);
      assertHoldingWriteApiEnabled();
      const body = await readJsonBody<CreateHoldingBody>(request);
      const teamId = body.teamId?.trim();
      const assetId = body.assetId?.trim();
      const quantity = Number(body.quantity);
      const averageCost = Number(body.averageCost);

      if (!teamId || !assetId) {
        throw new HttpError(400, 'teamId and assetId are required', { code: 'invalid_request' });
      }
      if (!Number.isFinite(quantity) || !Number.isFinite(averageCost)) {
        throw new HttpError(400, 'quantity and averageCost must be numbers', { code: 'invalid_request' });
      }

      const team = await assertTeamAccess(user.id, teamId);
      if (team.ownerId !== user.id && team.league.ownerId !== user.id) {
        throw new HttpError(403, 'Forbidden', { code: 'forbidden' });
      }

      const result = await withIdempotency({
        request,
        context,
        component: 'holdings-route',
        userId: user.id,
        route: context.path,
        body,
        execute: async () => {
          const holding = await createHolding({
            teamId,
            assetId,
            quantity,
            averageCost,
            lastPrice: body.lastPrice,
          });

          return {
            status: 201,
            data: holding,
            log: {
              userId: user.id,
              teamId,
              leagueId: team.leagueId,
            },
          };
        },
      });

      return {
        ...result,
        log: {
          ...(result.log ?? {}),
          userId: user.id,
          teamId,
          leagueId: team.leagueId,
        },
      };
    },
  });
}

export async function PUT(request: Request) {
  return runApiRoute({
    request,
    component: 'holdings-route',
    event: 'update_holding',
    handler: async (context) => {
      const user = await getRequiredUser(request);
      assertHoldingWriteApiEnabled();
      const body = await readJsonBody<UpdateHoldingBody>(request);
      const teamId = body.teamId?.trim();
      const assetId = body.assetId?.trim();

      if (!teamId || !assetId) {
        throw new HttpError(400, 'teamId and assetId are required', { code: 'invalid_request' });
      }

      const team = await assertTeamAccess(user.id, teamId);
      if (team.ownerId !== user.id && team.league.ownerId !== user.id) {
        throw new HttpError(403, 'Forbidden', { code: 'forbidden' });
      }

      const version = Number(body.version);
      const hasVersion = Number.isInteger(version);
      if (isVersionEnforced() && !hasVersion) {
        throw new HttpError(400, 'version is required for holding updates', {
          code: 'version_required',
        });
      }

      const existing = await prisma.holding.findUnique({
        where: {
          teamId_assetId: {
            teamId,
            assetId,
          },
        },
      });

      if (!existing) {
        throw new HttpError(404, 'Holding not found', { code: 'not_found' });
      }

      const updateData = {
        ...(body.quantity !== undefined ? { quantity: body.quantity } : {}),
        ...(body.averageCost !== undefined ? { averageCost: body.averageCost } : {}),
        ...(body.lastPrice !== undefined ? { lastPrice: body.lastPrice } : {}),
        ...(body.lastUpdated !== undefined ? { lastUpdated: new Date(body.lastUpdated) } : {}),
        version: {
          increment: 1,
        },
      };

      const result = await withIdempotency({
        request,
        context,
        component: 'holdings-route',
        userId: user.id,
        route: context.path,
        body,
        execute: async () => {
          if (hasVersion) {
            const updateResult = await prisma.holding.updateMany({
              where: {
                teamId,
                assetId,
                version,
              },
              data: updateData,
            });

            if (updateResult.count === 0) {
              logMetricCounter({
                component: 'holdings-route',
                event: 'version_conflict_count',
                requestId: context.requestId,
                method: context.method,
                path: context.path,
                userId: user.id,
                teamId,
              });

              throw new HttpError(409, 'Data changed. Refresh and retry.', {
                code: 'version_conflict',
                headers: { 'Retry-After': '0' },
              });
            }
          } else {
            await prisma.holding.update({
              where: {
                teamId_assetId: {
                  teamId,
                  assetId,
                },
              },
              data: updateData,
            });
          }

          const holding = await prisma.holding.findUnique({
            where: {
              teamId_assetId: {
                teamId,
                assetId,
              },
            },
            include: {
              asset: true,
              team: true,
            },
          });

          if (!holding) {
            throw new HttpError(404, 'Holding not found', { code: 'not_found' });
          }

          return {
            data: holding,
            log: {
              userId: user.id,
              teamId,
              leagueId: team.leagueId,
            },
          };
        },
      });

      return {
        ...result,
        log: {
          ...(result.log ?? {}),
          userId: user.id,
          teamId,
          leagueId: team.leagueId,
        },
      };
    },
  });
}
