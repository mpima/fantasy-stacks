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
  const isDevCredentialsEnabled = process.env.NODE_ENV !== "production";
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

  function handleGoogleSignIn() {
    setError(null);
    startTransition(async () => {
      await signIn("google", { callbackUrl });
    });
  }

  return (
    <div className="page-container page-stack">
      <PageHeader
        title="Sign in"
        subtitle="Continue with Google to access your leagues."
      />
      <Card className="max-w-xl p-6 sm:p-7">
        <div className="space-y-6">
          <Button
            type="button"
            size="lg"
            className="w-full justify-center"
            disabled={isPending}
            onClick={handleGoogleSignIn}
          >
            {isPending ? "Redirecting…" : "Continue with Google"}
          </Button>

          {isDevCredentialsEnabled ? (
            <>
              <div className="relative text-center text-xs text-muted-foreground">
                <span className="bg-surface px-3">Development fallback</span>
              </div>
              <form className="space-y-5" onSubmit={handleSubmit}>
                <div className="space-y-2">
                  <label className="input-label" htmlFor="login-email">
                    Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    name="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="input-field"
                    placeholder="you@example.com"
                  />
                </div>
                <div className="space-y-2">
                  <label className="input-label" htmlFor="login-code">
                    Access code
                  </label>
                  <input
                    id="login-code"
                    type="password"
                    name="code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    required
                    className="input-field"
                    placeholder="Shared code"
                    aria-describedby="login-code-help"
                  />
                  <p id="login-code-help" className="text-xs text-muted-foreground">
                    Non-production fallback for local testing and E2E runs.
                  </p>
                </div>
                <Button type="submit" size="lg" intent="secondary" className="w-full justify-center" disabled={isPending}>
                  {isPending ? "Signing in…" : "Sign in with access code"}
                </Button>
              </form>
            </>
          ) : null}
          {error ? (
            <p className="text-sm text-negative" role="alert" aria-live="polite">
              {error}
            </p>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
