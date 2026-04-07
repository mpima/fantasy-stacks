import { getServerSession } from "next-auth";
import type { User } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isDemoMode } from "@/lib/demo";
import { getAuthOptions } from "@/lib/auth";

const DEFAULT_DEMO_EMAIL = "demo@fantasystacks.local";

export class AuthError extends Error {
  readonly status = 401;

  constructor(message = "Not authenticated") {
    super(message);
    this.name = "AuthError";
  }
}

export function isAuthError(error: unknown): error is AuthError {
  return error instanceof AuthError;
}

async function resolveDemoUser() {
  const email = (process.env.DEMO_USER_EMAIL ?? DEFAULT_DEMO_EMAIL).toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    return existing;
  }

  return prisma.user.create({
    data: {
      name: "Demo Commissioner",
      email,
      emailVerified: new Date(),
    },
  });
}

export async function resolveRequestUser(_request?: Request): Promise<User | null> {
  void _request;
  const session = await getServerSession(getAuthOptions());
  const sessionEmail = session?.user?.email?.toLowerCase();

  if (sessionEmail) {
    const sessionUser = await prisma.user.findUnique({ where: { email: sessionEmail } });
    if (sessionUser) {
      return sessionUser;
    }
  }

  if (isDemoMode) {
    return resolveDemoUser();
  }

  return null;
}

export async function requireRequestUser(request?: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    throw new AuthError();
  }

  return user;
}

export { isDemoMode };
