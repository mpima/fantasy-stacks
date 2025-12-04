"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html>
      <body className="page-container page-stack">
        <div className="space-y-4 text-center">
          <p className="pill pill-live">Something went wrong</p>
          <h1>We hit an unexpected error</h1>
          <p className="text-muted-foreground">
            If you’re in demo mode, try refreshing or heading back to leagues. If this persists, check database connectivity and your
            environment variables.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button onClick={() => reset()}>Try again</Button>
          <Button intent="secondary" href="/leagues">
            Go to leagues
          </Button>
          <Link href="/support" className="text-sm text-accent hover:text-accent/80">
            Contact support ↗
          </Link>
        </div>
      </body>
    </html>
  );
}
