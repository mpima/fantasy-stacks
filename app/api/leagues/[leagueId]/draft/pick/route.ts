import { Prisma } from '@prisma/client';
import { assertLeagueAccess, assertTeamInLeague, getRequiredUser } from '@/lib/authz';
import { getAssetBySymbol } from '@/lib/db/assets';
import { appendLedgerEntries, buildDraftLedgerEntry } from '@/lib/db/ledger';
import { getLeagueDashboard } from '@/lib/db/leagues';
import { runSerializableTransaction } from '@/lib/db/transaction-retry';
import { fetchQuote } from '@/lib/finnhub';
import { HttpError } from '@/lib/http-error';
import { withIdempotency } from '@/lib/api/idempotency';
import { readJsonBody, runApiRoute } from '@/lib/api/response';

type DraftRouteParams = { params: Promise<{ leagueId: string }> };

type DraftPickBody = {
  teamId?: string;
  symbol?: string;
};

export async function POST(request: Request, { params }: DraftRouteParams) {
  return runApiRoute({
    request,
    component: 'draft-pick-route',
    event: 'submit_pick',
    handler: async (context) => {
      const user = await getRequiredUser(request);
      const { leagueId } = await params;
      const body = await readJsonBody<DraftPickBody>(request);
      const symbol = body.symbol?.toUpperCase().trim();
      const teamId = body.teamId?.trim();

      if (!symbol || !teamId) {
        throw new HttpError(400, 'teamId and symbol are required.', { code: 'invalid_request' });
      }

      const leagueAccess = await assertLeagueAccess(user.id, leagueId);
      const requestedTeam = await assertTeamInLeague(teamId, leagueId);
      if (requestedTeam.ownerId !== user.id && leagueAccess.ownerId !== user.id) {
        throw new HttpError(403, 'Forbidden', { code: 'forbidden' });
      }

      const requestedAsset = await getAssetBySymbol(symbol);
      if (!requestedAsset || !requestedAsset.isActive) {
        throw new HttpError(404, 'Asset is not available on the draft board.', {
          code: 'asset_not_draftable',
        });
      }

      const quote = await fetchQuote(requestedAsset.symbol);
      const price = quote?.price ?? null;
      if (!price || price <= 0) {
        throw new HttpError(400, 'Price unavailable for this symbol.', { code: 'price_unavailable' });
      }

      const result = await withIdempotency({
        request,
        context,
        component: 'draft-pick-route',
        userId: user.id,
        route: context.path,
        body,
        execute: async () => {
          try {
            await runSerializableTransaction(
              async (tx) => {
                const leagueState = await tx.league.findUnique({
                  where: { id: leagueId },
                  select: {
                    teams: {
                      select: {
                        id: true,
                        ownerId: true,
                        wins: true,
                        pointsFor: true,
                        draftBudgetRemaining: true,
                      },
                    },
                    draftPicks: {
                      select: {
                        id: true,
                      },
                    },
                  },
                });

                if (!leagueState) {
                  throw new HttpError(404, 'League not found', { code: 'not_found' });
                }

                const orderedTeams = [...leagueState.teams].sort((a, b) => {
                  if (b.wins !== a.wins) return b.wins - a.wins;
                  if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
                  return a.id.localeCompare(b.id);
                });

                if (!orderedTeams.length) {
                  throw new HttpError(400, 'No teams available for drafting.', { code: 'invalid_request' });
                }

                const pickCount = leagueState.draftPicks.length;
                const roundIndex = Math.floor(pickCount / orderedTeams.length);
                const roundPick = (pickCount % orderedTeams.length) + 1;
                const teamIndex = roundIndex % 2 === 0 ? roundPick - 1 : orderedTeams.length - roundPick;
                const onClockTeam = orderedTeams[teamIndex];

                if (!onClockTeam) {
                  throw new HttpError(400, 'No team is currently on the clock.', { code: 'invalid_request' });
                }

                if (onClockTeam.id !== teamId) {
                  throw new HttpError(409, 'Stale draft state: this team is no longer on the clock.', {
                    code: 'not_on_clock',
                    headers: { 'Retry-After': '0' },
                  });
                }

                if ((onClockTeam.draftBudgetRemaining ?? 0) < price) {
                  throw new HttpError(400, 'Insufficient budget for this pick.', { code: 'insufficient_budget' });
                }

                const round = roundIndex + 1;
                const overall = pickCount + 1;

                const asset = await tx.asset.findUnique({
                  where: { id: requestedAsset.id },
                  select: {
                    id: true,
                    isActive: true,
                  },
                });
                if (!asset || !asset.isActive) {
                  throw new HttpError(409, 'Draft board changed: this asset is no longer available.', {
                    code: 'asset_not_draftable',
                    headers: { 'Retry-After': '0' },
                  });
                }

                const existingHolding = await tx.holding.findUnique({
                  where: {
                    teamId_assetId: {
                      teamId: onClockTeam.id,
                      assetId: asset.id,
                    },
                  },
                });
                const pickedAt = new Date();

                if (existingHolding) {
                  const newQuantity = existingHolding.quantity + 1;
                  const newAverageCost = (existingHolding.averageCost * existingHolding.quantity + price) / newQuantity;
                  await tx.holding.update({
                    where: { id: existingHolding.id },
                    data: {
                      quantity: newQuantity,
                      averageCost: newAverageCost,
                      lastPrice: price,
                      lastUpdated: pickedAt,
                      version: {
                        increment: 1,
                      },
                    },
                  });
                } else {
                  await tx.holding.create({
                    data: {
                      teamId: onClockTeam.id,
                      assetId: asset.id,
                      quantity: 1,
                      averageCost: price,
                      lastPrice: price,
                      lastUpdated: pickedAt,
                    },
                  });
                }

                await tx.team.update({
                  where: { id: onClockTeam.id },
                  data: {
                    draftBudgetRemaining: { decrement: price },
                    version: {
                      increment: 1,
                    },
                  },
                });

                const draftPick = await tx.draftPick.create({
                  data: {
                    leagueId,
                    teamId: onClockTeam.id,
                    assetId: asset.id,
                    round,
                    pick: roundPick,
                    overall,
                    madeAt: pickedAt,
                  },
                });

                await appendLedgerEntries(tx, [
                  buildDraftLedgerEntry({
                    draftPickId: draftPick.id,
                    leagueId,
                    teamId: onClockTeam.id,
                    assetId: asset.id,
                    price,
                    occurredAt: draftPick.madeAt ?? pickedAt,
                  }),
                ]);
              },
              {
                retryMeta: {
                  component: 'draft-pick-route',
                  requestId: context.requestId,
                  method: context.method,
                  path: context.path,
                  userId: user.id,
                },
              }
            );
          } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
              throw new HttpError(409, 'Stale draft state: another pick was already recorded.', {
                code: 'not_on_clock',
                headers: { 'Retry-After': '0' },
              });
            }

            throw error;
          }

          const updated = await getLeagueDashboard(leagueId);
          if (!updated) {
            throw new HttpError(404, 'League not found', { code: 'not_found' });
          }

          return {
            data: {
              league: updated,
            },
            log: {
              userId: user.id,
              leagueId,
              teamId,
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
          teamId,
        },
      };
    },
  });
}
