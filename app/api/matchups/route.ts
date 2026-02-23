import { NextResponse } from 'next/server';
import { getMatchupsByLeague, createMatchup } from '@/lib/db';
import { assertLeagueAccess, assertTeamInLeague, getRequiredUser } from '@/lib/authz';
import { HttpError, isHttpError } from '@/lib/http-error';
import { z } from 'zod';

const matchupSchema = z.object({
  leagueId: z.string().min(1),
  week: z.number().int().positive(),
  homeTeamId: z.string().min(1),
  awayTeamId: z.string().min(1),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const leagueId = searchParams.get('leagueId');

  if (!leagueId) {
    return NextResponse.json(
      { error: 'leagueId is required' },
      { status: 400 }
    );
  }

  try {
    const user = await getRequiredUser(request);
    await assertLeagueAccess(user.id, leagueId);
    const matchups = await getMatchupsByLeague(leagueId);
    return NextResponse.json(matchups);
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error fetching matchups:', error);
    return NextResponse.json(
      { error: 'Failed to fetch matchups' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await getRequiredUser(request);
    const body = await request.json();
    const parsed = matchupSchema.parse(body);
    const league = await assertLeagueAccess(user.id, parsed.leagueId);
    if (league.ownerId !== user.id) {
      throw new HttpError(403, 'Only the commissioner can create matchups');
    }

    await assertTeamInLeague(parsed.homeTeamId, parsed.leagueId);
    await assertTeamInLeague(parsed.awayTeamId, parsed.leagueId);

    const matchup = await createMatchup({
      ...parsed,
      startDate: new Date(parsed.startDate),
      endDate: new Date(parsed.endDate),
    });
    return NextResponse.json(matchup, { status: 201 });
  } catch (error) {
    if (isHttpError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error creating matchup:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Failed to create matchup' },
      { status: 500 }
    );
  }
}
