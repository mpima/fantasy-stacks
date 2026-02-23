import { NextResponse } from 'next/server';
import { getLeaguesForUser, createLeague } from '@/lib/db/leagues';
import { isAuthError, requireRequestUser } from '@/lib/current-user';

export async function GET(request: Request) {
  try {
    const user = await requireRequestUser(request);
    const leagues = await getLeaguesForUser(user.id);
    return NextResponse.json(leagues);
  } catch (error) {
    if (isAuthError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error fetching leagues:', error);
    return NextResponse.json(
      { error: 'Failed to fetch leagues' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRequestUser(request);
    const data = await request.json();
    const draftBudget = typeof data.draftBudget === 'number' ? data.draftBudget : Number(data.draftBudget);
    const league = await createLeague({
      ...data,
      ownerId: user.id,
      draftBudget: Number.isFinite(draftBudget) && draftBudget > 0 ? draftBudget : 100000
    });
    return NextResponse.json(league, { status: 201 });
  } catch (error) {
    if (isAuthError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error creating league:', error);
    return NextResponse.json(
      { error: 'Failed to create league' },
      { status: 500 }
    );
  }
}
