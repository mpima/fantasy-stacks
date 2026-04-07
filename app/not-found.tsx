import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <div className="page-container flex min-h-[60vh] flex-col items-center justify-center gap-8 text-center">
      <p className="pill">Route not found</p>
      <div className="space-y-4 max-w-xl">
        <h1>We couldn&apos;t find that view.</h1>
        <p className="text-muted-foreground">
          Use the links below to return to a live route.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Button href="/" size="md" className="px-6">
          Go home
        </Button>
        <Button href="/leagues" size="md" intent="secondary" className="px-6">
          Open My Leagues
        </Button>
        <Link href="/support" className="text-sm text-accent hover:text-accent/80">
          Get support ↗
        </Link>
      </div>
    </div>
  );
}
