import { getRequiredUser } from "@/lib/authz";
import { withIdempotency } from "@/lib/api/idempotency";
import { logMetricCounter } from "@/lib/api/logger";
import { readJsonBody, runApiRoute, type ApiLogContext } from "@/lib/api/response";
import { HttpError } from "@/lib/http-error";
import {
  acceptTradeProposal,
  cancelTradeProposal,
  rejectTradeProposal,
} from "@/lib/db/transactions";
import {
  isTradeIdempotencyRequired,
  isTradeProposalAction,
  type TradeProposalAction,
} from "@/lib/trade-policy";

type TransactionRouteParams = { params: Promise<{ transactionId: string }> };

type ResolveTradeBody = {
  action?: string;
};

async function resolveTradeAction(action: TradeProposalAction, transactionId: string, actorUserId: string) {
  if (action === "accept") {
    return acceptTradeProposal({
      transactionId,
      actorUserId,
    });
  }

  if (action === "reject") {
    return rejectTradeProposal({
      transactionId,
      actorUserId,
    });
  }

  return cancelTradeProposal({
    transactionId,
    actorUserId,
  });
}

export async function PATCH(request: Request, { params }: TransactionRouteParams) {
  let errorLogContext: ApiLogContext | undefined;

  return runApiRoute({
    request,
    component: "transaction-route",
    event: "resolve_trade_proposal",
    getErrorLogContext: () => errorLogContext,
    handler: async (context) => {
      const user = await getRequiredUser(request);
      const { transactionId } = await params;
      errorLogContext = {
        userId: user.id,
        details: {
          transactionId,
        },
      };

      const body = await readJsonBody<ResolveTradeBody>(request);
      errorLogContext = {
        userId: user.id,
        details: {
          transactionId,
          action: body.action,
        },
      };

      if (!body.action || !isTradeProposalAction(body.action)) {
        throw new HttpError(400, "action must be one of accept, reject, or cancel", {
          code: "invalid_request",
        });
      }
      const action = body.action;

      if (isTradeIdempotencyRequired() && !request.headers.get("idempotency-key")?.trim()) {
        logMetricCounter({
          component: "transaction-route",
          event: "trade_request_blocked_count",
          requestId: context.requestId,
          method: context.method,
          path: context.path,
          userId: user.id,
          details: {
            reason: "idempotency_key_required",
            transactionId,
            action,
          },
        });

        throw new HttpError(400, "Idempotency-Key header is required for trade proposal mutations in this environment.", {
          code: "trade_idempotency_key_required",
        });
      }

      const result = await withIdempotency({
        request,
        context,
        component: "transaction-route",
        userId: user.id,
        route: context.path,
        body,
        execute: async () => {
          const transaction = await resolveTradeAction(action, transactionId, user.id);

          return {
            status: 200,
            data: transaction,
            log: {
              userId: user.id,
              leagueId: transaction.leagueId,
              teamId: transaction.teamId,
              details: {
                transactionId,
                action,
                counterpartyTeamId: transaction.counterpartyTeamId,
                status: transaction.status,
              },
            },
          };
        },
      });

      const transaction = result.data as {
        leagueId?: string;
        teamId?: string;
        counterpartyTeamId?: string | null;
        status?: string;
      };

      return {
        ...result,
        log: {
          ...(result.log ?? {}),
          userId: user.id,
          leagueId: transaction?.leagueId ?? result.log?.leagueId,
          teamId: transaction?.teamId ?? result.log?.teamId,
          details: {
            transactionId,
            action,
            counterpartyTeamId: transaction?.counterpartyTeamId ?? null,
            status: transaction?.status ?? null,
            ...(result.log?.details ?? {}),
          },
        },
      };
    },
  });
}
