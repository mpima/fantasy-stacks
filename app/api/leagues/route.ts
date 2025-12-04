import { NextResponse } from 'next/server';
import { getLeaguesForUser, createLeague } from '@/lib/db/leagues';
import { requireRequestUser } from '@/lib/current-user';

export async function GET(request: Request) {
  try {
    const user = await requireRequestUser(request);
    const leagues = await getLeaguesForUser(user.id);
    return NextResponse.json(leagues);
  } catch (error) {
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
    const league = await createLeague({
      ...data,
      ownerId: user.id
    });
    return NextResponse.json(league, { status: 201 });
  } catch (error) {
    console.error('Error creating league:', error);
    return NextResponse.json(
      { error: 'Failed to create league' },
      { status: 500 }
    );
  }
}
