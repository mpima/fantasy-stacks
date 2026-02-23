import { NextResponse } from 'next/server';
import { getTeamsByLeague, createTeam } from '@/lib/db';
import { assertLeagueAccess, getRequiredUser } from '@/lib/authz';
import { HttpError, isHttpError } from '@/lib/http-error';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ leagueId: string }> }
) {
  try {
    const user = await getRequiredUser(request);
    const { leagueId } = await params;
    await assertLeagueAccess(user.id, leagueId);
    const teams = await getTeamsByLeague(leagueId);
    return NextResponse.json(teams);
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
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
    const user = await getRequiredUser(request);
    const league = await assertLeagueAccess(user.id, leagueId);
    if (league.ownerId !== user.id) {
      throw new HttpError(403, 'Only the commissioner can add teams');
    }

    const data = await request.json();
    const team = await createTeam({
      ...data,
      leagueId: leagueId,
      ownerId: user.id,
      draftBudgetRemaining: league.draftBudget
    });
    return NextResponse.json(team, { status: 201 });
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error creating team:', error);
    return NextResponse.json(
      { error: 'Failed to create team' },
      { status: 500 }
    );
  }
}
