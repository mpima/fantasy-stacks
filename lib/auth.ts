import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { prisma } from "@/lib/db/client";

function assertProductionAuthConfig() {
  if (process.env.NODE_ENV !== "production") {
    return;
  }
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }

  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    throw new Error(
      "Google OAuth is required in production. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET."
    );
  }
}

function buildGoogleProvider() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return null;
  }

  return GoogleProvider({
    clientId,
    clientSecret,
  });
}

function buildCredentialsProvider() {
  return CredentialsProvider({
    name: "Email access",
    credentials: {
      email: { label: "Email", type: "email" },
      accessCode: { label: "Access code", type: "password" },
    },
    async authorize(credentials) {
      if (process.env.NODE_ENV === "production") {
        throw new Error("Credentials login is disabled in production.");
      }

      const email = credentials?.email?.toLowerCase().trim();
      const accessCode = credentials?.accessCode?.trim();
      const sharedSecret = process.env.AUTH_SHARED_SECRET;

      if (!email || !accessCode) {
        throw new Error("Email and access code are required.");
      }

      if (!sharedSecret) {
        throw new Error("AUTH_SHARED_SECRET is not set on the server.");
      }

      if (accessCode !== sharedSecret) {
        throw new Error("Invalid access code.");
      }

      const user = await prisma.user.findUnique({ where: { email } });
      if (user) {
        return user;
      }

      return prisma.user.create({
        data: {
          email,
          name: email.split("@")[0],
          emailVerified: new Date(),
        },
      });
    },
  });
}

function createAuthOptions(): NextAuthOptions {
  assertProductionAuthConfig();

  const providers: NextAuthOptions["providers"] = [];
  const googleProvider = buildGoogleProvider();
  if (googleProvider) {
    providers.push(googleProvider);
  }
  if (process.env.NODE_ENV !== "production") {
    providers.push(buildCredentialsProvider());
  }

  return {
    adapter: PrismaAdapter(prisma),
    session: {
      strategy: "jwt",
    },
    providers,
    pages: {
      signIn: "/login",
    },
    callbacks: {
      async session({ session, token, user }) {
        if (session.user) {
          session.user.id = user?.id ?? token?.sub ?? session.user.id;
          session.user.email = session.user.email ?? user?.email ?? null;
          session.user.name = session.user.name ?? user?.name ?? null;
        }

        return session;
      },
    },
  };
}

let cachedAuthOptions: NextAuthOptions | null = null;

export function getAuthOptions(): NextAuthOptions {
  if (!cachedAuthOptions) {
    cachedAuthOptions = createAuthOptions();
  }

  return cachedAuthOptions;
}
