export default function LeaguesLoading() {
  return (
    <div className="page-container page-stack">
      <div className="rounded-xl border border-soft bg-surface p-6">
        <div className="space-y-3">
          <div className="h-4 w-28 rounded bg-muted/70 animate-pulse" />
          <div className="h-10 w-72 rounded bg-muted animate-pulse" />
          <div className="h-4 w-80 rounded bg-muted/70 animate-pulse" />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="h-24 rounded-lg border border-soft bg-surface animate-pulse" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div key={idx} className="h-56 rounded-xl border border-soft bg-surface animate-pulse" />
        ))}
      </div>
    </div>
  );
}
