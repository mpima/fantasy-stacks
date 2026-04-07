import { z } from 'zod';
import { createAsset, getAssets, searchAssets } from '@/lib/db/assets';
import { getRequiredUser } from '@/lib/authz';
import { readJsonBody, runApiRoute } from '@/lib/api/response';
import { assertAssetWriteApiEnabled } from '@/lib/assets-policy';

const assetSchema = z.object({
  symbol: z.string().trim().toUpperCase().min(1),
  name: z.string().trim().min(1),
  exchange: z.string().trim().min(1),
  currency: z.string().trim().default('USD'),
  type: z.enum(['STOCK', 'ETF', 'CRYPTO', 'FOREX', 'COMMODITY']),
});

export async function GET(request: Request) {
  return runApiRoute({
    request,
    component: 'assets-route',
    event: 'list_assets',
    handler: async () => {
      const { searchParams } = new URL(request.url);
      const search = searchParams.get('search');
      const assets = search ? await searchAssets(search) : await getAssets();

      return {
        data: assets,
      };
    },
  });
}

export async function POST(request: Request) {
  return runApiRoute({
    request,
    component: 'assets-route',
    event: 'create_asset',
    handler: async () => {
      const user = await getRequiredUser(request);
      assertAssetWriteApiEnabled();
      const body = assetSchema.parse(await readJsonBody(request));
      const asset = await createAsset(body);

      return {
        status: 201,
        data: asset,
        log: {
          userId: user.id,
        },
      };
    },
  });
}
