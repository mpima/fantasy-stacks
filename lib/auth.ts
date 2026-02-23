import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { prisma } from "@/lib/db/client";

const AUTH_SHARED_SECRET = process.env.AUTH_SHARED_SECRET;

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
  session: {
    strategy: "jwt",
  },
  providers: [
    CredentialsProvider({
      name: "Email access",
      credentials: {
        email: { label: "Email", type: "email" },
        accessCode: { label: "Access code", type: "password" },
      },
      async authorize(credentials) {
        const email = credentials?.email?.toLowerCase().trim();
        const accessCode = credentials?.accessCode?.trim();

        if (!email || !accessCode) {
          throw new Error("Email and access code are required.");
        }

        if (!AUTH_SHARED_SECRET) {
          throw new Error("AUTH_SHARED_SECRET is not set on the server.");
        }

        if (accessCode !== AUTH_SHARED_SECRET) {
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
    }),
  ],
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
