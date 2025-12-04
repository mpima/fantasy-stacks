export default function NewLeagueLoading() {
  return (
    <div className="page-container page-stack">
      <div className="space-y-3">
        <div className="h-4 w-24 rounded-full bg-muted animate-pulse" />
        <div className="h-10 w-80 rounded-full bg-muted animate-pulse" />
        <div className="h-4 w-96 rounded-full bg-muted/70 animate-pulse" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-80 rounded-2xl border border-soft bg-panel-soft/70 shadow-card animate-pulse" />
        <div className="h-80 rounded-2xl border border-soft bg-panel-soft/60 shadow-card animate-pulse" />
      </div>
    </div>
  );
}
