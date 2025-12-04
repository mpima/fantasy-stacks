import { NextResponse } from 'next/server';
import { getHoldingsByTeam, createHolding, updateHolding } from '@/lib/db';
import { requireRequestUser } from '@/lib/current-user';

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
    const holdings = await getHoldingsByTeam(teamId);
    return NextResponse.json(holdings);
  } catch (error) {
    console.error('Error fetching holdings:', error);
    return NextResponse.json(
      { error: 'Failed to fetch holdings' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await requireRequestUser(request);
    const data = await request.json();
    const holding = await createHolding(data);
    return NextResponse.json(holding, { status: 201 });
  } catch (error) {
    console.error('Error creating holding:', error);
    return NextResponse.json(
      { error: 'Failed to create holding' },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    await requireRequestUser(request);
    const data = await request.json();
    const { teamId, assetId, ...updateData } = data;
    const holding = await updateHolding(teamId, assetId, updateData);
    return NextResponse.json(holding);
  } catch (error) {
    console.error('Error updating holding:', error);
    return NextResponse.json(
      { error: 'Failed to update holding' },
      { status: 500 }
    );
  }
}
