import { NextResponse } from "next/server";
import { requireRequestUser } from "@/lib/current-user";
import { prisma } from "@/lib/db/client";
import { getLeagueDashboard } from "@/lib/db/leagues";
import { computeDraftState } from "@/lib/draft";

export async function POST(request: Request, { params }: { params: Promise<{ leagueId: string }> }) {
  try {
    await requireRequestUser(request);
    const { leagueId } = await params;
    const body = (await request.json().catch(() => ({}))) as { teamId?: string; symbol?: string };
    const symbol = body.symbol?.toUpperCase().trim();
    const teamId = body.teamId;

    if (!symbol || !teamId) {
      return NextResponse.json({ ok: false, code: "invalid_request", message: "teamId and symbol are required." }, { status: 400 });
    }

    const league = await getLeagueDashboard(leagueId);
    if (!league) {
      return NextResponse.json({ ok: false, code: "not_found", message: "League not found." }, { status: 404 });
    }

    const draftState = computeDraftState(league);
    if (!draftState.currentTeamId) {
      return NextResponse.json({ ok: false, code: "no_teams", message: "No teams available for drafting." }, { status: 400 });
    }

    if (teamId !== draftState.currentTeamId) {
      return NextResponse.json({ ok: false, code: "not_on_clock", message: "It is not this team’s turn." }, { status: 400 });
    }

    const team = league.teams.find((t) => t.id === teamId);
    if (!team) {
      return NextResponse.json({ ok: false, code: "team_missing", message: "Team not part of this league." }, { status: 400 });
    }

    const asset = await prisma.asset.upsert({
      where: { symbol },
      update: { isActive: true },
      create: { symbol, name: symbol, exchange: "DEMO", currency: "USD", type: "STOCK" },
    });

    const existingHolding = await prisma.holding.findUnique({
      where: {
        teamId_assetId: {
          teamId: team.id,
          assetId: asset.id,
        },
      },
    });

    if (existingHolding) {
      await prisma.holding.update({
        where: { id: existingHolding.id },
        data: {
          quantity: existingHolding.quantity + 1,
          lastUpdated: new Date(),
        },
      });
    } else {
      await prisma.holding.create({
        data: {
          teamId: team.id,
          assetId: asset.id,
          quantity: 1,
          averageCost: 0,
          lastUpdated: new Date(),
        },
      });
    }

    await prisma.draftPick.create({
      data: {
        leagueId,
        teamId: team.id,
        assetId: asset.id,
        round: draftState.round,
        pick: draftState.pickNumber,
        overall: draftState.pickNumber,
      },
    });

    const updated = await getLeagueDashboard(leagueId);
    return NextResponse.json({ ok: true, league: updated });
  } catch (error) {
    console.error("Draft pick failed", error);
    return NextResponse.json({ ok: false, code: "server_error", message: "Unable to complete draft pick." }, { status: 500 });
  }
}
