import { NextResponse } from 'next/server';
import { getTransactionsByTeam, getTransactionsByLeague, createTrade } from '@/lib/db';
import { assertLeagueAccess, assertTeamAccess, assertTeamInLeague, getRequiredUser } from '@/lib/authz';
import { HttpError, isHttpError } from '@/lib/http-error';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const teamId = searchParams.get('teamId');
  const leagueId = searchParams.get('leagueId');

  try {
    const user = await getRequiredUser(request);
    if (teamId) {
      await assertTeamAccess(user.id, teamId);
      const transactions = await getTransactionsByTeam(teamId);
      return NextResponse.json(transactions);
    } else if (leagueId) {
      await assertLeagueAccess(user.id, leagueId);
      const transactions = await getTransactionsByLeague(leagueId);
      return NextResponse.json(transactions);
    } else {
      return NextResponse.json(
        { error: 'Either teamId or leagueId is required' },
        { status: 400 }
      );
    }
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error fetching transactions:', error);
    return NextResponse.json(
      { error: 'Failed to fetch transactions' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getRequiredUser(request);
    const data = await request.json();
    if (!data?.leagueId || !data?.teamId || !data?.counterpartyTeamId || !data?.assetId) {
      throw new HttpError(400, 'leagueId, teamId, counterpartyTeamId, and assetId are required');
    }

    const quantity = Number(data.quantity);
    const price = Number(data.price);
    if (!Number.isFinite(quantity) || !Number.isFinite(price)) {
      throw new HttpError(400, 'quantity and price must be numbers');
    }

    const league = await assertLeagueAccess(user.id, data.leagueId);
    const sourceTeam = await assertTeamInLeague(data.teamId, data.leagueId);
    await assertTeamInLeague(data.counterpartyTeamId, data.leagueId);

    if (sourceTeam.ownerId !== user.id && league.ownerId !== user.id) {
      throw new HttpError(403, 'Forbidden');
    }

    const transaction = await createTrade({
      ...data,
      quantity,
      price,
    });
    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error creating transaction:', error);
    return NextResponse.json(
      { error: 'Failed to create transaction' },
      { status: 500 }
    );
  }
}
