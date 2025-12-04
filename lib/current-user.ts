import { prisma } from '@/lib/db';
import { isDemoMode } from '@/lib/demo';

export async function resolveRequestUser(request?: Request) {
  const headers = request?.headers;

  try {
    // Demo mode: prefer explicit user headers/env; otherwise fall back to first user or create a local demo commissioner.
    const userId = headers?.get('x-user-id') ?? process.env.DEV_USER_ID ?? undefined;
    if (userId) {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (user) {
        return user;
      }
    }

    const email = headers?.get('x-user-email') ?? process.env.DEV_USER_EMAIL ?? undefined;
    if (email) {
      const user = await prisma.user.findUnique({ where: { email } });
      if (user) {
        return user;
      }
    }

    const existing = await prisma.user.findFirst();
    if (existing) {
      return existing;
    }

    if (!isDemoMode) {
      throw new Error('No users exist and demo mode is disabled. Add auth or enable demo mode.');
    }

    const fallbackEmail = process.env.DEV_USER_EMAIL ?? 'demo@fantasystacks.local';
    return prisma.user.create({
      data: {
        name: 'Demo Commissioner',
        email: fallbackEmail,
        emailVerified: new Date(),
      },
    });
  } catch {
    // Bubble a helpful message upward; most common cause is a DB connectivity/permissions issue.
    throw new Error('Unable to read users from the database. Confirm DATABASE_URL credentials and that migrations/seeds have run.');
  }
}

export async function requireRequestUser(request?: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    throw new Error('No users exist in the database. Seed the DB or create a user first.');
  }
  return user;
}

export { isDemoMode };
