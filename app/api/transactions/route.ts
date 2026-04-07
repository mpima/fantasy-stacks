import { assertLeagueAccess, assertTeamAccess, assertTeamInLeague, getRequiredUser } from '@/lib/authz';
import { createTradeProposal, getTransactionsByLeague, getTransactionsByTeam } from '@/lib/db/transactions';
import { withIdempotency } from '@/lib/api/idempotency';
import { logMetricCounter } from '@/lib/api/logger';
import { readJsonBody, runApiRoute, type ApiLogContext } from '@/lib/api/response';
import { HttpError } from '@/lib/http-error';
import { hasTradeProposalAuthority, isTradeIdempotencyRequired } from '@/lib/trade-policy';

type CreateTradeBody = {
  leagueId?: string;
  teamId?: string;
  counterpartyTeamId?: string;
  assetId?: string;
  quantity?: number;
  price?: number;
};

export async function GET(request: Request) {
  return runApiRoute({
    request,
    component: 'transactions-route',
    event: 'list_transactions',
    handler: async () => {
      const { searchParams } = new URL(request.url);
      const teamId = searchParams.get('teamId');
      const leagueId = searchParams.get('leagueId');
      const user = await getRequiredUser(request);

      if (teamId) {
        await assertTeamAccess(user.id, teamId);
        const transactions = await getTransactionsByTeam(teamId);
        return {
          data: transactions,
          log: {
            userId: user.id,
            teamId,
          },
        };
      }

      if (leagueId) {
        await assertLeagueAccess(user.id, leagueId);
        const transactions = await getTransactionsByLeague(leagueId);
        return {
          data: transactions,
          log: {
            userId: user.id,
            leagueId,
          },
        };
      }

      throw new HttpError(400, 'Either teamId or leagueId is required', {
        code: 'invalid_request',
      });
    },
  });
}

export async function POST(request: Request) {
  let errorLogContext: ApiLogContext | undefined;

  return runApiRoute({
    request,
    component: 'transactions-route',
    event: 'create_trade_proposal',
    getErrorLogContext: () => errorLogContext,
    handler: async (context) => {
      const user = await getRequiredUser(request);
      errorLogContext = { userId: user.id };
      const body = await readJsonBody<CreateTradeBody>(request);
      errorLogContext = {
        userId: user.id,
        leagueId: body.leagueId,
        teamId: body.teamId,
        details: {
          counterpartyTeamId: body.counterpartyTeamId,
          assetId: body.assetId,
        },
      };

      if (!body.leagueId || !body.teamId || !body.counterpartyTeamId || !body.assetId) {
        throw new HttpError(400, 'leagueId, teamId, counterpartyTeamId, and assetId are required', {
          code: 'invalid_request',
        });
      }

      const quantity = Number(body.quantity);
      const price = Number(body.price);
      if (!Number.isFinite(quantity) || !Number.isFinite(price)) {
        throw new HttpError(400, 'quantity and price must be numbers', {
          code: 'invalid_request',
        });
      }

      await assertLeagueAccess(user.id, body.leagueId);
      const sourceTeam = await assertTeamInLeague(body.teamId, body.leagueId);
      await assertTeamInLeague(body.counterpartyTeamId, body.leagueId);

      if (!hasTradeProposalAuthority({ actorUserId: user.id, teamOwnerId: sourceTeam.ownerId })) {
        logMetricCounter({
          component: 'transactions-route',
          event: 'trade_request_blocked_count',
          requestId: context.requestId,
          method: context.method,
          path: context.path,
          userId: user.id,
          leagueId: body.leagueId,
          teamId: body.teamId,
          details: {
            reason: 'proposal_owner_required',
            counterpartyTeamId: body.counterpartyTeamId,
            assetId: body.assetId,
            sourceOwnedByRequester: sourceTeam.ownerId === user.id,
          },
        });

        throw new HttpError(
          403,
          'Only the proposing team owner can create this trade proposal.',
          {
            code: 'trade_proposal_owner_required',
            details: {
              teamId: body.teamId,
            },
          }
        );
      }

      if (isTradeIdempotencyRequired() && !request.headers.get('idempotency-key')?.trim()) {
        logMetricCounter({
          component: 'transactions-route',
          event: 'trade_request_blocked_count',
          requestId: context.requestId,
          method: context.method,
          path: context.path,
          userId: user.id,
          leagueId: body.leagueId,
          teamId: body.teamId,
          details: {
            reason: 'idempotency_key_required',
            counterpartyTeamId: body.counterpartyTeamId,
            assetId: body.assetId,
          },
        });

        throw new HttpError(400, 'Idempotency-Key header is required for trade proposals in this environment.', {
          code: 'trade_idempotency_key_required',
        });
      }

      const result = await withIdempotency({
        request,
        context,
        component: 'transactions-route',
        userId: user.id,
        route: context.path,
        body,
        execute: async () => {
          const transaction = await createTradeProposal({
            leagueId: body.leagueId as string,
            teamId: body.teamId as string,
            counterpartyTeamId: body.counterpartyTeamId as string,
            assetId: body.assetId as string,
            quantity,
            price,
            proposedByUserId: user.id,
          });

          return {
            status: 201,
            data: transaction,
            log: {
              userId: user.id,
              leagueId: body.leagueId,
              teamId: body.teamId,
              details: {
                counterpartyTeamId: body.counterpartyTeamId,
                assetId: body.assetId,
                quantity,
                price,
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
          teamId: body.teamId,
          details: {
            counterpartyTeamId: body.counterpartyTeamId,
            assetId: body.assetId,
            quantity,
            price,
          },
        },
      };
    },
  });
}
