import { NextResponse } from 'next/server';
import { getHoldingsByTeam, createHolding, updateHolding } from '@/lib/db';
import { assertTeamAccess, getRequiredUser } from '@/lib/authz';
import { HttpError, isHttpError } from '@/lib/http-error';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const teamId = searchParams.get('teamId');

  if (!teamId) {
    return NextResponse.json(
      { error: 'teamId is required' },
      { status: 400 }
    );
  }

  try {
    const user = await getRequiredUser(request);
    await assertTeamAccess(user.id, teamId);
    const holdings = await getHoldingsByTeam(teamId);
    return NextResponse.json(holdings);
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error fetching holdings:', error);
    return NextResponse.json(
      { error: 'Failed to fetch holdings' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getRequiredUser(request);
    const data = await request.json();
    if (!data?.teamId) {
      throw new HttpError(400, 'teamId is required');
    }

    const team = await assertTeamAccess(user.id, data.teamId);
    if (team.ownerId !== user.id && team.league.ownerId !== user.id) {
      throw new HttpError(403, 'Forbidden');
    }

    const holding = await createHolding(data);
    return NextResponse.json(holding, { status: 201 });
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error creating holding:', error);
    return NextResponse.json(
      { error: 'Failed to create holding' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getRequiredUser(request);
    const data = await request.json();
    const { teamId, assetId, ...updateData } = data;
    if (!teamId || !assetId) {
      throw new HttpError(400, 'teamId and assetId are required');
    }

    const team = await assertTeamAccess(user.id, teamId);
    if (team.ownerId !== user.id && team.league.ownerId !== user.id) {
      throw new HttpError(403, 'Forbidden');
    }

    const holding = await updateHolding(teamId, assetId, updateData);
    return NextResponse.json(holding);
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error updating holding:', error);
    return NextResponse.json(
      { error: 'Failed to update holding' },
      { status: 500 }
    );
  }
}
