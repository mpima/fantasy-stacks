import { NextResponse } from 'next/server';
import { getTeamsByLeague, createTeam, getLeagueById } from '@/lib/db';
import { requireRequestUser } from '@/lib/current-user';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ leagueId: string }> }
) {
  try {
    const { leagueId } = await params;
    // Verify league exists
    const league = await getLeagueById(leagueId);
    if (!league) {
      return NextResponse.json(
        { error: 'League not found' },
        { status: 404 }
      );
    }

    const teams = await getTeamsByLeague(leagueId);
    return NextResponse.json(teams);
  } catch (error) {
    console.error('Error fetching league teams:', error);
    return NextResponse.json(
      { error: 'Failed to fetch league teams' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ leagueId: string }> }
) {
  try {
    const { leagueId } = await params;
    const user = await requireRequestUser(request);
    const league = await getLeagueById(leagueId);
    if (!league) {
      return NextResponse.json({ error: 'League not found' }, { status: 404 });
    }
    if (league.ownerId !== user.id) {
      return NextResponse.json({ error: 'Only the commissioner can add teams' }, { status: 403 });
    }

    const data = await request.json();
    const team = await createTeam({
      ...data,
      leagueId: leagueId,
      ownerId: user.id
    });
    return NextResponse.json(team, { status: 201 });
  } catch (error) {
    console.error('Error creating team:', error);
    return NextResponse.json(
      { error: 'Failed to create team' },
      { status: 500 }
    );
  }
}
