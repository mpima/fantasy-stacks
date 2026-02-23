import { NextResponse } from 'next/server';
import { getLeagueById, updateLeague, deleteLeague } from '@/lib/db';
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
    const league = await getLeagueById(leagueId);
    
    if (!league) {
      return NextResponse.json(
        { error: 'League not found' },
        { status: 404 }
      );
    }

    return NextResponse.json(league);
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error fetching league:', error);
    return NextResponse.json(
      { error: 'Failed to fetch league' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ leagueId: string }> }
) {
  try {
    const user = await getRequiredUser(request);
    const { leagueId } = await params;
    const league = await assertLeagueAccess(user.id, leagueId);
    if (league.ownerId !== user.id) {
      throw new HttpError(403, 'Only the commissioner can update this league');
    }

    const data = await request.json();
    const updatedLeague = await updateLeague(leagueId, data);
    return NextResponse.json(updatedLeague);
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error updating league:', error);
    return NextResponse.json(
      { error: 'Failed to update league' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ leagueId: string }> }
) {
  try {
    const { leagueId } = await params;
    const user = await getRequiredUser(request);
    const league = await assertLeagueAccess(user.id, leagueId);
    if (league.ownerId !== user.id) {
      throw new HttpError(403, 'Forbidden');
    }

    await deleteLeague(leagueId);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error deleting league:', error);
    return NextResponse.json(
      { error: 'Failed to delete league' },
      { status: 500 }
    );
  }
}
