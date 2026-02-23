import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { assertLeagueAccess, assertTeamInLeague, getRequiredUser } from "@/lib/authz";
import { prisma } from "@/lib/db/client";
import { getLeagueDashboard } from "@/lib/db/leagues";
import { fetchQuote } from "@/lib/finnhub";
import { HttpError, isHttpError } from "@/lib/http-error";

export async function POST(request: Request, { params }: { params: Promise<{ leagueId: string }> }) {
  try {
    const user = await getRequiredUser(request);
    const { leagueId } = await params;
    const body = (await request.json().catch(() => ({}))) as { teamId?: string; symbol?: string };
    const symbol = body.symbol?.toUpperCase().trim();
    const teamId = body.teamId;

    if (!symbol || !teamId) {
      return NextResponse.json({ ok: false, code: "invalid_request", message: "teamId and symbol are required." }, { status: 400 });
    }

    const leagueAccess = await assertLeagueAccess(user.id, leagueId);
    const requestedTeam = await assertTeamInLeague(teamId, leagueId);
    if (requestedTeam.ownerId !== user.id && leagueAccess.ownerId !== user.id) {
      throw new HttpError(403, "Forbidden");
    }

    const quote = await fetchQuote(symbol);
    const price = quote?.price ?? null;

    if (!price || price <= 0) {
      return NextResponse.json({ ok: false, code: "price_unavailable", message: "Price unavailable for this symbol." }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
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
        throw new HttpError(404, "League not found");
      }

      const orderedTeams = [...leagueState.teams].sort((a, b) => {
        if (b.wins !== a.wins) {
          return b.wins - a.wins;
        }
        if (b.pointsFor !== a.pointsFor) {
          return b.pointsFor - a.pointsFor;
        }
        return a.id.localeCompare(b.id);
      });

      if (!orderedTeams.length) {
        throw new HttpError(400, "No teams available for drafting.");
      }

      const pickCount = leagueState.draftPicks.length;
      const roundIndex = Math.floor(pickCount / orderedTeams.length);
      const roundPick = (pickCount % orderedTeams.length) + 1;
      const teamIndex = roundIndex % 2 === 0 ? roundPick - 1 : orderedTeams.length - roundPick;
      const onClockTeam = orderedTeams[teamIndex];

      if (!onClockTeam) {
        throw new HttpError(400, "No team is currently on the clock.");
      }

      if (onClockTeam.id !== teamId) {
        throw new HttpError(409, "Stale draft state: this team is no longer on the clock.");
      }

      if ((onClockTeam.draftBudgetRemaining ?? 0) < price) {
        throw new HttpError(400, "Insufficient budget for this pick.");
      }

      const round = roundIndex + 1;
      const overall = pickCount + 1;

      const asset = await tx.asset.upsert({
        where: { symbol },
        update: { isActive: true },
        create: { symbol, name: symbol, exchange: "DEMO", currency: "USD", type: "STOCK" },
      });

      const existingHolding = await tx.holding.findUnique({
        where: {
          teamId_assetId: {
            teamId: onClockTeam.id,
            assetId: asset.id,
          },
        },
      });

      if (existingHolding) {
        const newQuantity = existingHolding.quantity + 1;
        const newAverageCost = (existingHolding.averageCost * existingHolding.quantity + price) / newQuantity;
        await tx.holding.update({
          where: { id: existingHolding.id },
          data: {
            quantity: newQuantity,
            averageCost: newAverageCost,
            lastPrice: price,
            lastUpdated: new Date(),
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
            lastUpdated: new Date(),
          },
        });
      }

      await tx.team.update({
        where: { id: onClockTeam.id },
        data: { draftBudgetRemaining: { decrement: price } },
      });

      await tx.draftPick.create({
        data: {
          leagueId,
          teamId: onClockTeam.id,
          assetId: asset.id,
          round,
          pick: roundPick,
          overall,
        },
      });
    });

    const updated = await getLeagueDashboard(leagueId);
    return NextResponse.json({ ok: true, league: updated });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        { ok: false, code: "not_on_clock", message: "Stale draft state: another pick was already recorded." },
        { status: 409 }
      );
    }

    if (isHttpError(error)) {
      const code =
        error.status === 401
          ? "unauthorized"
          : error.status === 403
            ? "forbidden"
            : error.status === 404
              ? "not_found"
              : error.status === 409
                ? "not_on_clock"
                : "error";
      return NextResponse.json({ ok: false, code, message: error.message }, { status: error.status });
    }
    console.error("Draft pick failed", error);
    return NextResponse.json({ ok: false, code: "server_error", message: "Unable to complete draft pick." }, { status: 500 });
  }
}
