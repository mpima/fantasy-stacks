export default function RootLoading() {
  return (
    <div className="page-container page-stack">
      <div className="space-y-4">
        <div className="h-6 w-32 rounded-full bg-muted animate-pulse" />
        <div className="h-10 w-64 rounded-full bg-muted animate-pulse" />
        <div className="h-4 w-80 rounded-full bg-muted/70 animate-pulse" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="h-48 rounded-2xl border border-soft bg-panel-soft/70 shadow-card animate-pulse" />
        ))}
      </div>
    </div>
  );
}
