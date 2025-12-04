import { NextResponse } from 'next/server';
import { getTransactionsByTeam, getTransactionsByLeague, createTrade } from '@/lib/db';
import { requireRequestUser } from '@/lib/current-user';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const teamId = searchParams.get('teamId');
  const leagueId = searchParams.get('leagueId');

  try {
    if (teamId) {
      const transactions = await getTransactionsByTeam(teamId);
      return NextResponse.json(transactions);
    } else if (leagueId) {
      const transactions = await getTransactionsByLeague(leagueId);
      return NextResponse.json(transactions);
    } else {
      return NextResponse.json(
        { error: 'Either teamId or leagueId is required' },
        { status: 400 }
      );
    }
  } catch (error) {
    console.error('Error fetching transactions:', error);
    return NextResponse.json(
      { error: 'Failed to fetch transactions' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await requireRequestUser(request);
    const data = await request.json();
    const transaction = await createTrade(data);
    return NextResponse.json(transaction, { status: 201 });
  } catch (error) {
    console.error('Error creating transaction:', error);
    return NextResponse.json(
      { error: 'Failed to create transaction' },
      { status: 500 }
    );
  }
}
