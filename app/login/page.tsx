"use client";

import { useState, useTransition } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const callbackUrl = searchParams.get("callbackUrl") ?? "/leagues";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await signIn("credentials", {
        redirect: false,
        email,
        accessCode: code,
        callbackUrl,
      });

      if (result?.error) {
        setError(result.error);
        return;
      }

      router.push(callbackUrl);
    });
  }

  return (
    <div className="page-container page-stack">
      <PageHeader
        title="Sign in"
        subtitle="Enter your email and access code to join your leagues."
      />
      <Card className="p-8 max-w-xl">
        <form className="space-y-5" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <label className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Email</label>
            <input
              type="email"
              name="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full rounded-2xl border border-soft bg-background-soft px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              placeholder="you@example.com"
            />
          </div>
          <div className="space-y-2">
            <label className="text-xs uppercase tracking-[0.3em] text-muted-foreground">Access code</label>
            <input
              type="password"
              name="code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              className="w-full rounded-2xl border border-soft bg-background-soft px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/40"
              placeholder="Shared code"
            />
            <p className="text-xs text-muted-foreground">Ask the commissioner/admin for the shared access code.</p>
          </div>
          {error ? <p className="text-sm text-negative">{error}</p> : null}
          <Button type="submit" size="lg" className="w-full justify-center" disabled={isPending}>
            {isPending ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
