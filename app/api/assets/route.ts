import { NextResponse } from 'next/server';
import { getAssets, searchAssets, createAsset } from '@/lib/db';
import { requireRequestUser } from '@/lib/current-user';
import { z } from 'zod';

const assetSchema = z.object({
  symbol: z.string().trim().toUpperCase().min(1),
  name: z.string().trim().min(1),
  exchange: z.string().trim().min(1),
  currency: z.string().trim().default("USD"),
  type: z.enum(["STOCK", "ETF", "CRYPTO", "FOREX", "COMMODITY"]),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const search = searchParams.get('search');

  try {
    if (search) {
      const assets = await searchAssets(search);
      return NextResponse.json(assets);
    } else {
      const assets = await getAssets();
      return NextResponse.json(assets);
    }
  } catch (error) {
    console.error('Error fetching assets:', error);
    return NextResponse.json(
      { error: 'Failed to fetch assets' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await requireRequestUser(request);
    const body = await request.json();
    const parsed = assetSchema.parse(body);
    const asset = await createAsset(parsed);
    return NextResponse.json(asset, { status: 201 });
  } catch (error) {
    console.error('Error creating asset:', error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.flatten() }, { status: 400 });
    }
    return NextResponse.json(
      { error: 'Failed to create asset' },
      { status: 500 }
    );
  }
}
