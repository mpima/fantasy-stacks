export default function LeagueDetailLoading() {
  return (
    <div className="page-container page-stack">
      <div className="rounded-xl border border-soft bg-surface p-6">
        <div className="space-y-3">
          <div className="h-4 w-32 rounded bg-muted/70 animate-pulse" />
          <div className="h-10 w-80 rounded bg-muted animate-pulse" />
          <div className="h-4 w-96 rounded bg-muted/70 animate-pulse" />
        </div>
      </div>
      <div className="h-16 rounded-xl border border-soft bg-surface animate-pulse" />
      <div className="grid gap-6 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div key={idx} className="h-32 rounded-xl border border-soft bg-surface animate-pulse" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div key={idx} className="h-44 rounded-xl border border-soft bg-surface animate-pulse" />
        ))}
      </div>
      <div className="h-64 rounded-xl border border-soft bg-surface animate-pulse" />
    </div>
  );
}
