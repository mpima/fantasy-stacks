import { prisma } from './client';

export async function getAssets() {
  return prisma.asset.findMany({
    where: { isActive: true },
    orderBy: { symbol: 'asc' }
  });
}

export async function getAssetBySymbol(symbol: string) {
  return prisma.asset.findUnique({
    where: { symbol }
  });
}

export async function searchAssets(query: string) {
  return prisma.asset.findMany({
    where: {
      OR: [
        { symbol: { contains: query, mode: 'insensitive' } },
        { name: { contains: query, mode: 'insensitive' } }
      ],
      isActive: true
    },
    take: 10
  });
}

export async function createAsset(data: {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  type: 'STOCK' | 'ETF' | 'CRYPTO' | 'FOREX' | 'COMMODITY';
}) {
  return prisma.asset.create({
    data: {
      ...data,
      isActive: true
    }
  });
}

export async function updateAsset(symbol: string, data: Partial<{
  name: string;
  exchange: string;
  currency: string;
  type: 'STOCK' | 'ETF' | 'CRYPTO' | 'FOREX' | 'COMMODITY';
  isActive: boolean;
}>) {
  return prisma.asset.update({
    where: { symbol },
    data
  });
}

export async function deleteAsset(symbol: string) {
  return prisma.asset.delete({
    where: { symbol }
  });
}
