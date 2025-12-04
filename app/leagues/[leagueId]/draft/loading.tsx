export default function DraftLoading() {
  return (
    <div className="page-container page-stack">
      <div className="space-y-3">
        <div className="h-4 w-28 rounded-full bg-muted animate-pulse" />
        <div className="h-10 w-96 rounded-full bg-muted animate-pulse" />
        <div className="h-4 w-72 rounded-full bg-muted/70 animate-pulse" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-72 rounded-2xl border border-soft bg-panel-soft/70 shadow-card animate-pulse" />
        <div className="h-72 rounded-2xl border border-soft bg-panel-soft/60 shadow-card animate-pulse" />
      </div>
    </div>
  );
}
