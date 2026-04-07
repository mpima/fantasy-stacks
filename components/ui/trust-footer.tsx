import { Card } from "@/components/ui/card";

type TrustFooterProps = {
  scoreUpdatedAt?: Date | string | null;
  quoteUpdatedAt?: Date | string | null;
  quoteSource?: string | null;
};

function formatDateTime(value?: Date | string | null) {
  if (!value) return "Unknown";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function isStaleQuote(value?: Date | string | null) {
  if (!value) return true;
  const quoteTime = new Date(value).getTime();
  if (Number.isNaN(quoteTime)) return true;
  return Date.now() - quoteTime > 120_000;
}

export function TrustFooter({ scoreUpdatedAt, quoteUpdatedAt, quoteSource }: TrustFooterProps) {
  const stale = isStaleQuote(quoteUpdatedAt);
  const fallback = (quoteSource ?? "").toLowerCase() === "fallback";

  return (
    <Card className="p-4 sm:p-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-md border border-soft bg-surface-soft p-3">
          <p className="text-xs text-muted-foreground">Scoring engine</p>
          <p className="text-sm text-foreground">Server-authoritative</p>
          <p className="num text-xs text-muted-foreground">Last run: {formatDateTime(scoreUpdatedAt)}</p>
        </div>
        <div className="rounded-md border border-soft bg-surface-soft p-3" aria-live="polite">
          <p className="text-xs text-muted-foreground">Quote freshness</p>
          <p className="text-sm text-foreground">{formatDateTime(quoteUpdatedAt)}</p>
          <p className="num text-xs text-muted-foreground">
            Source: {quoteSource ?? "Unknown"}
            {fallback ? " · Fallback quote" : ""}
          </p>
          {stale ? <p className="text-xs text-warning">Quotes are stale ({">"}120s old).</p> : null}
        </div>
        <div className="rounded-md border border-soft bg-surface-soft p-3">
          <p className="text-xs text-muted-foreground">Authorization model</p>
          <p className="text-sm text-foreground">Session + league/team access checks</p>
          <p className="text-xs text-muted-foreground">Requests without access return 401/403/404.</p>
        </div>
      </div>
    </Card>
  );
}
